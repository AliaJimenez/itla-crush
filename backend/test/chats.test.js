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

const declare = (from, to, extra = {}) =>
  call('POST', '/declarations', { token: from.token, body: { recipientUserId: to.user.id, body: 'hola', ...extra } });

test('sin relación no se puede hablar; con declaración visible sí, para ambos', async () => {
  const a = await register('c_ana');
  const b = await register('c_beto');
  const x = await register('c_extra');

  assert.equal((await call('GET', '/chats')).status, 401);
  assert.equal((await call('POST', '/chats', { token: a.token, body: { userId: b.user.id } })).status, 403);
  assert.equal((await call('POST', '/chats', { token: a.token, body: { userId: a.user.id } })).status, 400);
  assert.equal((await call('POST', '/chats', { token: a.token, body: {} })).status, 400);
  assert.equal((await call('POST', '/chats', { token: a.token, body: { userId: 99999 } })).status, 403);

  await declare(a, b); // a se declara a b (visible)

  // Aparece como sugerencia para los dos, con el contexto correcto
  let la = (await call('GET', '/chats', { token: a.token })).body;
  assert.deepEqual(la.suggestions.map((s) => [s.username, s.context]), [['c_beto', 'sent']]);
  let lb = (await call('GET', '/chats', { token: b.token })).body;
  assert.deepEqual(lb.suggestions.map((s) => [s.username, s.context]), [['c_ana', 'received']]);

  // Un tercero sigue sin poder
  assert.equal((await call('POST', '/chats', { token: x.token, body: { userId: a.user.id } })).status, 403);

  const conv = await call('POST', '/chats', { token: b.token, body: { userId: a.user.id } });
  assert.equal(conv.status, 201);
  assert.equal(conv.body.partner.username, 'c_ana');
  assert.equal(conv.body.hiddenFromThem, false);
  // idempotente: la misma conversación para ambos
  const again = await call('POST', '/chats', { token: a.token, body: { userId: b.user.id } });
  assert.equal(again.status, 200);
  assert.equal(again.body.id, conv.body.id);
  assert.equal(again.body.partner.username, 'c_beto');

  // ya no es sugerencia
  la = (await call('GET', '/chats', { token: a.token })).body;
  assert.equal(la.suggestions.length, 0);
  assert.equal(la.items.length, 1);
});

test('mensajes: enviar, leer, no leídos, sondeo con after y "visto"', async () => {
  const a = await register('m_ana');
  const b = await register('m_beto');
  const c = await register('m_cata');
  await declare(a, b);
  const conv = (await call('POST', '/chats', { token: a.token, body: { userId: b.user.id } })).body;
  const path = `/chats/${conv.id}/messages`;

  assert.equal((await call('POST', path, { token: a.token, body: { body: '   ' } })).status, 400);
  assert.equal((await call('POST', path, { token: a.token, body: { body: 'x'.repeat(1001) } })).status, 400);
  const m1 = await call('POST', path, { token: a.token, body: { body: 'Hola, leí que me dedicaste algo' } });
  assert.equal(m1.status, 201);
  assert.equal(m1.body.mine, true);
  await call('POST', path, { token: a.token, body: { body: '¿Café?' } });

  // Terceros no existen para esta conversación
  assert.equal((await call('GET', path, { token: c.token })).status, 404);
  assert.equal((await call('POST', path, { token: c.token, body: { body: 'intruso' } })).status, 404);
  assert.equal((await call('GET', '/chats/abc/messages', { token: a.token })).status, 404);

  // b ve 2 no leídos
  assert.equal((await call('GET', '/chats/summary', { token: b.token })).body.unread, 2);
  assert.equal((await call('GET', '/chats', { token: b.token })).body.items[0].unread, 2);
  assert.equal((await call('GET', '/chats', { token: a.token })).body.items[0].unread, 0);

  // a aún no tiene "visto"
  assert.equal((await call('GET', path, { token: a.token })).body.seenUpTo, 0);

  // b abre la conversación: ve los mensajes y quedan leídos
  const opened = await call('GET', path, { token: b.token });
  assert.deepEqual(opened.body.items.map((m) => [m.body, m.mine]), [['Hola, leí que me dedicaste algo', false], ['¿Café?', false]]);
  assert.equal((await call('GET', '/chats/summary', { token: b.token })).body.unread, 0);

  // ahora a ve que sus mensajes fueron vistos
  const seen = (await call('GET', path, { token: a.token })).body;
  assert.equal(seen.seenUpTo, seen.items[1].id);

  // sondeo: solo lo nuevo
  const last = opened.body.items[1].id;
  await call('POST', path, { token: b.token, body: { body: 'Claro, me encantaría' } });
  const poll = await call('GET', `${path}?after=${last}`, { token: a.token });
  assert.deepEqual(poll.body.items.map((m) => [m.body, m.mine]), [['Claro, me encantaría', false]]);
  assert.equal((await call('GET', `${path}?after=${poll.body.items[0].id}`, { token: a.token })).body.items.length, 0);
});

