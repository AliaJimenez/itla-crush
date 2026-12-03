import { Router } from 'express';
import { avatarUrl } from './users.js';

// Estadísticas. Todo son agregados: nunca se expone contenido ni autores de declaraciones
// privadas o anónimas.
export function statsRouter(db, { requireAuth }) {
  const router = Router();
  const count = (sql) => db.prepare(sql);

  const summary = db.prepare('SELECT COUNT(*) AS total, AVG(intensidad) AS avg FROM declarations');
  const perLevel = db.prepare('SELECT intensidad AS level, COUNT(*) AS n FROM declarations GROUP BY intensidad');
  const users = count('SELECT COUNT(*) AS n FROM users');
  const reactions = count('SELECT COUNT(*) AS n FROM reactions');
  const comments = count('SELECT COUNT(*) AS n FROM comments');
  const matches = count(`
    SELECT COUNT(*) AS n FROM crushes a JOIN crushes b ON a.user_id = b.target_id AND a.target_id = b.user_id
    WHERE a.user_id < a.target_id`);

  router.get('/', (_req, res) => {
    const { total, avg } = summary.get();
    const counts = Object.fromEntries(perLevel.all().map((r) => [r.level, r.n]));
    res.json({
      total,
      averageIntensity: total ? Math.round(avg * 10) / 10 : null,
      distribution: [1, 2, 3, 4, 5].map((level) => ({ level, count: counts[level] ?? 0 })),
      users: users.get().n,
      reactions: reactions.get().n,
      comments: comments.get().n,
      matches: matches.get().n,
    });
  });

  // Rankings sobre declaraciones PÚBLICAS; los autores solo cuentan si no fueron anónimos.
  const admired = db.prepare(`
    SELECT u.username, u.first_name, u.last_name, length(u.avatar) AS av, COUNT(*) AS n, ROUND(AVG(d.intensidad), 1) AS avg
    FROM declarations d JOIN users u ON u.id = d.recipient_user_id
    WHERE d.is_public = 1 GROUP BY u.id ORDER BY n DESC, avg DESC, u.username LIMIT 5`);
  const cupids = db.prepare(`
    SELECT u.username, u.first_name, u.last_name, length(u.avatar) AS av, COUNT(*) AS n
    FROM declarations d JOIN users u ON u.id = d.author_id
    WHERE d.is_public = 1 AND d.is_anonymous = 0 GROUP BY u.id ORDER BY n DESC, u.username LIMIT 5`);

  router.get('/ranking', (_req, res) => {
    const shape = (r) => ({
      username: r.username,
      displayName: `${r.first_name} ${r.last_name}`,
      avatarUrl: avatarUrl(r.username, r.av),
      count: r.n,
    });
    res.json({
      mostAdmired: admired.all().map((r) => ({ ...shape(r), averageIntensity: r.avg })),
      topCupids: cupids.all().map(shape),
    });
  });

  // Mi actividad.
  const mine = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM declarations WHERE author_id = :me) AS sent,
      (SELECT ROUND(AVG(intensidad), 1) FROM declarations WHERE author_id = :me) AS sent_avg,
      (SELECT COUNT(*) FROM declarations WHERE recipient_user_id = :me) AS received,
      (SELECT COUNT(*) FROM reactions r JOIN declarations d ON d.id = r.declaration_id WHERE d.author_id = :me) AS reactions,
      (SELECT COUNT(*) FROM comments c JOIN declarations d ON d.id = c.declaration_id WHERE d.author_id = :me) AS comments,
      (SELECT COUNT(*) FROM crushes a JOIN crushes b ON a.user_id = b.target_id AND a.target_id = b.user_id
         WHERE a.user_id = :me) AS matches`);

  router.get('/me', requireAuth, (req, res) => {
    const r = mine.get({ me: req.user.id });
    res.json({
      sent: r.sent,
      received: r.received,
      reactionsReceived: r.reactions,
      commentsReceived: r.comments,
      matches: r.matches,
      averageIntensitySent: r.sent_avg,
    });
  });

  return router;
}
