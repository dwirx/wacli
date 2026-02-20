import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { acquireStoreLock, StoreLockedError } from "./store-lock";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe("store lock", () => {
  test("fails fast when lock is already held", async () => {
    const storeDir = await mkdtemp(join(tmpdir(), "wacli-lock-test-"));
    tempDirs.push(storeDir);

    const first = await acquireStoreLock(storeDir);

    await expect(acquireStoreLock(storeDir)).rejects.toBeInstanceOf(
      StoreLockedError,
    );

    await first.release();
  });

  test("replaces stale lock when holder pid no longer exists", async () => {
    const storeDir = await mkdtemp(join(tmpdir(), "wacli-lock-test-"));
    tempDirs.push(storeDir);

    await writeFile(
      join(storeDir, "LOCK"),
      JSON.stringify(
        {
          pid: 9_999_999,
          startedAt: "2026-02-20T00:00:00.000Z",
          command: "stale-process",
        },
        null,
        2,
      ),
      "utf8",
    );

    const lock = await acquireStoreLock(storeDir);
    expect(lock.holder.pid).toBe(process.pid);
    await lock.release();
  });
});
