import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { HttpError, parse } from '../errors.js';

const startSchema = z
  .object({
    userId: z.number().int().positive().optional(),
    declarationId: z.number().int().positive().optional(),
  })
  .refine((d) => d.userId || d.declarationId, { message: 'Indica con quién quieres hablar' });

const messageSchema = z.object({
  body: z
    .string({ required_error: 'Escribe un mensaje' })
    .trim()
    .min(1, 'Escribe un mensaje')
    .max(1000, 'El mensaje debe tener máximo 1000 caracteres'),
});

const pollSchema = z.object({ after: z.coerce.number().int().min(0).default(0) });

const SECRET_ALIAS = 'Admirador secreto';

// Mensajería. Se puede hablar con alguien si hay match, si le enviaste una declaración o si te
// dedicó una.
//
// - Conversación ABIERTA (secret_from = 0): ambos se conocen (match o una declaración a la vista).
// - Conversación SECRETA: la abre un admirador anónimo (secret_from = su id). El destinatario ve
//   "Admirador secreto" hasta que esa persona decida revelarse. Va siempre en un hilo aparte, para
//   que ningún otro vínculo (haberle escrito antes, un match…) delate quién es.
export function chatsRouter(db, { requireAuth }, { limiter = true } = {}) {
  const router = Router();

  const isMatch = db.prepare(`
    SELECT 1 AS ok FROM crushes x JOIN crushes y ON x.user_id = y.target_id AND x.target_id = y.user_id
    WHERE x.user_id = ? AND x.target_id = ?`);
  // Declaraciones de `author` hacia `recipient`: total y cuántas con el autor visible.
  const declsBetween = db.prepare(`
    SELECT COUNT(*) AS n, COALESCE(SUM(is_anonymous = 0), 0) AS visible
    FROM declarations WHERE author_id = ? AND recipient_user_id = ?`);
  const userById = db.prepare('SELECT id, username, first_name, last_name, avatar FROM users WHERE id = ?');
  const declById = db.prepare('SELECT id, author_id, recipient_user_id, is_anonymous FROM declarations WHERE id = ?');

  const convFind = db.prepare('SELECT * FROM conversations WHERE user_a = ? AND user_b = ? AND secret_from = ?');
  const convById = db.prepare('SELECT * FROM conversations WHERE id = ?');
  const insertConv = db.prepare('INSERT INTO conversations (user_a, user_b, secret_from) VALUES (?, ?, ?)');
  const setRevealed = db.prepare('UPDATE conversations SET revealed = 1 WHERE id = ?');

  function link(me, other) {
    const sent = declsBetween.get(me, other); // yo -> otro
    const received = declsBetween.get(other, me); // otro -> yo
    return {
      match: !!isMatch.get(me, other),
      sent: sent.n > 0,
      sentVisible: sent.visible > 0,
      receivedVisible: received.visible > 0,
    };
  }
  // Se pueden hablar a cara descubierta: match, o una declaración con el autor visible en cualquier sentido.
  const canOpen = (l) => l.match || l.sentVisible || l.receivedVisible;

  const lastMsg = db.prepare('SELECT sender_id, body, created_at FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 1');
  const unreadIn = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL');

  function describe(conv, me) {
    const other = conv.user_a === me ? conv.user_b : conv.user_a;
    const secret = conv.secret_from !== 0;
    const iAmAdmirer = secret && conv.secret_from === me;
    const partnerHidden = secret && !iAmAdmirer && !conv.revealed;
    const u = partnerHidden ? null : userById.get(other);
    const l = link(me, other);
    const last = lastMsg.get(conv.id);
    return {
      id: conv.id,
      context: secret ? (iAmAdmirer ? 'sent' : 'received') : l.match ? 'match' : l.sentVisible ? 'sent' : 'received',
      partner: u
        ? { username: u.username, displayName: `${u.first_name} ${u.last_name}`, avatar: u.avatar ?? null }
        : { username: null, displayName: SECRET_ALIAS, avatar: null, secret: true },
      // true = esta persona aún no sabe que soy yo (puedo revelarme)
      hiddenFromThem: iAmAdmirer && !conv.revealed,
      unread: unreadIn.get(conv.id, me).n,
      last: last ? { body: last.body, mine: last.sender_id === me, createdAt: last.created_at } : null,
      createdAt: conv.created_at,
    };
  }

  function mineOrThrow(idParam, me) {
    const conv = /^\d+$/.test(idParam) ? convById.get(Number(idParam)) : undefined;
    if (!conv || (conv.user_a !== me && conv.user_b !== me)) throw new HttpError(404, 'Conversación no encontrada');
    return conv;
  }

  const allMine = db.prepare(`
    SELECT c.*, COALESCE((SELECT MAX(m.id) FROM messages m WHERE m.conversation_id = c.id), 0) AS last_id
    FROM conversations c WHERE c.user_a = :me OR c.user_b = :me ORDER BY last_id DESC, c.id DESC`);

  // Candidatos para empezar una conversación.
  const openCandidates = db.prepare(`
    SELECT other_id, MAX(src) AS src FROM (
      SELECT recipient_user_id AS other_id, 2 AS src FROM declarations
        WHERE author_id = :me AND recipient_user_id IS NOT NULL AND is_anonymous = 0
      UNION ALL
      SELECT author_id, 1 FROM declarations WHERE recipient_user_id = :me AND is_anonymous = 0
      UNION ALL
      SELECT x.target_id, 3 FROM crushes x JOIN crushes y ON x.user_id = y.target_id AND x.target_id = y.user_id WHERE x.user_id = :me
    ) GROUP BY other_id`);
  const sentAnonymously = db.prepare(`
    SELECT DISTINCT recipient_user_id AS other_id FROM declarations
    WHERE author_id = :me AND recipient_user_id IS NOT NULL AND is_anonymous = 1`);
  const anonymousToMe = db.prepare(`
    SELECT author_id, MAX(id) AS declaration_id FROM declarations
    WHERE recipient_user_id = :me AND is_anonymous = 1 GROUP BY author_id`);
  const snippetOf = db.prepare('SELECT substr(body, 1, 90) AS s FROM declarations WHERE id = ?');

  function suggestions(me, convs) {
    const open = new Set();
    const asAdmirer = new Set(); // secretas donde yo soy el admirador
    const fromAdmirer = new Set(); // secretas donde el admirador es el otro
    for (const c of convs) {
      const other = c.user_a === me ? c.user_b : c.user_a;
      if (c.secret_from === 0) open.add(other);
      else if (c.secret_from === me) asAdmirer.add(other);
      else fromAdmirer.add(other);
    }
    const out = [];
    const person = (id) => {
      const u = userById.get(id);
      return { userId: id, username: u.username, displayName: `${u.first_name} ${u.last_name}`, avatar: u.avatar ?? null };
    };

    const visible = new Set();
    for (const { other_id: id, src } of openCandidates.all({ me })) {
      if (id === me) continue;
      visible.add(id);
      if (!open.has(id)) out.push({ kind: 'user', ...person(id), context: src === 3 ? 'match' : src === 2 ? 'sent' : 'received' });
    }
    // Personas a las que me declaré en anónimo (sin otro vínculo): puedo escribirles como admirador secreto.
    for (const { other_id: id } of sentAnonymously.all({ me })) {
      if (id === me || visible.has(id) || asAdmirer.has(id)) continue;
      out.push({ kind: 'user', ...person(id), context: 'sent', anonymous: true });
    }
    // Admiradores secretos que me escribieron: se ofrece la declaración, nunca el id del autor.
    for (const { author_id: id, declaration_id: declId } of anonymousToMe.all({ me })) {
      if (fromAdmirer.has(id)) continue;
      out.push({ kind: 'secret', declarationId: declId, snippet: snippetOf.get(declId).s, context: 'received' });
    }
    return out;
  }

  router.get('/summary', requireAuth, (req, res) => {
    const { n } = db
      .prepare(`SELECT COUNT(*) AS n FROM messages m JOIN conversations c ON c.id = m.conversation_id
                WHERE (c.user_a = ? OR c.user_b = ?) AND m.sender_id <> ? AND m.read_at IS NULL`)
      .get(req.user.id, req.user.id, req.user.id);
    res.json({ unread: n });
  });

  router.get('/', requireAuth, (req, res) => {
    const me = req.user.id;
    const convs = allMine.all({ me });
    res.json({ items: convs.map((c) => describe(c, me)), suggestions: suggestions(me, convs) });
  });

  // Abre (o recupera) una conversación. Por userId (solo con quien ya conoces) o, para responder a un
  // admirador secreto, por la declaración que te dedicó. Un admirador anónimo no se puede alcanzar por
  // userId: si no, se podrían ir probando ids hasta descubrir quién es.
  router.post('/', requireAuth, (req, res) => {
    const me = req.user.id;
    const { userId, declarationId } = parse(startSchema, req.body);
    const forbidden = () =>
      new HttpError(403, 'Para escribirle necesitan haber hecho match o que exista una declaración entre ustedes');

    let other;
    let secretFrom;
    if (declarationId) {
      const d = declById.get(declarationId);
      if (!d) throw new HttpError(404, 'Declaración no encontrada');
      if (d.recipient_user_id === me) {
        // Responder a quien me dedicó la declaración: si fue anónima, el hilo es secreto.
        other = d.author_id;
        secretFrom = d.is_anonymous ? other : 0;
      } else if (d.author_id === me && d.recipient_user_id) {
        // Escribirle a quien me declaré: a cara descubierta si ya se conocen; si no, como admirador secreto.
        other = d.recipient_user_id;
        secretFrom = d.is_anonymous && !canOpen(link(me, other)) ? me : 0;
      } else {
        throw new HttpError(404, 'Declaración no encontrada');
      }
    } else {
      other = userId;
      if (other === me) throw new HttpError(400, 'Datos inválidos', { userId: 'No puedes escribirte a ti mismo' });
      if (!userById.get(other)) throw forbidden();
      const l = link(me, other);
      if (canOpen(l)) secretFrom = 0;
      else if (l.sent) secretFrom = me; // solo declaraciones anónimas: sigo siendo secreto
      else throw forbidden();
    }
    if (other === me) throw new HttpError(400, 'Datos inválidos', { userId: 'No puedes escribirte a ti mismo' });

    const [a, b] = me < other ? [me, other] : [other, me];
    let conv = convFind.get(a, b, secretFrom);
    const created = !conv;
    if (!conv) {
      insertConv.run(a, b, secretFrom);
      conv = convFind.get(a, b, secretFrom);
    }
    res.status(created ? 201 : 200).json(describe(conv, me));
  });

  const countAll = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ?');
  const recent = db.prepare(`
    SELECT * FROM (SELECT * FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 100) ORDER BY id`);
  const newer = db.prepare('SELECT * FROM messages WHERE conversation_id = ? AND id > ? ORDER BY id LIMIT 200');
  const markRead = db.prepare(`
    UPDATE messages SET read_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL`);
  const seenUpTo = db.prepare('SELECT MAX(id) AS id FROM messages WHERE conversation_id = ? AND sender_id = ? AND read_at IS NOT NULL');
  const insertMsg = db.prepare('INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)');
  const msgById = db.prepare('SELECT * FROM messages WHERE id = ?');

  const shape = (m, me) => ({ id: m.id, mine: m.sender_id === me, body: m.body, createdAt: m.created_at });

  // Mensajes (la primera vez los últimos 100; luego `?after=<último id>` para recibir solo los nuevos).
  router.get('/:id/messages', requireAuth, (req, res) => {
    const me = req.user.id;
    const conv = mineOrThrow(req.params.id, me);
    const { after } = parse(pollSchema, req.query);
    const rows = after ? newer.all(conv.id, after) : recent.all(conv.id);
    markRead.run(conv.id, me);
    res.json({
      conversation: describe(conv, me),
      items: rows.map((m) => shape(m, me)),
      seenUpTo: seenUpTo.get(conv.id, me).id ?? 0, // mis mensajes hasta este id ya fueron leídos
      total: countAll.get(conv.id).n,
    });
  });

  const sendLimit = limiter
    ? rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Vas muy rápido, espera un momento' } })
    : (_req, _res, next) => next();

  router.post('/:id/messages', requireAuth, sendLimit, (req, res) => {
    const me = req.user.id;
    const conv = mineOrThrow(req.params.id, me);
    const { body } = parse(messageSchema, req.body);
    const { lastInsertRowid } = insertMsg.run(conv.id, me, body);
    res.status(201).json(shape(msgById.get(lastInsertRowid), me));
  });

  // El admirador secreto decide mostrarle su identidad a la otra persona.
  router.post('/:id/reveal', requireAuth, (req, res) => {
    const me = req.user.id;
    const conv = mineOrThrow(req.params.id, me);
    if (conv.secret_from === me) setRevealed.run(conv.id);
    res.json(describe(convById.get(conv.id), me));
  });

  return router;
}
