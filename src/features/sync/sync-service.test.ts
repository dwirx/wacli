import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DefaultSyncService, type SyncRuntime } from "./sync-service";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

function createRuntime(events: {
  qr?: string;
  connection?: "open" | "close";
}): SyncRuntime {
  return {
    connect: async () => ({
      onConnectionUpdate(handler) {
        void handler(events);
      },
      onMessagesHistorySet() {
        return;
      },
      onMessagesUpsert() {
        return;
      },
      waitForIdle: async () => undefined,
      close: async () => undefined,
    }),
  };
}

describe("sync service", () => {
  test("rejects when runtime emits QR in non-interactive mode", async () => {
    const storeDir = await mkdtemp(join(tmpdir(), "wacli-sync-test-"));
    tempDirs.push(storeDir);

    const service = new DefaultSyncService(createRuntime({ qr: "abc" }));

    await expect(
      service.run({
        storeDir,
        once: true,
        follow: false,
        downloadMedia: false,
      }),
    ).rejects.toThrow("must not request QR");
  });

  test("completes when connection opens", async () => {
    const storeDir = await mkdtemp(join(tmpdir(), "wacli-sync-test-"));
    tempDirs.push(storeDir);

    const service = new DefaultSyncService(
      createRuntime({ connection: "open" }),
    );

    await expect(
      service.run({
        storeDir,
        once: true,
        follow: false,
        downloadMedia: false,
      }),
    ).resolves.toBeUndefined();
  });
});
