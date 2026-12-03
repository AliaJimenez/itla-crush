import { Router } from 'express';
import { z } from 'zod';
import { HttpError, parse } from '../errors.js';
import { notifier } from '../notify.js';
import { avatarUrl } from './users.js';

export const MAX_PICKS = 3;

const pickSchema = z.object({
  userId: z.number({ required_error: 'Elige a una persona' }).int().positive(),
});

// Match ciego: cada usuario elige en secreto hasta MAX_PICKS personas. Solo si la
// elección es mutua se revela el match; si no, nadie sabe quién eligió a quién.
export function matchesRouter(db, { requireAuth }) {
  const router = Router();
  const notify = notifier(db);

  const picksOf = db.prepare(`
    SELECT u.id, u.username, u.first_name, u.last_name, length(u.avatar) AS av,
           EXISTS (SELECT 1 FROM crushes b WHERE b.user_id = cr.target_id AND b.target_id = cr.user_id) AS matched
    FROM crushes cr JOIN users u ON u.id = cr.target_id
    WHERE cr.user_id = ? ORDER BY cr.created_at, u.id`);
  // Personas que me eligieron y con las que aún no hay match (solo el número, nunca quiénes).
  const admirers = db.prepare(`
    SELECT COUNT(*) AS n FROM crushes a
    WHERE a.target_id = ?
      AND NOT EXISTS (SELECT 1 FROM crushes b WHERE b.user_id = a.target_id AND b.target_id = a.user_id)`);
  const exists = db.prepare('SELECT id FROM users WHERE id = ?');
  const countPicks = db.prepare('SELECT COUNT(*) AS n FROM crushes WHERE user_id = ?');
  const insert = db.prepare('INSERT OR IGNORE INTO crushes (user_id, target_id) VALUES (?, ?)');
  const remove = db.prepare('DELETE FROM crushes WHERE user_id = ? AND target_id = ?');
  const isMatch = db.prepare('SELECT 1 AS ok FROM crushes WHERE user_id = ? AND target_id = ?');

  function state(userId) {
    const picks = picksOf.all(userId).map((u) => ({
      userId: u.id,
      username: u.username,
      displayName: `${u.first_name} ${u.last_name}`,
      avatarUrl: avatarUrl(u.username, u.av),
      matched: !!u.matched,
    }));
    return {
      maxPicks: MAX_PICKS,
      picks,
      matches: picks.filter((p) => p.matched),
      admirersCount: admirers.get(userId).n,
    };
  }

  router.get('/', requireAuth, (req, res) => res.json(state(req.user.id)));

  router.post('/picks', requireAuth, (req, res) => {
    const { userId } = parse(pickSchema, req.body);
    if (userId === req.user.id) throw new HttpError(400, 'Datos inválidos', { userId: 'No puedes elegirte a ti mismo' });
    if (!exists.get(userId)) throw new HttpError(400, 'Datos inválidos', { userId: 'Esa persona no existe' });

    if (!isMatch.get(req.user.id, userId) && countPicks.get(req.user.id).n >= MAX_PICKS) {
      throw new HttpError(400, 'Datos inválidos', { userId: `Solo puedes tener ${MAX_PICKS} crushes a la vez` });
    }
    const isNew = insert.run(req.user.id, userId).changes > 0;
    const justMatched = !!isMatch.get(userId, req.user.id);
    if (isNew && justMatched) {
      notify({ userId, type: 'match', actorId: req.user.id });
      notify({ userId: req.user.id, type: 'match', actorId: userId });
    }
    res.status(201).json({ ...state(req.user.id), justMatched });
  });

  router.delete('/picks/:userId', requireAuth, (req, res) => {
    if (/^\d+$/.test(req.params.userId)) remove.run(req.user.id, Number(req.params.userId));
    res.json(state(req.user.id));
  });

  return router;
}
