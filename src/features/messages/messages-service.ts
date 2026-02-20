import { openDatabase } from "../../infra/db/database";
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

export interface MessagesService {
  list: (options: ListMessagesOptions) => Promise<MessageItem[]>;
  search: (options: SearchMessagesOptions) => Promise<SearchMessagesResult>;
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