test('match permite hablar aunque no haya declaraciones', async () => {
  const a = await register('k_ana');
  const b = await register('k_beto');
  await call('POST', '/matches/picks', { token: a.token, body: { userId: b.user.id } });
  assert.equal((await call('POST', '/chats', { token: a.token, body: { userId: b.user.id } })).status, 403); // aún no es mutuo
  await call('POST', '/matches/picks', { token: b.token, body: { userId: a.user.id } });

  const sug = (await call('GET', '/chats', { token: a.token })).body.suggestions;
  assert.deepEqual(sug.map((s) => [s.username, s.context]), [['k_beto', 'match']]);
  const conv = await call('POST', '/chats', { token: b.token, body: { userId: a.user.id } });
  assert.equal(conv.status, 201);
  assert.equal(conv.body.context, 'match');
  assert.equal(conv.body.hiddenFromThem, false);
});

test('admirador secreto: el destinatario no ve quién es, hasta que se revela', async () => {
  const lover = await register('s_lover');
  const crush = await register('s_crush');
  const spy = await register('s_spy');

  const d = (await declare(lover, crush, { isAnonymous: true, isPublic: false })).body;
  assert.equal(d.author, null);

  // El destinatario solo recibe la declaración como sugerencia, jamás un userId
  const sug = (await call('GET', '/chats', { token: crush.token })).body.suggestions;
  assert.equal(sug.length, 1);
  assert.equal(sug[0].kind, 'secret');
  assert.equal(sug[0].declarationId, d.id);
  assert.ok(!('userId' in sug[0]) && !('username' in sug[0]));

  // No se puede descubrir al autor probando ids
  assert.equal((await call('POST', '/chats', { token: crush.token, body: { userId: lover.user.id } })).status, 403);
  // Ni usar la declaración de otro
  assert.equal((await call('POST', '/chats', { token: spy.token, body: { declarationId: d.id } })).status, 404);

  const conv = await call('POST', '/chats', { token: crush.token, body: { declarationId: d.id } });
  assert.equal(conv.status, 201);
  assert.equal(conv.body.partner.secret, true);
  assert.equal(conv.body.partner.username, null);
  assert.equal(conv.body.partner.displayName, 'Admirador secreto');
  assert.equal(conv.body.hiddenFromThem, false); // el admirador sí conoce al destinatario
  assert.ok(!JSON.stringify(conv.body).includes('s_lover'));

  // Ninguna de las respuestas filtra la identidad
  await call('POST', `/chats/${conv.body.id}/messages`, { token: crush.token, body: { body: '¿Quién eres?' } });
  const lst = await call('GET', '/chats', { token: crush.token });
  assert.ok(!JSON.stringify(lst.body).includes('s_lover'));
  const msgs = await call('GET', `/chats/${conv.body.id}/messages`, { token: crush.token });
  assert.ok(!JSON.stringify(msgs.body).includes('s_lover'));

  // El autor ve a su destinatario y sabe que es un secreto
  const seenByLover = (await call('GET', '/chats', { token: lover.token })).body.items[0];
  assert.equal(seenByLover.partner.username, 's_crush');
  assert.equal(seenByLover.hiddenFromThem, true);

  // Solo el admirador se puede revelar; al hacerlo, el otro lo ve
  await call('POST', `/chats/${conv.body.id}/reveal`, { token: crush.token }); // no cambia nada para quien ya es conocido
  assert.equal((await call('GET', '/chats', { token: crush.token })).body.items[0].partner.secret, true);
  const rev = await call('POST', `/chats/${conv.body.id}/reveal`, { token: lover.token });
  assert.equal(rev.body.hiddenFromThem, false);
  const after = (await call('GET', '/chats', { token: crush.token })).body.items[0];
  assert.equal(after.partner.username, 's_lover');
  assert.equal(after.partner.secret, undefined);
});

