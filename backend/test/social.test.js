process.env.NODE_ENV = 'test';

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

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
    body: { username, password: 'secreto1', firstName: 'N' + username, lastName: 'A' },
  })).body;

const post = (token, extra = {}) =>
  call('POST', '/declarations', { token, body: { recipientName: 'X', body: 'hola', ...extra } });

test('notificaciones: declaración, reacción, comentario y match; anonimato respetado', async () => {
  const a = await register('n_autor');
  const b = await register('n_dest');

  const d = (await post(a.token, { recipientUserId: b.user.id, body: 'para ti', isAnonymous: true })).body;

  assert.equal((await call('GET', '/notifications/summary')).status, 401);
  let r = await call('GET', '/notifications', { token: b.token });
  assert.equal(r.body.unread, 1);
  assert.equal(r.body.items[0].type, 'declaration');
  assert.equal(r.body.items[0].actor, null); // anónima: no se revela quién
  assert.equal(r.body.items[0].declarationId, d.id);
  assert.equal(r.body.items[0].snippet, 'para ti');
  // el autor no se notifica a sí mismo
  assert.equal((await call('GET', '/notifications/summary', { token: a.token })).body.unread, 0);

  // b reacciona (dos veces: solo notifica la primera) y comenta
  await call('PUT', `/declarations/${d.id}/reaction`, { token: b.token, body: { type: 'love' } });
  await call('PUT', `/declarations/${d.id}/reaction`, { token: b.token, body: { type: 'fire' } });
  await call('POST', `/declarations/${d.id}/comments`, { token: b.token, body: { body: 'gracias' } });

  r = await call('GET', '/notifications', { token: a.token });
  assert.deepEqual(r.body.items.map((n) => n.type), ['comment', 'reaction']);
  assert.equal(r.body.items[1].detail, 'love');
  assert.equal(r.body.items[0].actor.username, 'n_dest');
  assert.equal(r.body.unread, 2);

  // Un tercero que comenta notifica al autor y al destinatario, pero no a sí mismo
  const c = await register('n_tercero');
  const pub = (await post(a.token, { recipientUserId: b.user.id })).body;
  await call('POST', `/declarations/${pub.id}/comments`, { token: c.token, body: { body: 'qué lindo' } });
  assert.equal((await call('GET', '/notifications/summary', { token: c.token })).body.unread, 0);
  assert.equal((await call('GET', '/notifications/summary', { token: b.token })).body.unread, 3);

  // Marcar como leídas
  const first = (await call('GET', '/notifications', { token: b.token })).body.items[0];
  assert.equal((await call('POST', `/notifications/${first.id}/read`, { token: b.token })).body.unread, 2);
  // no se puede marcar la de otro
  assert.equal((await call('POST', `/notifications/${first.id}/read`, { token: a.token })).status, 200);
  assert.equal((await call('GET', '/notifications/summary', { token: b.token })).body.unread, 2);
  assert.equal((await call('POST', '/notifications/read-all', { token: b.token })).body.unread, 0);

  // Match: notifica a ambos solo cuando es mutuo
  await call('POST', '/matches/picks', { token: a.token, body: { userId: b.user.id } });
  const before = (await call('GET', '/notifications/summary', { token: b.token })).body.unread;
  assert.equal(before, 0);
  await call('POST', '/matches/picks', { token: b.token, body: { userId: a.user.id } });
  for (const u of [a, b]) {
    const n = (await call('GET', '/notifications', { token: u.token })).body.items[0];
    assert.equal(n.type, 'match');
  }

  // Borrar la declaración borra sus notificaciones
  await call('DELETE', `/declarations/${d.id}`, { token: a.token });
  const after = (await call('GET', '/notifications', { token: b.token })).body.items;
  assert.ok(!after.some((n) => n.declarationId === d.id));
});

