// Datos de demostración: `npm run seed` (agrega `-- --reset` para borrar todo antes).
import bcrypt from 'bcryptjs';
import { config } from '../src/config.js';
import { openDb } from '../src/db.js';
import { seedChats } from './seed-chats.js';

export const DEMO_PASSWORD = 'itla1234';

const db = openDb(config.dbPath);

if (process.argv.includes('--reset')) {
  for (const t of ['messages', 'conversations', 'notifications', 'reactions', 'comments', 'crushes', 'declarations', 'users']) db.exec(`DELETE FROM ${t}`);
  db.exec("DELETE FROM sqlite_sequence WHERE name IN ('users', 'declarations', 'comments')");
}
if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n > 0) {
  console.error('La base ya tiene usuarios. Usa `npm run seed -- --reset` para empezar de cero.');
  process.exit(1);
}

const USERS = [
  ['sofia', 'Sofía', 'Martínez'],
  ['carlos', 'Carlos', 'Peña'],
  ['valeria', 'Valeria', 'Núñez'],
  ['miguel', 'Miguel', 'Rosario'],
  ['camila', 'Camila', 'Ferreira'],
  ['andres', 'Andrés', 'Castillo'],
  ['lucia', 'Lucía', 'Almonte'],
  ['diego', 'Diego', 'Santana'],
];

const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
const insertUser = db.prepare('INSERT INTO users (username, password_hash, first_name, last_name) VALUES (?, ?, ?, ?)');
const id = {};
for (const [username, first, last] of USERS) id[username] = Number(insertUser.run(username, hash, first, last).lastInsertRowid);
const fullName = Object.fromEntries(USERS.map(([u, f, l]) => [u, `${f} ${l}`]));

const iso = (minutesAgo) => new Date(Date.now() - minutesAgo * 60000).toISOString();

// [autor, destinatario(usuario) | texto libre, intensidad, pública, anónima, hace N min, cuerpo]
const DECLARATIONS = [
  ['carlos', 'sofia', 5, true, false, 20, 'Sofía, te vi en el laboratorio de redes y desde entonces no me concentro en nada. Ya no sé si mi topología está mal o si es que pienso en ti.'],
  ['valeria', 'El chico de la biblioteca', 1, true, true, 55, 'Siempre te sientas en la mesa del fondo, tercer piso. Solo quería que supieras que alguien se fija en ti. 🌱'],
  ['miguel', 'camila', 2, true, false, 130, 'Camila, ya me aprendí tu pedido de la cafetería. Un día de estos me atrevo a pagártelo.'],
  ['sofia', 'carlos', 4, true, false, 260, 'Carlos, sin rodeos: me gustas desde el primer cuatrimestre y ya no quiero seguir fingiendo que solo somos compañeros de equipo.'],
  ['andres', 'Alguien del grupo de PWEB', 3, true, false, 400, 'Me tienes pensando en ti todo el día, aunque me hagas arreglar el CSS tres veces.'],
  ['lucia', 'diego', 4, true, true, 610, 'Diego, cada vez que sonríes en el pasillo se me olvida a qué salón iba. Esto va en serio.'],
  ['camila', 'miguel', 3, false, false, 780, 'Miguel, esta es solo para miembros: me encanta cómo explicas bases de datos. Me gustas mucho.'],
  ['diego', 'lucia', 2, true, false, 1200, 'Lucía, ¿te gustaría tomar un café después de clases? Sin presión. 💛'],
  ['carlos', 'Mi crush de Estructuras de Datos', 1, true, true, 1500, 'No sé tu nombre, pero me encantó cómo defendiste tu árbol binario. Mariposas leves. 🌱'],
  ['valeria', 'andres', 5, false, true, 1800, 'Andrés, te vi en el laboratorio y mi cerebro hizo kernel panic. Pérdida total de criterio. 🚀'],
  ['andres', 'valeria', 4, false, false, 2300, 'Valeria, lo digo aquí donde solo nos lee la comunidad: eres lo mejor de mi semana.'],
  ['sofia', 'Quien me prestó el cargador', 1, true, false, 3000, 'Gracias por el cargador en la biblioteca. Y por la sonrisa. 🌱'],
  ['miguel', 'sofia', 3, true, true, 4300, 'Sofía, tu risa se escucha desde el otro lado del campus y no me quejo.'],
  ['lucia', 'carlos', 2, false, false, 5600, 'Carlos, me caes demasiado bien como para no decírtelo: me interesas.'],
];

