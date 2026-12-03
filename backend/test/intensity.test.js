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

test('intensidad: por defecto 3, rango 1-5, filtros, orden y estadísticas', async () => {
  const { body: { token } } = await call('POST', '/auth/register', {
    body: { username: 'intenso', password: 'secreto1', firstName: 'I', lastName: 'N' },
  });
  const post = (extra) => call('POST', '/declarations', { token, body: { recipientName: 'X', body: 'hola', ...extra } });

  const empty = (await call('GET', '/stats')).body;
  assert.equal(empty.total, 0);
  assert.equal(empty.averageIntensity, null);
  assert.deepEqual(empty.distribution, [1, 2, 3, 4, 5].map((level) => ({ level, count: 0 })));

  assert.equal((await post()).body.intensity, 3);
  assert.equal((await post({ intensity: 1 })).body.intensity, 1);
  assert.equal((await post({ intensity: 5 })).body.intensity, 5);
  assert.equal((await post({ intensity: 4, isPublic: false })).body.intensity, 4);

  for (const bad of [0, 6, 2.5, '3']) {
    const r = await post({ intensity: bad });
    assert.equal(r.status, 400, `intensidad ${bad}`);
  }

  const intense = await call('GET', '/declarations?intensity=intense', { token });
  assert.deepEqual(intense.body.items.map((d) => d.intensity).sort(), [4, 5]);
  assert.equal(intense.body.total, 2);

  const soft = await call('GET', '/declarations?intensity=soft', { token });
  assert.deepEqual(soft.body.items.map((d) => d.intensity).sort(), [1, 3]);

  // Visitante: la filtrada respeta la visibilidad (la 4 es privada)
  const guestIntense = await call('GET', '/declarations?intensity=intense');
  assert.deepEqual(guestIntense.body.items.map((d) => d.intensity), [5]);

  const sorted = await call('GET', '/declarations?sort=intensity', { token });
  assert.deepEqual(sorted.body.items.map((d) => d.intensity), [5, 4, 3, 1]);

  assert.equal((await call('GET', '/declarations?intensity=zzz')).status, 400);

  const stats = await call('GET', '/stats');
  assert.equal(stats.body.total, 4);
  assert.equal(stats.body.averageIntensity, 3.3); // (3+1+5+4)/4 = 3.25
  assert.deepEqual(stats.body.distribution.map((d) => d.count), [1, 0, 1, 1, 1]);
});
