import { afterEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { initializeSchema } from "./schema";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe("database schema", () => {
  test("creates messages and messages_fts tables", async () => {
    const dir = await mkdtemp(join(tmpdir(), "wacli-db-test-"));
    tempDirs.push(dir);
    const dbPath = join(dir, "wacli.db");
    const db = new Database(dbPath);

    initializeSchema(db);

    const rows = db
      .query<{ name: string }, []>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('messages','messages_fts') ORDER BY name",
      )
      .all();

    expect(rows.map((row) => row.name)).toEqual(["messages", "messages_fts"]);

    db.close(false);
  });
});