test('búsqueda y orden por popularidad', async () => {
  const a = await register('s_autor');
  const b = await register('s_lector');
  await post(a.token, { recipientName: 'Laura', body: 'Eres 100% mi tipo_ideal' });
  const popular = (await post(a.token, { recipientName: 'Pedro', body: 'otra cosa' })).body;
  await post(a.token, { recipientUserId: b.user.id, body: 'sin relación' });

  await call('PUT', `/declarations/${popular.id}/reaction`, { token: b.token, body: { type: 'love' } });
  await call('POST', `/declarations/${popular.id}/comments`, { token: b.token, body: { body: 'sí' } });

  const byBody = await call('GET', '/declarations?q=tipo_ideal');
  assert.equal(byBody.body.total, 1);
  assert.equal(byBody.body.items[0].recipient.name, 'Laura');

  // % y _ son literales, no comodines
  assert.equal((await call('GET', '/declarations?q=' + encodeURIComponent('100%'))).body.total, 1);
  assert.equal((await call('GET', '/declarations?q=' + encodeURIComponent('%'))).body.total, 1);

  assert.equal((await call('GET', '/declarations?q=pedro')).body.items[0].id, popular.id);
  // por username del destinatario
  assert.equal((await call('GET', '/declarations?q=s_lector')).body.total, 1);
  // no se puede buscar por autor (revelaría anónimos)
  assert.equal((await call('GET', '/declarations?q=s_autor')).body.total, 0);

  const sorted = await call('GET', '/declarations?sort=popular');
  assert.equal(sorted.body.items[0].id, popular.id);
});

test('estadísticas: totales, ranking público y mi actividad', async () => {
  const base0 = (await call('GET', '/stats')).body;
  const a = await register('r_a');
  const b = await register('r_b');
  const c = await register('r_c');

  const first = (await post(a.token, { recipientUserId: b.user.id, intensity: 5 })).body;
  await post(a.token, { recipientUserId: b.user.id, intensity: 3 });
  await post(c.token, { recipientUserId: b.user.id, intensity: 1, isAnonymous: true });
  await post(a.token, { recipientUserId: c.user.id, isPublic: false }); // privada: no cuenta en rankings

  const ranking = (await call('GET', '/stats/ranking')).body;
  assert.equal(ranking.mostAdmired[0].username, 'r_b');
  assert.equal(ranking.mostAdmired[0].count, 3);
  assert.equal(ranking.mostAdmired[0].averageIntensity, 3);
  assert.ok(!ranking.mostAdmired.some((u) => u.username === 'r_c')); // la privada no cuenta
  // cupidos: solo públicas no anónimas => r_a con 2 (la anónima de r_c y la privada no cuentan)
  assert.deepEqual(ranking.topCupids.filter((u) => u.username.startsWith('r_')).map((u) => [u.username, u.count]), [['r_a', 2]]);

  const g = (await call('GET', '/stats')).body;
  assert.equal(g.users - base0.users, 3);
  assert.equal(g.total - base0.total, 4);

  await call('PUT', `/declarations/${first.id}/reaction`, { token: b.token, body: { type: 'love' } });
  await call('POST', `/declarations/${first.id}/comments`, { token: b.token, body: { body: 'hola' } });
  await call('POST', '/matches/picks', { token: a.token, body: { userId: b.user.id } });
  await call('POST', '/matches/picks', { token: b.token, body: { userId: a.user.id } });

  assert.equal((await call('GET', '/stats/me')).status, 401);
  const mine = (await call('GET', '/stats/me', { token: a.token })).body;
  assert.deepEqual(mine, {
    sent: 3, received: 0, reactionsReceived: 1, commentsReceived: 1, matches: 1, averageIntensitySent: 3.7,
  });
  assert.equal((await call('GET', '/stats/me', { token: b.token })).body.received, 3);
  assert.equal((await call('GET', '/stats')).body.matches - base0.matches, 1);
});

test('migración: una base previa recibe notificaciones de su actividad', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'itla-mig-'));
  const file = join(dir, 'old.db');
  try {
    // Base "vieja": con actividad pero sin tabla de notificaciones
    const old = openDb(file);
    old.exec(`
      INSERT INTO users (id, username, password_hash, first_name, last_name)
        VALUES (1, 'u1', 'x', 'U', 'Uno'), (2, 'u2', 'x', 'U', 'Dos');
      INSERT INTO declarations (id, author_id, recipient_user_id, recipient_name, body) VALUES (1, 1, 2, 'U Dos', 'hola');
      INSERT INTO reactions (declaration_id, user_id, type) VALUES (1, 2, 'love');
      INSERT INTO comments (declaration_id, author_id, body) VALUES (1, 2, 'c');
      DROP TABLE notifications;
    `);
    old.close();

    const migrated = openDb(file);
    const rows = migrated.prepare('SELECT user_id, type, actor_id, detail FROM notifications ORDER BY id').all();
    assert.deepEqual(rows.map((r) => [r.user_id, r.type, r.actor_id, r.detail]), [
      [2, 'declaration', 1, null],
      [1, 'reaction', 2, 'love'],
      [1, 'comment', 2, null],
    ]);
    migrated.close();

    // Abrir de nuevo no duplica
    const again = openDb(file);
    assert.equal(again.prepare('SELECT COUNT(*) AS n FROM notifications').get().n, 3);
    again.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
