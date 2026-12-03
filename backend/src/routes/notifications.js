import { Router } from 'express';
import { z } from 'zod';
import { HttpError, parse } from '../errors.js';
import { avatarUrl } from './users.js';

const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(30),
  offset: z.coerce.number().int().min(0).default(0),
});

export function notificationsRouter(db, { requireAuth }) {
  const router = Router();

  // El autor de una declaración anónima nunca se revela, tampoco en su notificación.
  const list = db.prepare(`
    SELECT n.id, n.type, n.detail, n.is_read, n.created_at, n.declaration_id,
           CASE WHEN n.type = 'declaration' AND d.is_anonymous = 1 THEN NULL ELSE a.username END AS actor_username,
           length(a.avatar) AS actor_av,
           substr(d.body, 1, 90) AS snippet
    FROM notifications n
    LEFT JOIN users a ON a.id = n.actor_id
    LEFT JOIN declarations d ON d.id = n.declaration_id
    WHERE n.user_id = ? ORDER BY n.id DESC LIMIT ? OFFSET ?`);
  const unread = db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0');
  const markAll = db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0');
  const markOne = db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?');

  // Consulta ligera para el globo de la campana (se llama cada pocos segundos).
  router.get('/summary', requireAuth, (req, res) => {
    res.json({ unread: unread.get(req.user.id).n });
  });

  router.get('/', requireAuth, (req, res) => {
    const q = parse(listSchema, req.query);
    const items = list.all(req.user.id, q.limit, q.offset).map((n) => ({
      id: n.id,
      type: n.type,
      detail: n.detail,
      actor: n.actor_username ? { username: n.actor_username, avatarUrl: avatarUrl(n.actor_username, n.actor_av) } : null,
      declarationId: n.declaration_id,
      snippet: n.snippet,
      read: !!n.is_read,
      createdAt: n.created_at,
    }));
    res.json({ items, unread: unread.get(req.user.id).n });
  });

  router.post('/read-all', requireAuth, (req, res) => {
    markAll.run(req.user.id);
    res.json({ unread: 0 });
  });

  router.post('/:id/read', requireAuth, (req, res) => {
    if (!/^\d+$/.test(req.params.id)) throw new HttpError(404, 'Notificación no encontrada');
    markOne.run(Number(req.params.id), req.user.id);
    res.json({ unread: unread.get(req.user.id).n });
  });

  return router;
}
