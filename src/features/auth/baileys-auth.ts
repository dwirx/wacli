import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { authInfoDir } from "./session";

const BAILEYS_MODULE = "@whiskeysockets/baileys";
const QRCODE_MODULE = "qrcode-terminal";

export async function runBaileysAuth(storeDir: string): Promise<void> {
  if (typeof Bun !== "undefined") {
    await runNodeAuthBridge(storeDir);
    return;
  }

  const authDir = authInfoDir(storeDir);
  const baileys = await loadBaileysModule();

  const { state, saveCreds } = await baileys.useMultiFileAuthState(authDir);
  const socket = baileys.default({
    auth: state,
    printQRInTerminal: false,
    syncFullHistory: true,
  });

  socket.ev.on("creds.update", saveCreds);

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let lastQr: string | null = null;
    let qrShown = false;
    const timeout = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      reject(new Error("Authentication timed out after 120s."));
    }, 120_000);

    socket.ev.on("connection.update", async (...args: unknown[]) => {
      const update = (args[0] ?? {}) as {
        qr?: string;
        connection?: string;
        lastDisconnect?: unknown;
      };
      if (update.qr && update.qr !== lastQr) {
        lastQr = update.qr;
        if (!qrShown) {
          qrShown = true;
          await Bun.write(
            Bun.stderr,
            "Scan QR ini dari WhatsApp > Linked Devices > Link a device\n",
          );
        }
        await renderQr(update.qr);
      }

      if (update.connection === "open" && !settled) {
        settled = true;
        clearTimeout(timeout);
        resolve();
      }

      if (update.connection === "close" && !settled) {
        const disconnect = inspectDisconnect(update.lastDisconnect);
        if (disconnect.code === 515) {
          settled = true;
          clearTimeout(timeout);
          await Bun.write(
            Bun.stderr,
            "Pairing selesai. Baileys meminta restart koneksi (code 515), lanjutkan sebagai sukses.\n",
          );
          resolve();
          return;
        }

        if (
          disconnect.code === 401 &&
          disconnect.conflictType === "device_removed"
        ) {
          settled = true;
          clearTimeout(timeout);
          reject(
            new Error(
              "Auth ditolak WhatsApp (401 device_removed). Hapus perangkat lama di Linked Devices lalu jalankan `wacli auth` lagi. Jika perlu, jalankan `wacli auth logout` dulu.",
            ),
          );
          return;
        }

        settled = true;
        clearTimeout(timeout);
        reject(
          new Error(
            `Connection closed before authentication completed${disconnect.code ? ` (code ${disconnect.code})` : ""}.`,
          ),
        );
      }
    });
  });
}

async function runNodeAuthBridge(storeDir: string): Promise<void> {
  const scriptPath = fileURLToPath(new URL("./node-auth.mjs", import.meta.url));

  await new Promise<void>((resolve, reject) => {
    const child = spawn("node", [scriptPath, storeDir], {
      stdio: "inherit",
      env: process.env,
    });

    child.on("error", (error) => {
      reject(
        new Error(
          `Gagal menjalankan Node auth bridge: ${error.message}. Pastikan Node.js terpasang.`,
        ),
      );
    });

    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`Auth bridge berhenti dengan exit code ${code ?? -1}.`));
    });
  });
}

async function renderQr(qr: string): Promise<void> {
  const renderer = await loadQrRenderer();
  if (!renderer) {
    await Bun.write(
      Bun.stderr,
      "qrcode-terminal tidak tersedia, tampilkan QR raw sebagai fallback.\n",
    );
    await Bun.write(Bun.stderr, `QR (raw): ${qr}\n`);
    return;
  }

  renderer.render(qr);
}

async function loadQrRenderer(): Promise<{
  render: (value: string) => void;
} | null> {
  try {
    const qrModuleSpecifier: string = QRCODE_MODULE;
    const qrModule = (await import(qrModuleSpecifier)) as {
      generate?: (value: string, options?: { small?: boolean }) => void;
      default?: {
        generate?: (value: string, options?: { small?: boolean }) => void;
      };
    };

    if (typeof qrModule.generate === "function") {
      return {
        render: (value: string) => {
          qrModule.generate?.call(qrModule, value, { small: true });
        },
      };
    }

    if (typeof qrModule.default?.generate === "function") {
      return {
        render: (value: string) => {
          qrModule.default?.generate?.call(qrModule.default, value, {
            small: true,
          });
        },
      };
    }
  } catch {
    return null;
  }

  return null;
}

function inspectDisconnect(lastDisconnect: unknown): {
  code: number | null;
  conflictType: string | null;
} {
  if (!lastDisconnect || typeof lastDisconnect !== "object") {
    return {
      code: null,
      conflictType: null,
    };
  }

  const candidateCode = (
    lastDisconnect as {
      error?: {
        output?: {
          statusCode?: unknown;
        };
      };
    }
  ).error?.output?.statusCode;

  const code = typeof candidateCode === "number" ? candidateCode : null;
  const raw = JSON.stringify(lastDisconnect);
  const conflictType = raw.includes("device_removed") ? "device_removed" : null;

  return { code, conflictType };
}

async function loadBaileysModule(): Promise<{
  default: (options: Record<string, unknown>) => {
    ev: {
      on: (
        event: string,
        handler: (...args: unknown[]) => void | Promise<void>,
      ) => void;
    };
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
