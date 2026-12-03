import { Router } from 'express';
import { z } from 'zod';
import { HttpError, parse } from '../errors.js';
import { notifier } from '../notify.js';
import { avatarUrl } from './users.js';

export const REACTION_TYPES = ['love', 'wow', 'aww', 'laugh', 'fire'];

const createSchema = z
  .object({
    recipientUserId: z.number().int().positive().nullish(),
    // Se usa cuando el usuario elige "OTRO" en el combobox.
    recipientName: z.string().trim().max(100, 'El destinatario es demasiado largo').nullish(),
    body: z
      .string({ required_error: 'La declaración es requerida' })
      .trim()
      .min(1, 'La declaración es requerida')
      .max(2000, 'La declaración debe tener máximo 2000 caracteres'),
    isPublic: z.boolean().default(true),
    isAnonymous: z.boolean().default(false),
    // 1 Mariposas leves, 2 Crush declarado, 3 Flechazo fuerte, 4 Amor intenso, 5 Pérdida de criterio
    intensity: z.number().int().min(1, 'La intensidad va de 1 a 5').max(5, 'La intensidad va de 1 a 5').default(3),
  })
  .refine((d) => d.recipientUserId || d.recipientName, {
    message: 'El destinatario es requerido',
    path: ['recipient'],
  });

