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
  return { status: res.status, body: await res.json() };
}

const register = (username, extra = {}) =>
  call('POST', '/auth/register', {
    body: { username, password: 'secreto1', firstName: 'Nombre' + username, lastName: 'Apellido', ...extra },
  });

test('registro, duplicado (sin importar mayúsculas) y validación', async () => {
  const ok = await register('ana');
  assert.equal(ok.status, 201);
  assert.ok(ok.body.token);
  assert.equal(ok.body.user.username, 'ana');
  assert.equal(ok.body.user.password, undefined);
  assert.equal(ok.body.user.password_hash, undefined);

  const dup = await register('ANA');
  assert.equal(dup.status, 409);
  assert.ok(dup.body.details.username);

  const bad = await call('POST', '/auth/register', { body: { username: 'x', password: '1' } });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.details.username);
  assert.ok(bad.body.details.password);
  assert.ok(bad.body.details.firstName);
  assert.ok(bad.body.details.lastName);
});

test('login correcto, clave incorrecta, usuario inexistente y /me', async () => {
  await register('luis');
  const ok = await call('POST', '/auth/login', { body: { username: 'LUIS', password: 'secreto1' } });
  assert.equal(ok.status, 200);

  const me = await call('GET', '/auth/me', { token: ok.body.token });
  assert.equal(me.body.user.username, 'luis');

  const wrong = await call('POST', '/auth/login', { body: { username: 'luis', password: 'nope' } });
  assert.equal(wrong.status, 401);
  const ghost = await call('POST', '/auth/login', { body: { username: 'fantasma', password: 'nope' } });
  assert.equal(ghost.status, 401);
  assert.equal(wrong.body.error, ghost.body.error);

  assert.equal((await call('GET', '/auth/me')).status, 401);
  assert.equal((await call('GET', '/auth/me', { token: 'basura' })).status, 401);
});

test('usuarios para el combobox requieren sesión', async () => {
  const { body: { token } } = await register('maria');
  assert.equal((await call('GET', '/users')).status, 401);
  const res = await call('GET', '/users', { token });
  assert.equal(res.status, 200);
  const maria = res.body.items.find((u) => u.username === 'maria');
  assert.equal(maria.displayName, 'Nombremaria Apellido');
  assert.equal(maria.password_hash, undefined);
});

test('crear declaración: valida destinatario y cuerpo', async () => {
  const { body: { token } } = await register('pedro');
  const noRecipient = await call('POST', '/declarations', { token, body: { body: 'hola' } });
  assert.equal(noRecipient.status, 400);
  assert.ok(noRecipient.body.details.recipient);

  const blankRecipient = await call('POST', '/declarations', { token, body: { body: 'hola', recipientName: '   ' } });
  assert.equal(blankRecipient.status, 400);

  const noBody = await call('POST', '/declarations', { token, body: { recipientName: 'Alguien' } });
  assert.equal(noBody.status, 400);
  assert.ok(noBody.body.details.body);

  const ghost = await call('POST', '/declarations', { token, body: { body: 'hola', recipientUserId: 99999 } });
  assert.equal(ghost.status, 400);

  const anon = await call('POST', '/declarations', { body: { body: 'hola', recipientName: 'X' } });
  assert.equal(anon.status, 401);
});

