import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  // La primera versión de la mensajería usaba otro esquema (a_knows_b): se recrea (eran datos de demo).
  const convCols = db.prepare('PRAGMA table_info(conversations)').all();
  if (convCols.length && !convCols.some((c) => c.name === 'secret_from')) {
    db.exec('DROP TABLE IF EXISTS messages; DROP TABLE conversations;');
  }
  const hadNotifications = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'notifications'").get();
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      username      TEXT    NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT    NOT NULL,
      first_name    TEXT    NOT NULL,
      last_name     TEXT    NOT NULL,
      avatar        TEXT,
      created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS declarations (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      author_id         INTEGER NOT NULL REFERENCES users(id),
      recipient_user_id INTEGER REFERENCES users(id),
      recipient_name    TEXT    NOT NULL,
      body              TEXT    NOT NULL,
      is_public         INTEGER NOT NULL DEFAULT 1 CHECK (is_public IN (0, 1)),
      is_anonymous      INTEGER NOT NULL DEFAULT 0 CHECK (is_anonymous IN (0, 1)),
      intensidad        INTEGER NOT NULL DEFAULT 3 CHECK (intensidad BETWEEN 1 AND 5),
      created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE INDEX IF NOT EXISTS idx_declarations_public_created ON declarations (is_public, id DESC);
    CREATE INDEX IF NOT EXISTS idx_declarations_author ON declarations (author_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_declarations_recipient ON declarations (recipient_user_id, id DESC);

    CREATE TABLE IF NOT EXISTS reactions (
      declaration_id INTEGER NOT NULL REFERENCES declarations(id) ON DELETE CASCADE,
      user_id        INTEGER NOT NULL REFERENCES users(id),
      type           TEXT    NOT NULL,
      created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      PRIMARY KEY (declaration_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS comments (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      declaration_id INTEGER NOT NULL REFERENCES declarations(id) ON DELETE CASCADE,
      author_id      INTEGER NOT NULL REFERENCES users(id),
      body           TEXT    NOT NULL,
      created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE INDEX IF NOT EXISTS idx_comments_declaration ON comments (declaration_id, id);

    -- Match ciego: crushes secretos; hay match cuando la elección es mutua.
    CREATE TABLE IF NOT EXISTS crushes (
      user_id    INTEGER NOT NULL REFERENCES users(id),
      target_id  INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      PRIMARY KEY (user_id, target_id),
      CHECK (user_id <> target_id)
    );
    CREATE INDEX IF NOT EXISTS idx_crushes_target ON crushes (target_id);

    -- Notificaciones: declaración recibida, reacción, comentario o match.
    CREATE TABLE IF NOT EXISTS notifications (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id        INTEGER NOT NULL REFERENCES users(id),
      type           TEXT    NOT NULL CHECK (type IN ('declaration', 'reaction', 'comment', 'match')),
      actor_id       INTEGER REFERENCES users(id),
      declaration_id INTEGER REFERENCES declarations(id) ON DELETE CASCADE,
      detail         TEXT,
      is_read        INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
      created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, id DESC);

    -- Mensajería. Conversación "abierta" (secret_from = 0): ambos se conocen. Conversación "secreta"
    -- (secret_from = id del admirador anónimo): el destinatario no ve quién es hasta que revealed = 1.
    CREATE TABLE IF NOT EXISTS conversations (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_a      INTEGER NOT NULL REFERENCES users(id),
      user_b      INTEGER NOT NULL REFERENCES users(id),
      secret_from INTEGER NOT NULL DEFAULT 0,
      revealed    INTEGER NOT NULL DEFAULT 0 CHECK (revealed IN (0, 1)),
      created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      UNIQUE (user_a, user_b, secret_from),
      CHECK (user_a < user_b)
    );
    CREATE TABLE IF NOT EXISTS messages (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      sender_id       INTEGER NOT NULL REFERENCES users(id),
      body            TEXT    NOT NULL,
      read_at         TEXT,
      created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages (conversation_id, id);
  `);

  // Bases anteriores a las notificaciones: genera las que corresponden a la actividad existente.
  if (!hadNotifications) {
    db.exec(`
      INSERT INTO notifications (user_id, type, actor_id, declaration_id, created_at)
        SELECT recipient_user_id, 'declaration', author_id, id, created_at FROM declarations
        WHERE recipient_user_id IS NOT NULL AND recipient_user_id <> author_id;
      INSERT INTO notifications (user_id, type, actor_id, declaration_id, detail, created_at)
        SELECT d.author_id, 'reaction', r.user_id, d.id, r.type, r.created_at
        FROM reactions r JOIN declarations d ON d.id = r.declaration_id WHERE r.user_id <> d.author_id;
      INSERT INTO notifications (user_id, type, actor_id, declaration_id, created_at)
        SELECT d.author_id, 'comment', c.author_id, d.id, c.created_at
        FROM comments c JOIN declarations d ON d.id = c.declaration_id WHERE c.author_id <> d.author_id;
    `);
  }

  // Migración para bases creadas antes de existir la columna avatar.
  const cols = db.prepare('PRAGMA table_info(users)').all();
  if (!cols.some((c) => c.name === 'avatar')) db.exec('ALTER TABLE users ADD COLUMN avatar TEXT');

  const dCols = db.prepare('PRAGMA table_info(declarations)').all();
  if (!dCols.some((c) => c.name === 'intensidad')) {
    db.exec('ALTER TABLE declarations ADD COLUMN intensidad INTEGER NOT NULL DEFAULT 3 CHECK (intensidad BETWEEN 1 AND 5)');
  }

  return db;
}