const listSchema = z.object({
  visibility: z.enum(['all', 'public', 'private']).default('all'),
  // received = dirigidas a mí, sent = escritas por mí
  box: z.enum(['received', 'sent']).optional(),
  // intense = niveles 4-5, soft = niveles 1-3
  intensity: z.enum(['all', 'intense', 'soft']).default('all'),
  sort: z.enum(['recent', 'intensity', 'popular']).default('recent'),
  // búsqueda en el texto y en el destinatario (nunca en el autor, para no revelar anónimos)
  q: z.string().trim().max(60).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

const reactionSchema = z.object({
  type: z.enum(REACTION_TYPES, { errorMap: () => ({ message: 'Reacción inválida' }) }),
});

const commentSchema = z.object({
  body: z
    .string({ required_error: 'El comentario es requerido' })
    .trim()
    .min(1, 'El comentario es requerido')
    .max(500, 'El comentario debe tener máximo 500 caracteres'),
});

const parseId = (v) => (/^\d+$/.test(v) ? Number(v) : null);

export function declarationsRouter(db, { requireAuth, optionalAuth }) {
  const router = Router();
  const notify = notifier(db);

  const findUser = db.prepare('SELECT id, first_name, last_name FROM users WHERE id = ?');
  const insert = db.prepare(`
    INSERT INTO declarations (author_id, recipient_user_id, recipient_name, body, is_public, is_anonymous, intensidad)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);

  const SELECT = `
    SELECT d.*, u.username AS author_username, r.username AS recipient_username,
           length(u.avatar) AS author_av, length(r.avatar) AS recipient_av,
           (SELECT COUNT(*) FROM comments c WHERE c.declaration_id = d.id) AS comment_count
    FROM declarations d JOIN users u ON u.id = d.author_id
    LEFT JOIN users r ON r.id = d.recipient_user_id`;
  // Una privada solo la ven su destinatario y su autor (:viewer; NULL = visitante, solo públicas).
  // :pub => 1 solo públicas, 0 solo privadas, NULL ambas. :author / :recipient => NULL sin filtro.
  const FILTER = `
    WHERE (d.is_public = 1 OR d.recipient_user_id = :viewer OR d.author_id = :viewer)
      AND (:pub IS NULL OR d.is_public = :pub)
      AND (:author IS NULL OR d.author_id = :author)
      AND (:recipient IS NULL OR d.recipient_user_id = :recipient)
      AND d.intensidad BETWEEN :imin AND :imax
      AND (:q IS NULL OR d.body LIKE :q ESCAPE '!' OR d.recipient_name LIKE :q ESCAPE '!' OR r.username LIKE :q ESCAPE '!')`;
  const list = {
    recent: db.prepare(`${SELECT} ${FILTER} ORDER BY d.id DESC LIMIT :limit OFFSET :offset`),
    intensity: db.prepare(`${SELECT} ${FILTER} ORDER BY d.intensidad DESC, d.id DESC LIMIT :limit OFFSET :offset`),
    // popularidad = reacciones + comentarios
    popular: db.prepare(`${SELECT} ${FILTER}
      ORDER BY (SELECT COUNT(*) FROM reactions x WHERE x.declaration_id = d.id)
             + (SELECT COUNT(*) FROM comments c2 WHERE c2.declaration_id = d.id) DESC, d.id DESC
      LIMIT :limit OFFSET :offset`),
  };
  const count = db.prepare(`SELECT COUNT(*) AS n FROM declarations d LEFT JOIN users r ON r.id = d.recipient_user_id ${FILTER}`);
  const byId = db.prepare(`${SELECT} WHERE d.id = ?`);

  const hasReaction = db.prepare('SELECT 1 AS ok FROM reactions WHERE declaration_id = ? AND user_id = ?');
  const upsertReaction = db.prepare(`
    INSERT INTO reactions (declaration_id, user_id, type) VALUES (?, ?, ?)
    ON CONFLICT (declaration_id, user_id) DO UPDATE SET type = excluded.type`);
  const deleteReaction = db.prepare('DELETE FROM reactions WHERE declaration_id = ? AND user_id = ?');
  const deleteDeclaration = db.prepare('DELETE FROM declarations WHERE id = ?');

  const listComments = db.prepare(`
    SELECT c.id, c.body, c.author_id, c.created_at, u.username, length(u.avatar) AS av
    FROM comments c JOIN users u ON u.id = c.author_id
    WHERE c.declaration_id = ? ORDER BY c.id ASC LIMIT 200`);
  const insertComment = db.prepare('INSERT INTO comments (declaration_id, author_id, body) VALUES (?, ?, ?)');
  const commentById = db.prepare(`
    SELECT c.id, c.body, c.author_id, c.created_at, c.declaration_id, u.username, length(u.avatar) AS av
    FROM comments c JOIN users u ON u.id = c.author_id WHERE c.id = ?`);
  const deleteComment = db.prepare('DELETE FROM comments WHERE id = ?');

  // Agrega reacciones (conteos y la mía) a un lote de filas con 2 consultas.
  function serializeAll(rows, viewer) {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const ph = ids.map(() => '?').join(',');
    const counts = {};
    for (const r of db
      .prepare(`SELECT declaration_id AS id, type, COUNT(*) AS n FROM reactions
                WHERE declaration_id IN (${ph}) GROUP BY declaration_id, type`)
      .all(...ids)) {
      (counts[r.id] ??= {})[r.type] = r.n;
    }
    const mine = {};
    if (viewer) {
      for (const r of db
        .prepare(`SELECT declaration_id AS id, type FROM reactions
                  WHERE user_id = ? AND declaration_id IN (${ph})`)
        .all(viewer.id, ...ids)) mine[r.id] = r.type;
    }
    return rows.map((d) => {
      const reactions = counts[d.id] ?? {};
      return {
        id: d.id,
        body: d.body,
        recipient: {
          userId: d.recipient_user_id,
          username: d.recipient_username ?? null,
          name: d.recipient_name,
          avatarUrl: avatarUrl(d.recipient_username, d.recipient_av),
        },
        isPublic: !!d.is_public,
        isAnonymous: !!d.is_anonymous,
        intensity: d.intensidad,
        // Nunca expone el autor si la declaración es anónima.
        author: d.is_anonymous ? null : { username: d.author_username, avatarUrl: avatarUrl(d.author_username, d.author_av) },
        isMine: viewer ? viewer.id === d.author_id : false,
        reactions,
        reactionTotal: Object.values(reactions).reduce((a, b) => a + b, 0),
        myReaction: mine[d.id] ?? null,
        commentCount: d.comment_count,
        createdAt: d.created_at,
      };
    });
  }

  const serialize = (d, viewer) => serializeAll([d], viewer)[0];

  // Pública: todos. Privada: solo su destinatario y su autor.
  const canView = (d, viewer) =>
    !!d.is_public || (!!viewer && (viewer.id === d.recipient_user_id || viewer.id === d.author_id));

  // Declaración visible para este usuario o 404 (no revela que una privada existe).
  function visibleOrThrow(idParam, viewer) {
    const id = parseId(idParam);
    const d = id === null ? undefined : byId.get(id);
    if (!d || !canView(d, viewer)) throw new HttpError(404, 'Declaración no encontrada');
    return d;
  }

  // GET /api/declarations?visibility=all|public|private&box=received|sent&limit=&offset=
  // - public: las públicas (todo el mundo).
  // - private: las privadas dirigidas a mí (requiere sesión).
  // - all: públicas + privadas que yo envié o recibí.
  // - box=received / box=sent: dirigidas a mí / escritas por mí.
  // Sin sesión solo se ven las públicas.
  router.get('/', optionalAuth, (req, res) => {
    const q = parse(listSchema, req.query);
    let pub = null;
    let author = null;
    let recipient = null;

    if (q.box) {
      if (!req.user) throw new HttpError(401, 'Se requiere iniciar sesión');
      if (q.box === 'sent') author = req.user.id;
      else recipient = req.user.id;
    } else if (!req.user) {
      if (q.visibility === 'private') throw new HttpError(401, 'Se requiere iniciar sesión');
      pub = 1;
    } else if (q.visibility === 'public') pub = 1;
    else if (q.visibility === 'private') {
      pub = 0;
      recipient = req.user.id;
    }

    const [imin, imax] = { all: [1, 5], intense: [4, 5], soft: [1, 3] }[q.intensity];
    const like = q.q ? `%${q.q.replace(/[!%_]/g, '!$&')}%` : null;
    const params = { viewer: req.user?.id ?? null, pub, author, recipient, imin, imax, q: like };
    const items = list[q.sort].all({ ...params, limit: q.limit, offset: q.offset });
    const { n } = count.get(params);
    res.json({ items: serializeAll(items, req.user), total: n, limit: q.limit, offset: q.offset });
  });

  router.get('/:id', optionalAuth, (req, res) => {
    res.json(serialize(visibleOrThrow(req.params.id, req.user), req.user));
  });

  router.post('/', requireAuth, (req, res) => {
    const data = parse(createSchema, req.body);

    let recipientName;
    let recipientUserId = null;
    if (data.recipientUserId) {
      const target = findUser.get(data.recipientUserId);
      if (!target) throw new HttpError(400, 'Datos inválidos', { recipient: 'El destinatario no existe' });
      recipientUserId = target.id;
      recipientName = `${target.first_name} ${target.last_name}`;
    } else {
      recipientName = data.recipientName;
    }

    const { lastInsertRowid } = insert.run(
      req.user.id,
      recipientUserId,
      recipientName,
      data.body,
      data.isPublic ? 1 : 0,
      data.isAnonymous ? 1 : 0,
      data.intensity,
    );
    notify({ userId: recipientUserId, type: 'declaration', actorId: req.user.id, declarationId: Number(lastInsertRowid) });
    res.status(201).json(serialize(byId.get(lastInsertRowid), req.user));
  });

  router.delete('/:id', requireAuth, (req, res) => {
    const d = visibleOrThrow(req.params.id, req.user);
    if (d.author_id !== req.user.id) throw new HttpError(403, 'Solo puedes borrar tus propias declaraciones');
    deleteDeclaration.run(d.id);
    res.status(204).end();
  });

  // --- Reacciones: una por usuario y declaración; reaccionar de nuevo la cambia ---
  router.put('/:id/reaction', requireAuth, (req, res) => {
    const d = visibleOrThrow(req.params.id, req.user);
    const { type } = parse(reactionSchema, req.body);
    const first = !hasReaction.get(d.id, req.user.id);
    upsertReaction.run(d.id, req.user.id, type);
    if (first) notify({ userId: d.author_id, type: 'reaction', actorId: req.user.id, declarationId: d.id, detail: type });
    res.json(serialize(byId.get(d.id), req.user));
  });

  router.delete('/:id/reaction', requireAuth, (req, res) => {
    const d = visibleOrThrow(req.params.id, req.user);
    deleteReaction.run(d.id, req.user.id);
    res.json(serialize(byId.get(d.id), req.user));
  });

  // --- Comentarios (siempre con el usuario visible) ---
  const serializeComment = (c, viewer) => ({
    id: c.id,
    body: c.body,
    author: { username: c.username, avatarUrl: avatarUrl(c.username, c.av) },
    isMine: viewer ? viewer.id === c.author_id : false,
    createdAt: c.created_at,
  });

  router.get('/:id/comments', optionalAuth, (req, res) => {
    const d = visibleOrThrow(req.params.id, req.user);
    res.json({ items: listComments.all(d.id).map((c) => serializeComment(c, req.user)) });
  });

  router.post('/:id/comments', requireAuth, (req, res) => {
    const d = visibleOrThrow(req.params.id, req.user);
    const { body } = parse(commentSchema, req.body);
    const { lastInsertRowid } = insertComment.run(d.id, req.user.id, body);
    const targets = new Set([d.author_id, d.recipient_user_id]);
    for (const userId of targets) notify({ userId, type: 'comment', actorId: req.user.id, declarationId: d.id });
    res.status(201).json(serializeComment(commentById.get(lastInsertRowid), req.user));
  });

  router.delete('/:id/comments/:commentId', requireAuth, (req, res) => {
    const d = visibleOrThrow(req.params.id, req.user);
    const cid = parseId(req.params.commentId);
    const c = cid === null ? undefined : commentById.get(cid);
    if (!c || c.declaration_id !== d.id) throw new HttpError(404, 'Comentario no encontrado');
    if (c.author_id !== req.user.id) throw new HttpError(403, 'Solo puedes borrar tus propios comentarios');
    deleteComment.run(c.id);
    res.status(204).end();
  });

  return router;
}
