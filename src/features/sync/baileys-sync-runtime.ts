const BAILEYS_MODULE = "@whiskeysockets/baileys";

import type { SyncConnection, SyncRuntime } from "./sync-service";
import { authInfoDir } from "../auth/session";

export class BaileysSyncRuntime implements SyncRuntime {
  async connect(storeDir: string): Promise<SyncConnection> {
    const baileys = await loadBaileysModule();
    const { state, saveCreds } = await baileys.useMultiFileAuthState(
      authInfoDir(storeDir),
    );

    const socket = baileys.default({
      auth: state,
      printQRInTerminal: false,
      syncFullHistory: true,
    });

    socket.ev.on("creds.update", saveCreds);

    return {
      onConnectionUpdate(handler) {
        socket.ev.on("connection.update", (...args) => {
          const update = (args[0] ?? {}) as {
            connection?: "open" | "close";
            qr?: string;
          };
          void handler(update);
        });
      },
      onMessagesHistorySet(handler) {
        socket.ev.on("messaging-history.set", (...args) => {
          void handler(args[0]);
        });
      },
      onMessagesUpsert(handler) {
        socket.ev.on("messages.upsert", (...args) => {
          void handler(args[0]);
        });
      },
      async waitForIdle(idleMs) {
        await Bun.sleep(idleMs);
      },
      async close() {
        socket.end(new Error("wacli sync finished"));
      },
    };
  }
}

async function loadBaileysModule(): Promise<{
  default: (options: Record<string, unknown>) => {
    ev: {
      on: (
        event: string,
        handler: (...args: unknown[]) => void | Promise<void>,
      ) => void;
    };
    end: (error?: Error) => void;
  };
  useMultiFileAuthState: (dir: string) => Promise<{
    state: Record<string, unknown>;
    saveCreds: () => Promise<void>;
  }>;
}> {
  try {
    const moduleSpecifier: string = BAILEYS_MODULE;
    return (await import(moduleSpecifier)) as {
      default: (options: Record<string, unknown>) => {
        ev: {
          on: (
            event: string,
            handler: (...args: unknown[]) => void | Promise<void>,
          ) => void;
        };
        end: (error?: Error) => void;
      };
      useMultiFileAuthState: (dir: string) => Promise<{
        state: Record<string, unknown>;
        saveCreds: () => Promise<void>;
      }>;
    };
  } catch {
    throw new Error(
      "Baileys dependency is missing. Install with `bun add @whiskeysockets/baileys qrcode-terminal`.",
    );
  }
}
