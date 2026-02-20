import { openDatabase } from "../../infra/db/database";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  type MessageQueryFilters,
  type MessageRow,
  MessagesRepository,
} from "../../infra/db/messages-repository";

export type MessageType = "text" | "image" | "video" | "audio" | "document";

export type ListMessagesOptions = {
  storeDir: string;
  chat?: string;
  from?: string;
  limit: number;
  before?: number;
  after?: number;
  type?: MessageType;
};

export type SearchMessagesOptions = ListMessagesOptions & {
  query: string;
};

export type ShowMessageOptions = {
  storeDir: string;
  chat: string;
  id: string;
};

export type MessageContextOptions = {
  storeDir: string;
  chat: string;
  id: string;
  before: number;
  after: number;
};

export type MessageExportOptions = {
  storeDir: string;
  format: "json" | "csv";
  output: string;
  query?: string;
  chat?: string;
  from?: string;
  limit: number;
  before?: number;
  after?: number;
  type?: MessageType;
};

export type MessageExportResult = {
  format: "json" | "csv";
  output: string;
  count: number;
};

export type MessageItem = {
  chatJid: string;
  msgId: string;
  senderJid: string | null;
  ts: number;
  fromMe: boolean;
  text: string | null;
  mediaType: string | null;
  snippet: string | null;
};

export type SearchMessagesResult = {
  mode: "fts" | "like";
  warning: string | null;
  items: MessageItem[];
};

export type MessageContextResult = {
  target: MessageItem;
  beforeItems: MessageItem[];
  afterItems: MessageItem[];
};

export interface MessagesService {
  list: (options: ListMessagesOptions) => Promise<MessageItem[]>;
  search: (options: SearchMessagesOptions) => Promise<SearchMessagesResult>;
  show: (options: ShowMessageOptions) => Promise<MessageItem | null>;
  context: (
    options: MessageContextOptions,
  ) => Promise<MessageContextResult | null>;
  export: (options: MessageExportOptions) => Promise<MessageExportResult>;
}

export class DefaultMessagesService implements MessagesService {
  async list(options: ListMessagesOptions): Promise<MessageItem[]> {
    const db = openDatabase(options.storeDir);

    try {
      const repository = new MessagesRepository(db);
      return repository
        .list(toFilters(options), options.limit)
        .map(mapMessageRowToItem);
    } finally {
      db.close(false);
    }
  }

  async search(options: SearchMessagesOptions): Promise<SearchMessagesResult> {
    const db = openDatabase(options.storeDir);

    try {
      const repository = new MessagesRepository(db);
      const filters = toFilters(options);

      if (repository.hasFts5()) {
        try {
          const rows = repository.searchFts(
            options.query,
            filters,
            options.limit,
          );
          return {
            mode: "fts",
            warning: null,
            items: rows.map(mapMessageRowToItem),
          };
        } catch {
          const rows = repository.searchLike(
            options.query,
            filters,
            options.limit,
          );
          return {
            mode: "like",
            warning:
              "FTS query failed; fallback to LIKE search. Results may be slower.",
            items: rows.map(mapMessageRowToItem),
          };
        }
      }

      return {
        mode: "like",
        warning:
          "FTS5 unavailable; fallback to LIKE search. Results may be slower.",
        items: repository
          .searchLike(options.query, filters, options.limit)
          .map(mapMessageRowToItem),
      };
    } finally {
      db.close(false);
    }
  }

  async show(options: ShowMessageOptions): Promise<MessageItem | null> {
    const db = openDatabase(options.storeDir);
    try {
      const repository = new MessagesRepository(db);
      const row = repository.findByChatAndId(options.chat, options.id);
      return row ? mapMessageRowToItem(row) : null;
    } finally {
      db.close(false);
    }
  }

  async context(
    options: MessageContextOptions,
  ): Promise<MessageContextResult | null> {
    const db = openDatabase(options.storeDir);
    try {
      const repository = new MessagesRepository(db);
      const targetRow = repository.findByChatAndId(options.chat, options.id);
      if (!targetRow) {
        return null;
      }

      const contextRows = repository.findContextByRow(
        targetRow.chat_jid,
        targetRow.ts,
        targetRow.rowid,
        options.before,
        options.after,
      );

      return {
        target: mapMessageRowToItem(targetRow),
        beforeItems: contextRows.beforeItems
          .slice()
          .reverse()
          .map(mapMessageRowToItem),
        afterItems: contextRows.afterItems.map(mapMessageRowToItem),
      };
    } finally {
      db.close(false);
    }
  }

  async export(options: MessageExportOptions): Promise<MessageExportResult> {
    const filterOptions: ListMessagesOptions = {
      storeDir: options.storeDir,
      chat: options.chat,
      from: options.from,
      limit: options.limit,
      before: options.before,
      after: options.after,
      type: options.type,
    };

    const items =
      typeof options.query === "string" && options.query.length > 0
        ? (
            await this.search({
              ...filterOptions,
              query: options.query,
            })
          ).items
        : await this.list(filterOptions);

    await mkdir(dirname(options.output), { recursive: true });

    if (options.format === "json") {
      await writeFile(
        options.output,
        `${JSON.stringify(items, null, 2)}\n`,
        "utf8",
      );
    } else {
      const rows = [
        [
          "chat_jid",
          "msg_id",
          "sender_jid",
          "ts",
          "from_me",
          "text",
          "media_type",
          "snippet",
        ],
        ...items.map((item) => [
          item.chatJid,
          item.msgId,
          item.senderJid ?? "",
          String(item.ts),
          item.fromMe ? "1" : "0",
          item.text ?? "",
          item.mediaType ?? "",
          item.snippet ?? "",
        ]),
      ];

      const csv = `${rows.map((row) => row.map(csvEscape).join(",")).join("\n")}\n`;
      await writeFile(options.output, csv, "utf8");
    }

    return {
      format: options.format,
      output: options.output,
      count: items.length,
    };
  }
}

function toFilters(options: ListMessagesOptions): MessageQueryFilters {
  return {
    chat: options.chat,
    from: options.from,
    before: options.before,
    after: options.after,
    type: options.type,
  };
}

function mapMessageRowToItem(row: MessageRow): MessageItem {
  return {
    chatJid: row.chat_jid,
    msgId: row.msg_id,
    senderJid: row.sender_jid,
    ts: row.ts,
    fromMe: row.from_me === 1,
    text: row.text,
    mediaType: row.media_type,
    snippet: row.snippet,
  };
}

function csvEscape(input: string): string {
  if (input.includes(",") || input.includes('"') || input.includes("\n")) {
    return `"${input.replaceAll('"', '""')}"`;
  }

  return input;
}
