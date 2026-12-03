// Conversaciones de demostración sobre una base que ya tiene los usuarios del seed.
// Se ejecuta sola con `npm run seed:chats` (no hace nada si ya existen conversaciones).
import { pathToFileURL } from 'node:url';
import { config } from '../src/config.js';
import { openDb } from '../src/db.js';

const iso = (minutesAgo) => new Date(Date.now() - minutesAgo * 60000).toISOString();

// [de, para, minutos atrás, texto, leído por el otro, admirador secreto (opcional)]
const CHATS = [
  // Match ciego: sofia y carlos
  ['carlos', 'sofia', 300, 'Leí tu declaración tres veces. Mi topología de red sigue sin compilar, pero esto sí tiene sentido.', true],
  ['sofia', 'carlos', 285, 'Jajaja, ya éramos dos. Me daba vergüenza decírtelo en el laboratorio.', true],
  ['carlos', 'sofia', 270, '¿Te invito un café en la cafetería después de Redes? Prometo no hablar de paquetes.', true],
  ['sofia', 'carlos', 40, 'Sí. Me encantaría. Mañana a las 3, en la mesa del fondo.', true],
  ['carlos', 'sofia', 12, 'Ahí estaré, con dos cafés y los nervios de la primera cita.', false],
  ['carlos', 'sofia', 11, 'Gracias por atreverte a escribirme primero.', false],
  // Match ciego: lucia y diego
  ['diego', 'lucia', 180, 'Entonces fuiste tú la que me dedicó esas líneas. Me hiciste el día.', true],
  ['lucia', 'diego', 170, 'Culpable. ¿Qué tal si el café lo pagamos a medias?', true],
  ['diego', 'lucia', 60, 'Trato hecho. Aunque siempre voy a querer invitarte yo.', false],
  // Admirador secreto: valeria le escribe a andres sin revelarse
  ['andres', 'valeria', 420, 'Me llegó una declaración anónima y no he podido dejar de pensar en ella. ¿Quién eres?', true, 'valeria'],
  ['valeria', 'andres', 400, 'Alguien que te ve cada martes en el laboratorio y siempre se queda sin palabras.', true, 'valeria'],
  ['andres', 'valeria', 20, 'Me muero de curiosidad. Al menos dime si me conoces bien.', false, 'valeria'],
];

export function seedChats(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM conversations').get().n > 0) return 0;
  const id = Object.fromEntries(db.prepare('SELECT id, username FROM users').all().map((u) => [u.username, u.id]));
  const needed = ['sofia', 'carlos', 'lucia', 'diego', 'valeria', 'andres'];
  if (needed.some((u) => !id[u])) return 0; // base sin los usuarios del seed

  const insertConv = db.prepare('INSERT INTO conversations (user_a, user_b, secret_from, created_at) VALUES (?, ?, ?, ?)');
  const insertMsg = db.prepare(
    'INSERT INTO messages (conversation_id, sender_id, body, read_at, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  const conv = {};
  let n = 0;
  for (const [from, to, ago, body, read, secret] of CHATS) {
    const [a, b] = id[from] < id[to] ? [id[from], id[to]] : [id[to], id[from]];
    const secretFrom = secret ? id[secret] : 0;
    const key = `${a}-${b}-${secretFrom}`;
    conv[key] ??= Number(insertConv.run(a, b, secretFrom, iso(ago)).lastInsertRowid);
    insertMsg.run(conv[key], id[from], body, read ? iso(ago - 1) : null, iso(ago));
    n++;
  }
  return n;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const n = seedChats(openDb(config.dbPath));
  console.log(n ? `Listo: ${n} mensajes de demostración.` : 'Nada que hacer (ya hay conversaciones o faltan los usuarios del seed).');
}
