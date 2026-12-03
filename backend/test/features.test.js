process.env.NODE_ENV = 'test';

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

// Import dinámico: los imports estáticos se evalúan antes de fijar NODE_ENV.
const { openDb } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');

let server;
let base;

before(async () => {
  const app = createApp(openDb(':memory:'), { limiter: false });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://localhost:${server.address().port}/api`;
});

after(() => server.close());

async function call(method, path, { body, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const register = async (username) =>
  (await call('POST', '/auth/register', {
    body: { username, password: 'secreto1', firstName: 'Nombre' + username, lastName: 'Apellido' },
  })).body;

const post = (token, extra = {}) =>
  call('POST', '/declarations', { token, body: { recipientName: 'X', body: 'hola', ...extra } });

test('buzones: recibidas y enviadas', async () => {
  const a = await register('emisor');
  const b = await register('receptor');
  const sent = await post(a.token, { recipientUserId: b.user.id, body: 'para ti', isPublic: false, isAnonymous: true });

  const inbox = await call('GET', '/declarations?box=received', { token: b.token });
  assert.equal(inbox.body.items.length, 1);
  assert.equal(inbox.body.items[0].id, sent.body.id);
  assert.equal(inbox.body.items[0].author, null);

  const outbox = await call('GET', '/declarations?box=sent', { token: a.token });
  assert.equal(outbox.body.items.length, 1);
  assert.equal(outbox.body.items[0].isMine, true);
  assert.equal((await call('GET', '/declarations?box=sent', { token: b.token })).body.items.length, 0);
  assert.equal((await call('GET', '/declarations?box=sent')).status, 401);
});

test('reacciones: una por usuario, se puede cambiar y quitar', async () => {
  const a = await register('react_a');
  const b = await register('react_b');
  const d = (await post(a.token)).body;
  const priv = (await post(a.token, { isPublic: false, recipientUserId: b.user.id })).body; // privada para b

  assert.equal((await call('PUT', `/declarations/${d.id}/reaction`, { body: { type: 'love' } })).status, 401);
  assert.equal((await call('PUT', `/declarations/${d.id}/reaction`, { token: b.token, body: { type: 'zzz' } })).status, 400);

  let r = await call('PUT', `/declarations/${d.id}/reaction`, { token: b.token, body: { type: 'love' } });
  assert.deepEqual(r.body.reactions, { love: 1 });
  assert.equal(r.body.myReaction, 'love');

  r = await call('PUT', `/declarations/${d.id}/reaction`, { token: b.token, body: { type: 'fire' } });
  assert.deepEqual(r.body.reactions, { fire: 1 });
  r = await call('PUT', `/declarations/${d.id}/reaction`, { token: a.token, body: { type: 'fire' } });
  assert.equal(r.body.reactionTotal, 2);

  const guest = await call('GET', `/declarations/${d.id}`);
  assert.equal(guest.body.reactionTotal, 2);
  assert.equal(guest.body.myReaction, null);

  r = await call('DELETE', `/declarations/${d.id}/reaction`, { token: b.token });
  assert.equal(r.body.reactionTotal, 1);
  assert.equal(r.body.myReaction, null);

  // Privada: reacciona su destinatario; otro usuario con sesión ni la ve
  assert.equal((await call('PUT', `/declarations/${priv.id}/reaction`, { token: b.token, body: { type: 'wow' } })).status, 200);
  const stranger = await register('react_c');
  assert.equal((await call('PUT', `/declarations/${priv.id}/reaction`, { token: stranger.token, body: { type: 'wow' } })).status, 404);
});

test('comentarios: visibilidad, autoría y borrado', async () => {
  const a = await register('coment_a');
  const b = await register('coment_b');
  const pub = (await post(a.token)).body;
  const priv = (await post(a.token, { isPublic: false, recipientUserId: b.user.id })).body; // privada para b

  assert.equal((await call('POST', `/declarations/${pub.id}/comments`, { body: { body: 'hola' } })).status, 401);
  assert.equal((await call('POST', `/declarations/${pub.id}/comments`, { token: b.token, body: { body: '  ' } })).status, 400);

  const c = await call('POST', `/declarations/${pub.id}/comments`, { token: b.token, body: { body: 'qué lindo' } });
  assert.equal(c.status, 201);
  assert.equal(c.body.author.username, 'coment_b');

  const guestList = await call('GET', `/declarations/${pub.id}/comments`);
  assert.equal(guestList.body.items.length, 1);
  assert.equal(guestList.body.items[0].isMine, false);
  assert.equal((await call('GET', `/declarations/${pub.id}`)).body.commentCount, 1);

  assert.equal((await call('GET', `/declarations/${priv.id}/comments`)).status, 404);
  assert.equal((await call('GET', `/declarations/${priv.id}/comments`, { token: b.token })).status, 200);
  const stranger = await register('coment_c');
  assert.equal((await call('GET', `/declarations/${priv.id}/comments`, { token: stranger.token })).status, 404);
  assert.equal((await call('POST', `/declarations/${priv.id}/comments`, { token: stranger.token, body: { body: 'intruso' } })).status, 404);

  assert.equal((await call('DELETE', `/declarations/${pub.id}/comments/${c.body.id}`, { token: a.token })).status, 403);
  assert.equal((await call('DELETE', `/declarations/${pub.id}/comments/${c.body.id}`, { token: b.token })).status, 204);
  assert.equal((await call('DELETE', `/declarations/${pub.id}/comments/${c.body.id}`, { token: b.token })).status, 404);
});

test('borrar declaración: solo el autor, y arrastra reacciones/comentarios', async () => {
  const a = await register('borra_a');
  const b = await register('borra_b');
  const d = (await post(a.token)).body;
  await call('POST', `/declarations/${d.id}/comments`, { token: b.token, body: { body: 'c' } });
  await call('PUT', `/declarations/${d.id}/reaction`, { token: b.token, body: { type: 'love' } });

  assert.equal((await call('DELETE', `/declarations/${d.id}`, { token: b.token })).status, 403);
  assert.equal((await call('DELETE', `/declarations/${d.id}`, { token: a.token })).status, 204);
  assert.equal((await call('GET', `/declarations/${d.id}`)).status, 404);
});

test('perfil: editar nombre y avatar', async () => {
  const a = await register('perfil1');
  const png = 'data:image/png;base64,iVBORw0KGgo=';

  let r = await call('PATCH', '/users/me', { token: a.token, body: { firstName: 'Nuevo', lastName: 'Nombre', avatar: png } });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.firstName, 'Nuevo');
  assert.equal(r.body.user.avatar, png);
  assert.equal((await call('GET', '/auth/me', { token: a.token })).body.user.avatar, png);

  // Omitir avatar lo conserva; null lo quita
  r = await call('PATCH', '/users/me', { token: a.token, body: { firstName: 'Otro', lastName: 'Nombre' } });
  assert.equal(r.body.user.avatar, png);
  r = await call('PATCH', '/users/me', { token: a.token, body: { firstName: 'Otro', lastName: 'Nombre', avatar: null } });
  assert.equal(r.body.user.avatar, null);

  r = await call('PATCH', '/users/me', { token: a.token, body: { firstName: 'a', lastName: 'b', avatar: 'javascript:alert(1)' } });
  assert.equal(r.status, 400);
  assert.equal((await call('PATCH', '/users/me', { body: { firstName: 'a', lastName: 'b' } })).status, 401);

  const list = await call('GET', '/users', { token: a.token });
  assert.ok(list.body.items.every((u) => !('avatar' in u)));
});

test('match ciego: solo se revela cuando es mutuo', async () => {
  const a = await register('match_a');
  const b = await register('match_b');
  const c = await register('match_c');
  const d = await register('match_d');
  const e = await register('match_e');

  let r = await call('POST', '/matches/picks', { token: a.token, body: { userId: b.user.id } });
  assert.equal(r.status, 201);
  assert.equal(r.body.justMatched, false);
  assert.equal(r.body.picks[0].matched, false);
  assert.equal(r.body.matches.length, 0);

  // b sabe que alguien lo eligió, pero no quién
  r = await call('GET', '/matches', { token: b.token });
  assert.equal(r.body.admirersCount, 1);
  assert.deepEqual(r.body.picks, []);

  // b elige a a => match para ambos
  r = await call('POST', '/matches/picks', { token: b.token, body: { userId: a.user.id } });
  assert.equal(r.body.justMatched, true);
  assert.equal(r.body.matches[0].username, 'match_a');
  assert.equal(r.body.admirersCount, 0);
  r = await call('GET', '/matches', { token: a.token });
  assert.equal(r.body.matches[0].username, 'match_b');

  assert.equal((await call('POST', '/matches/picks', { token: a.token, body: { userId: a.user.id } })).status, 400);
  assert.equal((await call('POST', '/matches/picks', { token: a.token, body: { userId: 99999 } })).status, 400);
  assert.equal((await call('POST', '/matches/picks', { body: { userId: 1 } })).status, 401);
  await call('POST', '/matches/picks', { token: a.token, body: { userId: c.user.id } });
  await call('POST', '/matches/picks', { token: a.token, body: { userId: d.user.id } });
  assert.equal((await call('POST', '/matches/picks', { token: a.token, body: { userId: e.user.id } })).status, 400);

  // Quitar un crush deshace el match
  r = await call('DELETE', `/matches/picks/${b.user.id}`, { token: a.token });
  assert.equal(r.body.picks.length, 2);
  assert.equal((await call('GET', '/matches', { token: b.token })).body.matches.length, 0);
});

test('la foto de perfil se sirve como imagen y las declaraciones traen su URL', async () => {
  const a = await register('foto_a');
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const none = await post(a.token);
  assert.equal(none.body.author.avatarUrl, null);
  assert.equal((await fetch(`${base}/users/foto_a/avatar`)).status, 404);

  await call('PATCH', '/users/me', { token: a.token, body: { firstName: 'A', lastName: 'B', avatar: `data:image/png;base64,${png}` } });
  const d = await post(a.token);
  assert.match(d.body.author.avatarUrl, /^\/api\/users\/foto_a\/avatar\?v=\d+$/);
  const img = await fetch(base.replace(/\/api$/, '') + d.body.author.avatarUrl);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await img.arrayBuffer()), Buffer.from(png, 'base64'));

  // Anónima: ni el autor ni su foto.
  const anon = await post(a.token, { isAnonymous: true });
  assert.equal(anon.body.author, null);
});
