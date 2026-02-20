import type { Database } from "bun:sqlite";

type MessageType = "text" | "image" | "video" | "audio" | "document";

export type MessageQueryFilters = {
  chat?: string;
  from?: string;
  before?: number;
  after?: number;
  type?: MessageType;
};

export type MessageRow = {
  chat_jid: string;
  msg_id: string;
  sender_jid: string | null;
  ts: number;
  from_me: number;
  text: string | null;
  media_type: string | null;
  snippet: string | null;
};

export class MessagesRepository {
  constructor(private readonly db: Database) {}

  hasFts5(): boolean {
    const row = this.db
      .query<{ name: string }, []>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'messages_fts'",
      )
      .get();

    return Boolean(row?.name);
  }

  list(filters: MessageQueryFilters, limit: number): MessageRow[] {
    const params: Array<string | number> = [];
    const where = buildWhereClause(filters, params, "m");

    params.push(sanitizeLimit(limit));

    const sql = `
      SELECT
        m.chat_jid,
        m.msg_id,
        m.sender_jid,
        m.ts,
        m.from_me,
        m.text,
        m.media_type,
        COALESCE(m.media_caption, m.filename) AS snippet
      FROM messages m
      ${where}
      ORDER BY m.ts DESC, m.rowid DESC
      LIMIT ?
    `;

    return this.db.query(sql).all(...params) as MessageRow[];
  }

  searchFts(
    query: string,
    filters: MessageQueryFilters,
    limit: number,
  ): MessageRow[] {
    const params: Array<string | number> = [query];
    const where = buildWhereClause(filters, params, "m", true);

    params.push(sanitizeLimit(limit));

    const sql = `
      SELECT
        m.chat_jid,
        m.msg_id,
        m.sender_jid,
        m.ts,
        m.from_me,
        m.text,
        m.media_type,
        snippet(messages_fts, 0, '[', ']', '…', 16) AS snippet
      FROM messages_fts
      JOIN messages m ON m.rowid = messages_fts.rowid
      ${where}
      ORDER BY bm25(messages_fts), m.ts DESC
      LIMIT ?
    `;

    return this.db.query(sql).all(...params) as MessageRow[];
  }

  searchLike(
    query: string,
    filters: MessageQueryFilters,
    limit: number,
  ): MessageRow[] {
    const params: Array<string | number> = [];
    const where = buildWhereClause(filters, params, "m");
    const pattern = `%${query}%`;
    params.push(pattern, pattern, pattern);
    params.push(sanitizeLimit(limit));

    const sql = `
      SELECT
        m.chat_jid,
        m.msg_id,
        m.sender_jid,
        m.ts,
        m.from_me,
        m.text,
        m.media_type,
        COALESCE(m.media_caption, m.filename) AS snippet
      FROM messages m
      ${where}
      ${where ? "AND" : "WHERE"}
        (
          COALESCE(m.text, '') LIKE ?
          OR COALESCE(m.media_caption, '') LIKE ?
          OR COALESCE(m.filename, '') LIKE ?
        )
      ORDER BY m.ts DESC, m.rowid DESC
      LIMIT ?
    `;

    return this.db.query(sql).all(...params) as MessageRow[];
  }
}

function sanitizeLimit(limit: number): number {
  if (!Number.isFinite(limit)) {
    return 50;
  }

  return Math.max(1, Math.min(500, Math.floor(limit)));
}

function buildWhereClause(
  filters: MessageQueryFilters,
  params: Array<string | number>,
  alias: string,
  includeFtsMatch = false,
): string {
  const conditions: string[] = [];

  if (includeFtsMatch) {
    conditions.push("messages_fts MATCH ?");
  }

  if (filters.chat) {
    conditions.push(`${alias}.chat_jid = ?`);
    params.push(filters.chat);
  }

  if (filters.from) {
    conditions.push(`${alias}.sender_jid = ?`);
    params.push(filters.from);
  }

  if (typeof filters.after === "number") {
    conditions.push(`${alias}.ts >= ?`);
    params.push(filters.after);
  }

  if (typeof filters.before === "number") {
    conditions.push(`${alias}.ts <= ?`);
    params.push(filters.before);
  }

  if (filters.type) {
    conditions.push(`${alias}.media_type = ?`);
    params.push(filters.type);
  }

  return conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
}
