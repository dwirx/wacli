import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openDatabase } from "../../infra/db/database";
import { DefaultContactsService } from "./contacts-service";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe("contacts service", () => {
  test("can set alias for jid that is not yet in contacts table", async () => {
    const storeDir = await mkdtemp(join(tmpdir(), "wacli-contacts-test-"));
    tempDirs.push(storeDir);
    const service = new DefaultContactsService();

    await service.setAlias(storeDir, "1@s.whatsapp.net", "Budi");
    const item = await service.show(storeDir, "1@s.whatsapp.net");

    expect(item?.alias).toBe("Budi");
  });

  test("adds and removes tags", async () => {
    const storeDir = await mkdtemp(join(tmpdir(), "wacli-contacts-test-"));
    tempDirs.push(storeDir);
    const service = new DefaultContactsService();

    const added = await service.addTag(storeDir, "2@s.whatsapp.net", "vip");
    expect(added).toContain("vip");

    const removed = await service.removeTag(
      storeDir,
      "2@s.whatsapp.net",
      "vip",
    );
    expect(removed).toEqual([]);
  });

  test("resolves phone from lid mapping", async () => {
    const storeDir = await mkdtemp(join(tmpdir(), "wacli-contacts-test-"));
    tempDirs.push(storeDir);
    const db = openDatabase(storeDir);
    db.exec(`
      INSERT INTO contacts (jid, push_name, full_name, business_name, phone)
      VALUES
      ('abc:1@lid', 'Lid User', NULL, NULL, NULL),
      ('62812345@s.whatsapp.net', 'PN User', NULL, NULL, '62812345');
      INSERT INTO lid_mappings (lid_jid, pn_jid, updated_ts)
      VALUES ('abc:1@lid', '62812345@s.whatsapp.net', 1700000000);
    `);
    db.close(false);

    const service = new DefaultContactsService();
    const item = await service.show(storeDir, "abc:1@lid");
    expect(item?.phone).toBe("62812345");
  });
});
