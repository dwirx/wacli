import type { Database } from "bun:sqlite";

export function initializeSchema(db: Database): void {
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS chats (
      jid TEXT PRIMARY KEY,
      name TEXT,
      kind TEXT NOT NULL DEFAULT 'dm',
      last_message_ts INTEGER
    );

    CREATE TABLE IF NOT EXISTS contacts (
      jid TEXT PRIMARY KEY,
      push_name TEXT,
      full_name TEXT,
      business_name TEXT,
      phone TEXT
    );

    CREATE TABLE IF NOT EXISTS groups (
      jid TEXT PRIMARY KEY,
      name TEXT,
      owner_jid TEXT,
      created_ts INTEGER
    );

    CREATE TABLE IF NOT EXISTS lid_mappings (
      lid_jid TEXT PRIMARY KEY,
      pn_jid TEXT NOT NULL UNIQUE,
      updated_ts INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contact_aliases (
      jid TEXT PRIMARY KEY,
      alias TEXT,
      notes TEXT,
      tags TEXT,
      FOREIGN KEY (jid) REFERENCES contacts(jid) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      rowid INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_jid TEXT NOT NULL,
      msg_id TEXT NOT NULL,
      sender_jid TEXT,
      ts INTEGER NOT NULL,
      from_me INTEGER NOT NULL DEFAULT 0,
      text TEXT,
      media_type TEXT,
      media_caption TEXT,
      filename TEXT,
      mime_type TEXT,
      direct_path TEXT,
      UNIQUE(chat_jid, msg_id)
    );

  `);

  try {
    migrateMessagesFtsIfNeeded(db);
    createMessagesFtsObjects(db);
    rebuildMessagesFtsIndex(db);
  } catch {
    // FTS5 is not available in some SQLite builds; search falls back to LIKE.
  }
}

function migrateMessagesFtsIfNeeded(db: Database): void {
  const row = db
    .query<{ sql: string | null }, []>(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'messages_fts'",
    )
    .get();

  if (!row?.sql) {
    return;
  }

  const isLegacyExternalContent = row.sql.includes("content='messages'");
  if (!isLegacyExternalContent) {
    return;
  }

  db.exec(`
    DROP TRIGGER IF EXISTS messages_ai;
    DROP TRIGGER IF EXISTS messages_ad;
    DROP TRIGGER IF EXISTS messages_au;
    DROP TABLE IF EXISTS messages_fts;
  `);
}

function createMessagesFtsObjects(db: Database): void {
  db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
      body,
      media_caption,
      filename,
      chat_name,
      sender_name
    );

    CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages BEGIN
      INSERT INTO messages_fts(rowid, body, media_caption, filename, chat_name, sender_name)
      VALUES (new.rowid, COALESCE(new.text, ''), COALESCE(new.media_caption, ''), COALESCE(new.filename, ''), '', '');
    END;

    CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages BEGIN
      INSERT INTO messages_fts(messages_fts, rowid, body, media_caption, filename, chat_name, sender_name)
      VALUES('delete', old.rowid, COALESCE(old.text, ''), COALESCE(old.media_caption, ''), COALESCE(old.filename, ''), '', '');
    END;

    CREATE TRIGGER IF NOT EXISTS messages_au AFTER UPDATE ON messages BEGIN
      INSERT INTO messages_fts(messages_fts, rowid, body, media_caption, filename, chat_name, sender_name)
      VALUES('delete', old.rowid, COALESCE(old.text, ''), COALESCE(old.media_caption, ''), COALESCE(old.filename, ''), '', '');
      INSERT INTO messages_fts(rowid, body, media_caption, filename, chat_name, sender_name)
      VALUES (new.rowid, COALESCE(new.text, ''), COALESCE(new.media_caption, ''), COALESCE(new.filename, ''), '', '');
    END;
  `);
}

function rebuildMessagesFtsIndex(db: Database): void {
  db.exec(`
    DELETE FROM messages_fts;
    INSERT INTO messages_fts(rowid, body, media_caption, filename, chat_name, sender_name)
    SELECT
      rowid,
      COALESCE(text, ''),
      COALESCE(media_caption, ''),
      COALESCE(filename, ''),
      '',
      ''
    FROM messages;
  `);
}
