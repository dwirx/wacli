import { openDatabase } from "../../infra/db/database";
import { AddressBookRepository } from "../../infra/db/address-book-repository";

export type GroupItem = {
  jid: string;
  name: string | null;
  ownerJid: string | null;
  createdTs: number | null;
};

export interface GroupsService {
  list: (
    storeDir: string,
    query: string | undefined,
    limit: number,
  ) => Promise<GroupItem[]>;
  info: (storeDir: string, jid: string) => Promise<GroupItem | null>;
}

export class DefaultGroupsService implements GroupsService {
  async list(
    storeDir: string,
    query: string | undefined,
    limit: number,
  ): Promise<GroupItem[]> {
    const db = openDatabase(storeDir);
    try {
      const repo = new AddressBookRepository(db);
      return repo.listGroups(query, limit).map(mapGroup);
    } finally {
      db.close(false);
    }
  }

  async info(storeDir: string, jid: string): Promise<GroupItem | null> {
    const db = openDatabase(storeDir);
    try {
      const repo = new AddressBookRepository(db);
      const row = repo.getGroupByJid(jid);
      return row ? mapGroup(row) : null;
    } finally {
      db.close(false);
    }
  }
}

function mapGroup(row: {
  jid: string;
  name: string | null;
  owner_jid: string | null;
  created_ts: number | null;
}): GroupItem {
  return {
    jid: row.jid,
    name: row.name,
    ownerJid: row.owner_jid,
    createdTs: row.created_ts,
  };
}
