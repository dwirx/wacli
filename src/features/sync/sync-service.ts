import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { openDatabase } from "../../infra/db/database";
import { BaileysSyncRuntime } from "./baileys-sync-runtime";

export type SyncOptions = {
  storeDir: string;
  once: boolean;
  follow: boolean;
  downloadMedia: boolean;
};

export type ConnectionUpdate = {
  connection?: "open" | "close";
  qr?: string;
};

export interface SyncConnection {
  onConnectionUpdate: (
    handler: (update: ConnectionUpdate) => void | Promise<void>,
  ) => void;
  onMessagesHistorySet: (
    handler: (payload: unknown) => void | Promise<void>,
  ) => void;
  onMessagesUpsert: (
    handler: (payload: unknown) => void | Promise<void>,
  ) => void;
  waitForIdle: (idleMs: number) => Promise<void>;
  close: () => Promise<void>;
}

export interface SyncRuntime {
  connect: (storeDir: string) => Promise<SyncConnection>;
}

export interface SyncService {
  run: (options: SyncOptions) => Promise<void>;
}

export class DefaultSyncService implements SyncService {
  constructor(
    private readonly runtime: SyncRuntime = new BaileysSyncRuntime(),
  ) {}

  async run(options: SyncOptions): Promise<void> {
    const db = openDatabase(options.storeDir);

    try {
      if (shouldUseNodeBridge(this.runtime)) {
        await runNodeSyncBridge(options);
        return;
      }

      await runInProcessSync(options, this.runtime);
    } finally {
      db.close(false);
    }
  }
}

function shouldUseNodeBridge(runtime: SyncRuntime): boolean {
  return typeof Bun !== "undefined" && runtime instanceof BaileysSyncRuntime;
}

async function runNodeSyncBridge(options: SyncOptions): Promise<void> {
  const scriptPath = fileURLToPath(new URL("./node-sync.mjs", import.meta.url));
  const mode = options.follow ? "follow" : "once";

  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      "node",
      ["--no-warnings", scriptPath, options.storeDir, mode],
      {
        stdio: "inherit",
        env: process.env,
      },
    );

    child.on("error", (error) => {
      reject(
        new Error(
          `Gagal menjalankan Node sync bridge: ${error.message}. Pastikan Node.js terpasang.`,
        ),
      );
    });

    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`Sync bridge berhenti dengan exit code ${code ?? -1}.`));
    });
  });
}

async function runInProcessSync(
  options: SyncOptions,
  runtime: SyncRuntime,
): Promise<void> {
  let connection: SyncConnection | null = null;

  try {
    connection = await runtime.connect(options.storeDir);
    const activeConnection = connection;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const settle = (error?: Error) => {
        if (settled) {
          return;
        }
        settled = true;
        if (error) {
          reject(error);
          return;
        }
        resolve();
      };

      activeConnection.onConnectionUpdate(async (update) => {
        if (update.qr) {
          settle(
            new Error(
              "Sync must not request QR. Run `wacli auth` to authenticate first.",
            ),
          );
          return;
        }

        if (update.connection === "open" && options.once && !options.follow) {
          settle();
          return;
        }

        if (update.connection === "close") {
          settle(new Error("Sync connection closed."));
        }
      });

      activeConnection.onMessagesHistorySet(async () => {
        return;
      });

      activeConnection.onMessagesUpsert(async () => {
        return;
      });
    });

    if (options.once && !options.follow) {
      await connection.waitForIdle(1500);
    }
  } finally {
    await connection?.close();
  }
}
