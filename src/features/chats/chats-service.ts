import { openDatabase } from "../../infra/db/database";
import { AddressBookRepository } from "../../infra/db/address-book-repository";

export type ChatItem = {
  jid: string;
  name: string | null;
  kind: string;
  lastMessageTs: number | null;
};

export interface ChatsService {
  list: (
    storeDir: string,
    query: string | undefined,
    limit: number,
  ) => Promise<ChatItem[]>;
  show: (storeDir: string, jid: string) => Promise<ChatItem | null>;
}

export class DefaultChatsService implements ChatsService {
  async list(
    storeDir: string,
    query: string | undefined,
    limit: number,
  ): Promise<ChatItem[]> {
    const db = openDatabase(storeDir);
    try {
      const repo = new AddressBookRepository(db);
      return repo.listChats(query, limit).map((row) => ({
        jid: row.jid,
        name: row.name,
        kind: row.kind,
        lastMessageTs: row.last_message_ts,
      }));
    } finally {
      db.close(false);
    }
  }

  async show(storeDir: string, jid: string): Promise<ChatItem | null> {
    const db = openDatabase(storeDir);
    try {
      const repo = new AddressBookRepository(db);
      const row = repo.getChatByJid(jid);
      if (!row) {
        return null;
      }
      return {
        jid: row.jid,
        name: row.name,
        kind: row.kind,
        lastMessageTs: row.last_message_ts,
      };
    } finally {
      db.close(false);
    }
  }
}
