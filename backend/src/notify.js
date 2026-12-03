// Crea notificaciones. Una por (db): los statements preparados se reutilizan.
const cache = new WeakMap();

export function notifier(db) {
  let insert = cache.get(db);
  if (!insert) {
    insert = db.prepare(
      'INSERT INTO notifications (user_id, type, actor_id, declaration_id, detail) VALUES (?, ?, ?, ?, ?)',
    );
    cache.set(db, insert);
  }
  // Nunca te notificas a ti mismo.
  return ({ userId, type, actorId = null, declarationId = null, detail = null }) => {
    if (!userId || userId === actorId) return;
    insert.run(userId, type, actorId, declarationId, detail);
  };
}
