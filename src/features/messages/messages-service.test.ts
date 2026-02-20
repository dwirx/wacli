import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openDatabase } from "../../infra/db/database";
import { DefaultMessagesService } from "./messages-service";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe("messages service", () => {
  test("lists messages newest first", async () => {
    const storeDir = await mkdtemp(join(tmpdir(), "wacli-msg-test-"));
    tempDirs.push(storeDir);
    const db = openDatabase(storeDir);

    db.exec(`
      INSERT INTO messages (chat_jid, msg_id, sender_jid, ts, from_me, text)
      VALUES
      ('1@s.whatsapp.net','a','1@s.whatsapp.net',100,0,'lama'),
      ('1@s.whatsapp.net','b','1@s.whatsapp.net',200,0,'baru');
    `);

    db.close(false);

    const service = new DefaultMessagesService();
    const items = await service.list({ storeDir, limit: 10 });

    expect(items.length).toBe(2);
    expect(items[0]?.msgId).toBe("b");
    expect(items[1]?.msgId).toBe("a");
  });

  test("searches messages with fts when available", async () => {
    const storeDir = await mkdtemp(join(tmpdir(), "wacli-msg-test-"));
    tempDirs.push(storeDir);
    const db = openDatabase(storeDir);

    db.exec(`
      INSERT INTO messages (chat_jid, msg_id, sender_jid, ts, from_me, text)
      VALUES
      ('1@s.whatsapp.net','a','1@s.whatsapp.net',100,0,'hello world'),
      ('1@s.whatsapp.net','b','1@s.whatsapp.net',200,0,'random text');
    `);

    db.close(false);

    const service = new DefaultMessagesService();
    const result = await service.search({
      storeDir,
      query: "hello",
      limit: 10,
    });

    expect(result.items.length).toBe(1);
    expect(result.items[0]?.msgId).toBe("a");
    expect(result.mode === "fts" || result.mode === "like").toBe(true);
  });
});
