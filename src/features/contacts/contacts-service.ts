import { openDatabase } from "../../infra/db/database";
import { AddressBookRepository } from "../../infra/db/address-book-repository";

export type ContactItem = {
  jid: string;
  pushName: string | null;
  fullName: string | null;
  businessName: string | null;
  phone: string | null;
  alias: string | null;
  notes: string | null;
  tags: string[];
};

export interface ContactsService {
  search: (
    storeDir: string,
    query: string,
    limit: number,
  ) => Promise<ContactItem[]>;
  show: (storeDir: string, jid: string) => Promise<ContactItem | null>;
  setAlias: (storeDir: string, jid: string, alias: string) => Promise<void>;
  removeAlias: (storeDir: string, jid: string) => Promise<void>;
  addTag: (storeDir: string, jid: string, tag: string) => Promise<string[]>;
  removeTag: (storeDir: string, jid: string, tag: string) => Promise<string[]>;
}

export class DefaultContactsService implements ContactsService {
  async search(
    storeDir: string,
    query: string,
    limit: number,
  ): Promise<ContactItem[]> {
    const db = openDatabase(storeDir);
    try {
      const repo = new AddressBookRepository(db);
      return repo.listContacts(query, limit).map(mapContact);
    } finally {
      db.close(false);
    }
  }

  async show(storeDir: string, jid: string): Promise<ContactItem | null> {
    const db = openDatabase(storeDir);
    try {
      const repo = new AddressBookRepository(db);
      const row = repo.getContactByJid(jid);
      return row ? mapContact(row) : null;
    } finally {
      db.close(false);
    }
  }

  async setAlias(storeDir: string, jid: string, alias: string): Promise<void> {
    const db = openDatabase(storeDir);
    try {
      const repo = new AddressBookRepository(db);
      repo.upsertAlias(jid, alias);
    } finally {
      db.close(false);
    }
  }

  async removeAlias(storeDir: string, jid: string): Promise<void> {
    const db = openDatabase(storeDir);
    try {
      const repo = new AddressBookRepository(db);
      repo.clearAlias(jid);
    } finally {
      db.close(false);
    }
  }

  async addTag(storeDir: string, jid: string, tag: string): Promise<string[]> {
    const db = openDatabase(storeDir);
    try {
      const repo = new AddressBookRepository(db);
      return repo.addTag(jid, tag);
    } finally {
      db.close(false);
    }
  }

  async removeTag(
    storeDir: string,
    jid: string,
    tag: string,
  ): Promise<string[]> {
    const db = openDatabase(storeDir);
    try {
      const repo = new AddressBookRepository(db);
      return repo.removeTag(jid, tag);
    } finally {
      db.close(false);
    }
  }
}

function mapContact(row: {
  jid: string;
  push_name: string | null;
  full_name: string | null;
  business_name: string | null;
  phone: string | null;
  alias: string | null;
  notes: string | null;
  tags: string[];
}): ContactItem {
  return {
    jid: row.jid,
    pushName: row.push_name,
    fullName: row.full_name,
    businessName: row.business_name,
    phone: row.phone,
    alias: row.alias,
    notes: row.notes,
    tags: row.tags,
  };
}
