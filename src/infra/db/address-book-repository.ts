import type { Database } from "bun:sqlite";

export type ContactRow = {
  jid: string;
  push_name: string | null;
  full_name: string | null;
  business_name: string | null;
  phone: string | null;
  alias: string | null;
  notes: string | null;
  tags: string[];
};

export type ChatRow = {
  jid: string;
  name: string | null;
  kind: string;
  last_message_ts: number | null;
};

export type GroupRow = {
  jid: string;
  name: string | null;
  owner_jid: string | null;
  created_ts: number | null;
};

export class AddressBookRepository {
  constructor(private readonly db: Database) {}

  listContacts(query: string | undefined, limit: number): ContactRow[] {
    const params: Array<string | number> = [Math.max(1, Math.min(500, limit))];
    const where = query
      ? "WHERE c.jid LIKE ? OR c.push_name LIKE ? OR c.full_name LIKE ? OR c.business_name LIKE ? OR a.alias LIKE ? OR pn.jid LIKE ? OR pn.phone LIKE ?"
      : "";

    if (query) {
      const pattern = `%${query}%`;
      params.unshift(
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
      );
    }

    const rows = this.db
      .query(
        `
          SELECT
            c.jid,
            c.push_name,
            c.full_name,
            c.business_name,
            COALESCE(c.phone, pn.phone) AS phone,
            a.alias,
            a.notes,
            a.tags
          FROM contacts c
          LEFT JOIN contact_aliases a ON a.jid = c.jid
          LEFT JOIN lid_mappings lm ON lm.lid_jid = c.jid
          LEFT JOIN contacts pn ON pn.jid = lm.pn_jid
          ${where}
          ORDER BY COALESCE(a.alias, c.full_name, c.push_name, c.business_name, c.jid) COLLATE NOCASE ASC
          LIMIT ?
        `,
      )
      .all(...params) as Array<
      Omit<ContactRow, "tags"> & {
        tags: string | null;
      }
    >;

    return rows.map((row) => ({ ...row, tags: parseTags(row.tags) }));
  }

  getContactByJid(jid: string): ContactRow | null {
    const row = this.db
      .query(
        `
          SELECT
            c.jid,
            c.push_name,
            c.full_name,
            c.business_name,
            COALESCE(c.phone, pn.phone) AS phone,
            a.alias,
            a.notes,
            a.tags
          FROM contacts c
          LEFT JOIN contact_aliases a ON a.jid = c.jid
          LEFT JOIN lid_mappings lm ON lm.lid_jid = c.jid
          LEFT JOIN contacts pn ON pn.jid = lm.pn_jid
          WHERE c.jid = ?
          LIMIT 1
        `,
      )
      .get(jid) as
      | (Omit<ContactRow, "tags"> & {
          tags: string | null;
        })
      | null;

    if (!row) {
      return null;
    }

    return { ...row, tags: parseTags(row.tags) };
  }

  upsertAlias(jid: string, alias: string): void {
    this.ensureContactRow(jid);
    this.db
      .query(
        `
          INSERT INTO contact_aliases (jid, alias, notes, tags)
          VALUES (?, ?, NULL, NULL)
          ON CONFLICT(jid) DO UPDATE SET alias = excluded.alias
        `,
      )
      .run(jid, alias);
  }

  clearAlias(jid: string): void {
    this.db
      .query("UPDATE contact_aliases SET alias = NULL WHERE jid = ?")
      .run(jid);
  }

  addTag(jid: string, tag: string): string[] {
    this.ensureContactRow(jid);
    const tags = new Set(this.getTags(jid));
    tags.add(tag);
    const normalized = [...tags].sort();
    this.upsertTags(jid, normalized);
    return normalized;
  }

  removeTag(jid: string, tag: string): string[] {
    this.ensureContactRow(jid);
    const tags = new Set(this.getTags(jid));
    tags.delete(tag);
    const normalized = [...tags].sort();
    this.upsertTags(jid, normalized);
    return normalized;
  }

  listChats(query: string | undefined, limit: number): ChatRow[] {
    const params: Array<string | number> = [Math.max(1, Math.min(500, limit))];
    const where = query ? "WHERE jid LIKE ? OR name LIKE ?" : "";
    if (query) {
      const pattern = `%${query}%`;
      params.unshift(pattern, pattern);
    }

    return this.db
      .query(
        `
          SELECT jid, name, kind, last_message_ts
          FROM chats
          ${where}
          ORDER BY COALESCE(last_message_ts, 0) DESC, jid ASC
          LIMIT ?
        `,
      )
      .all(...params) as ChatRow[];
  }

  getChatByJid(jid: string): ChatRow | null {
    return this.db
      .query(
        `
          SELECT jid, name, kind, last_message_ts
          FROM chats
          WHERE jid = ?
          LIMIT 1
        `,
      )
      .get(jid) as ChatRow | null;
  }

  listGroups(query: string | undefined, limit: number): GroupRow[] {
    const params: Array<string | number> = [Math.max(1, Math.min(500, limit))];
    const where = query ? "WHERE jid LIKE ? OR name LIKE ?" : "";
    if (query) {
      const pattern = `%${query}%`;
      params.unshift(pattern, pattern);
    }

    return this.db
      .query(
        `
          SELECT jid, name, owner_jid, created_ts
          FROM groups
          ${where}
          ORDER BY COALESCE(created_ts, 0) DESC, jid ASC
          LIMIT ?
        `,
      )
      .all(...params) as GroupRow[];
  }

  getGroupByJid(jid: string): GroupRow | null {
    return this.db
      .query(
        `
          SELECT jid, name, owner_jid, created_ts
          FROM groups
          WHERE jid = ?
          LIMIT 1
        `,
      )
      .get(jid) as GroupRow | null;
  }

  private getTags(jid: string): string[] {
    const row = this.db
      .query<{ tags: string | null }, [string]>(
        "SELECT tags FROM contact_aliases WHERE jid = ? LIMIT 1",
      )
      .get(jid);
    return parseTags(row?.tags ?? null);
  }

  private upsertTags(jid: string, tags: string[]): void {
    const raw = tags.length > 0 ? JSON.stringify(tags) : null;
    this.db
      .query(
        `
          INSERT INTO contact_aliases (jid, alias, notes, tags)
          VALUES (?, NULL, NULL, ?)
          ON CONFLICT(jid) DO UPDATE SET tags = excluded.tags
        `,
      )
      .run(jid, raw);
  }

  private ensureContactRow(jid: string): void {
    const phone = jidToPhone(jid);
    this.db
      .query(
        `
          INSERT INTO contacts (jid, push_name, full_name, business_name, phone)
          VALUES (?, NULL, NULL, NULL, ?)
          ON CONFLICT(jid) DO NOTHING
        `,
      )
      .run(jid, phone);
  }
}

function parseTags(raw: string | null): string[] {
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

function jidToPhone(jid: string): string | null {
  const [left] = jid.split("@");
  if (!left || !/^\d+$/.test(left)) {
    return null;
  }
  return left;
}