test('visibilidad y anonimato', async () => {
  const { body: a } = await register('autor1');
  const { body: b } = await register('lector1');

  // Por defecto: pública y no anónima
  const pub = await call('POST', '/declarations', {
    token: a.token,
    body: { recipientUserId: b.user.id, body: 'Pública con nombre' },
  });
  assert.equal(pub.status, 201);
  assert.equal(pub.body.isPublic, true);
  assert.equal(pub.body.isAnonymous, false);
  assert.equal(pub.body.author.username, 'autor1');
  assert.equal(pub.body.recipient.name, 'Nombrelector1 Apellido');
  assert.equal(pub.body.recipient.userId, b.user.id);

  const priv = await call('POST', '/declarations', {
    token: a.token,
    body: { recipientName: 'Crush externo', body: 'Privada anónima', isPublic: false, isAnonymous: true },
  });
  assert.equal(priv.status, 201);
  assert.equal(priv.body.author, null);
  assert.equal(priv.body.recipient.userId, null);
  assert.equal(priv.body.recipient.name, 'Crush externo');

  // Visitante: solo públicas, sin leaks
  const guest = await call('GET', '/declarations');
  assert.equal(guest.status, 200);
  assert.ok(guest.body.items.every((d) => d.isPublic));
  assert.ok(guest.body.items.some((d) => d.id === pub.body.id));
  assert.ok(!guest.body.items.some((d) => d.id === priv.body.id));
  assert.equal(guest.body.items.find((d) => d.id === pub.body.id).isMine, false);

  assert.equal((await call('GET', '/declarations?visibility=private')).status, 401);
  assert.equal((await call('GET', `/declarations/${priv.body.id}`)).status, 404);
  assert.equal((await call('GET', `/declarations/${pub.body.id}`)).status, 200);

  // Una privada para "OTRO" no la ve ningún otro usuario con sesión
  const other = await register('lector2');
  assert.equal((await call('GET', `/declarations/${priv.body.id}`, { token: other.body.token })).status, 404);
  const otherAll = await call('GET', '/declarations', { token: other.body.token });
  assert.ok(!otherAll.body.items.some((d) => d.id === priv.body.id));

  // Privada dirigida a b: la ven b y el autor, nadie más
  const privToB = await call('POST', '/declarations', {
    token: a.token,
    body: { recipientUserId: b.user.id, body: 'Solo para ti', isPublic: false, isAnonymous: true },
  });
  assert.equal(privToB.status, 201);
  const bAll = await call('GET', '/declarations', { token: b.token });
  const seenPriv = bAll.body.items.find((d) => d.id === privToB.body.id);
  assert.ok(seenPriv);
  assert.equal(seenPriv.author, null); // el anonimato se mantiene para el destinatario
  assert.equal(seenPriv.isMine, false);
  assert.ok(!bAll.body.items.some((d) => d.id === priv.body.id)); // la de "OTRO" no

  const onlyPriv = await call('GET', '/declarations?visibility=private', { token: b.token });
  assert.deepEqual(onlyPriv.body.items.map((d) => d.id), [privToB.body.id]);
  // Para el autor, "privadas" son las que recibe (ninguna), no las que envió
  assert.equal((await call('GET', '/declarations?visibility=private', { token: a.token })).body.total, 0);
  assert.equal((await call('GET', `/declarations/${privToB.body.id}`, { token: other.body.token })).status, 404);
  assert.equal((await call('GET', `/declarations/${privToB.body.id}`, { token: b.token })).status, 200);
  assert.equal((await call('GET', `/declarations/${privToB.body.id}`)).status, 404);
  // Las privadas siguen apareciendo en "Enviadas" del autor
  const sentByA = await call('GET', '/declarations?box=sent', { token: a.token });
  assert.ok(sentByA.body.items.some((d) => d.id === priv.body.id));

  // El propio autor sabe cuáles son suyas
  const mine = await call('GET', `/declarations/${priv.body.id}`, { token: a.token });
  assert.equal(mine.body.isMine, true);
  assert.equal(mine.body.author, null);

  // Token vencido/inválido en ruta opcional => 401, no silenciosamente público
  assert.equal((await call('GET', '/declarations', { token: 'basura' })).status, 401);
});

test('paginación y orden descendente', async () => {
  const { body: { token } } = await register('paginador');
  for (let i = 1; i <= 3; i++) {
    await call('POST', '/declarations', { token, body: { recipientName: 'Z', body: `msg ${i}` } });
  }
  const page = await call('GET', '/declarations?limit=2&offset=0', { token });
  assert.equal(page.body.items.length, 2);
  assert.equal(page.body.items[0].body, 'msg 3');
  assert.ok(page.body.total >= 3);
  assert.equal((await call('GET', '/declarations?limit=999')).status, 400);
});

test('JSON malformado y ruta inexistente', async () => {
  const res = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{malo',
  });
  assert.equal(res.status, 400);
  assert.equal((await call('GET', '/nada')).status, 404);
});