test('el admirador que abre el chat por userId sigue siendo secreto; un match no lo delata', async () => {
  const lover = await register('t_lover');
  const crush = await register('t_crush');
  await declare(lover, crush, { isAnonymous: true });

  // El autor se sugiere a sí mismo como admirador secreto y abre el hilo por userId
  const sug = (await call('GET', '/chats', { token: lover.token })).body.suggestions;
  assert.deepEqual(sug.map((x) => [x.username, x.anonymous]), [['t_crush', true]]);
  const conv = await call('POST', '/chats', { token: lover.token, body: { userId: crush.user.id } });
  assert.equal(conv.status, 201);
  assert.equal(conv.body.hiddenFromThem, true);
  assert.equal((await call('GET', '/chats', { token: crush.token })).body.items[0].partner.secret, true);

  // Si luego hacen match, el hilo secreto sigue siendo secreto (no se enlaza con el match)
  await call('POST', '/matches/picks', { token: lover.token, body: { userId: crush.user.id } });
  await call('POST', '/matches/picks', { token: crush.token, body: { userId: lover.user.id } });
  const items = (await call('GET', '/chats', { token: crush.token })).body.items;
  assert.equal(items.length, 1);
  assert.equal(items[0].partner.secret, true);

  // ...y el match abre un hilo aparte, a cara descubierta
  const open = await call('POST', '/chats', { token: crush.token, body: { userId: lover.user.id } });
  assert.equal(open.status, 201);
  assert.equal(open.body.partner.username, 't_lover');
  assert.equal(open.body.context, 'match');
  assert.notEqual(open.body.id, conv.body.id);

  // El hilo secreto sobrevive aunque se borre la declaración que lo originó
  const decl = (await call('GET', '/declarations?box=received', { token: crush.token })).body.items[0];
  await call('DELETE', `/declarations/${decl.id}`, { token: lover.token });
  assert.ok((await call('GET', '/chats', { token: crush.token })).body.items.some((c) => c.partner.secret));
});

test('anonimato: si el destinatario también se había declarado, el hilo del admirador sigue oculto', async () => {
  const admirer = await register('q_adm');
  const target = await register('q_tgt');
  await declare(target, admirer); // el destinatario ya se había declarado (a la vista) al admirador
  const anon = (await declare(admirer, target, { isAnonymous: true, isPublic: false })).body;

  // El destinatario responde al admirador: ve "Admirador secreto", no a q_adm
  const secret = await call('POST', '/chats', { token: target.token, body: { declarationId: anon.id } });
  assert.equal(secret.status, 201);
  assert.equal(secret.body.partner.secret, true);
  assert.ok(!JSON.stringify((await call('GET', '/chats', { token: target.token })).body.items).includes('q_adm'));

  // Hablar con q_adm por su cuenta es otro hilo, abierto, y no se mezcla con el secreto
  const open = await call('POST', '/chats', { token: target.token, body: { userId: admirer.user.id } });
  assert.equal(open.status, 201);
  assert.equal(open.body.partner.username, 'q_adm');
  assert.notEqual(open.body.id, secret.body.id);

  // Ya no hay sugerencia duplicada del admirador secreto
  const sug = (await call('GET', '/chats', { token: target.token })).body.suggestions;
  assert.equal(sug.filter((x) => x.kind === 'secret').length, 0);

  // Cada uno solo escribe en sus hilos
  await call('POST', `/chats/${secret.body.id}/messages`, { token: target.token, body: { body: '¿Quién eres?' } });
  const adm = (await call('GET', '/chats', { token: admirer.token })).body.items;
  assert.equal(adm.length, 2);
  const secretForAdm = adm.find((c) => c.id === secret.body.id);
  assert.equal(secretForAdm.hiddenFromThem, true);
  assert.equal(secretForAdm.unread, 1);
});