const insertDecl = db.prepare(`
  INSERT INTO declarations (author_id, recipient_user_id, recipient_name, body, is_public, is_anonymous, intensidad, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
const declIds = DECLARATIONS.map(([author, to, level, pub, anon, ago, body]) => {
  const isUser = to in id;
  return Number(
    insertDecl.run(id[author], isUser ? id[to] : null, isUser ? fullName[to] : to, body, pub ? 1 : 0, anon ? 1 : 0, level, iso(ago))
      .lastInsertRowid,
  );
});

// [índice de declaración, usuario, tipo]
const REACTIONS = [
  [0, 'sofia', 'love'], [0, 'valeria', 'fire'], [0, 'miguel', 'wow'], [0, 'diego', 'laugh'], [0, 'lucia', 'wow'],
  [1, 'carlos', 'aww'], [1, 'camila', 'love'],
  [2, 'camila', 'wow'], [2, 'lucia', 'aww'], [2, 'sofia', 'love'],
  [3, 'carlos', 'love'], [3, 'valeria', 'fire'], [3, 'andres', 'wow'], [3, 'camila', 'love'], [3, 'diego', 'fire'], [3, 'miguel', 'aww'],
  [4, 'valeria', 'laugh'], [5, 'diego', 'love'], [5, 'sofia', 'fire'], [5, 'andres', 'wow'],
  [7, 'lucia', 'love'], [8, 'sofia', 'laugh'], [11, 'carlos', 'aww'],
];
const insertReaction = db.prepare('INSERT INTO reactions (declaration_id, user_id, type) VALUES (?, ?, ?)');
for (const [i, user, type] of REACTIONS) insertReaction.run(declIds[i], id[user], type);

// [índice de declaración, usuario, comentario, hace N min]
const COMMENTS = [
  [0, 'sofia', '¡Qué bonito, Carlos! 😳', 15],
  [0, 'valeria', 'Esto es lo más ITLA que he leído hoy jajaja', 12],
  [0, 'diego', 'Kernel panic de amor 😂', 8],
  [3, 'carlos', 'Yo tampoco quiero seguir fingiendo… hablemos mañana.', 200],
  [3, 'camila', 'AAAAH los shippeo 💘', 190],
  [5, 'diego', 'Creo que sé quién eres 👀', 500],
  [2, 'camila', 'Acepto el café 😌', 100],
];
const insertComment = db.prepare('INSERT INTO comments (declaration_id, author_id, body, created_at) VALUES (?, ?, ?, ?)');
for (const [i, user, body, ago] of COMMENTS) insertComment.run(declIds[i], id[user], body, iso(ago));

// Match ciego: sofia <-> carlos y lucia <-> diego son mutuos; el resto queda en secreto.
const insertCrush = db.prepare('INSERT INTO crushes (user_id, target_id) VALUES (?, ?)');
for (const [a, b] of [
  ['sofia', 'carlos'], ['carlos', 'sofia'], ['lucia', 'diego'], ['diego', 'lucia'],
  ['valeria', 'andres'], ['camila', 'miguel'], ['andres', 'camila'],
]) insertCrush.run(id[a], id[b]);

const chatMessages = seedChats(db);
console.log(`Listo: ${USERS.length} usuarios, ${DECLARATIONS.length} declaraciones, ${REACTIONS.length} reacciones, ${COMMENTS.length} comentarios, ${chatMessages} mensajes.`);
console.log(`Usuarios: ${USERS.map(([u]) => u).join(', ')} — clave de todos: ${DEMO_PASSWORD}`);
