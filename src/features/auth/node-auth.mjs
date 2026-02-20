import path from "node:path";
import process from "node:process";
import { rm } from "node:fs/promises";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import qrcodeTerminal from "qrcode-terminal";

const storeDir = process.argv[2];

if (!storeDir) {
  process.stderr.write("Missing store dir for node auth bridge.\n");
  process.exit(2);
}

const authDir = path.join(storeDir, "auth_info");
const silentLogger = createSilentLogger();

try {
  await connectWithRestart(authDir);
  process.exit(0);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

async function connectWithRestart(authPath) {
  let resetAttempted = false;

  for (;;) {
    const result = await singleConnect(authPath);
    if (result === "restart") {
      continue;
    }

    if (result === "reset_auth") {
      if (resetAttempted) {
        throw new Error(
          "Auth terus ditolak (401) walau auth state sudah direset sekali.",
        );
      }

      resetAttempted = true;
      process.stderr.write(
        "Auth state lokal invalid (401). Reset auth_info lalu mulai pairing ulang...\n",
      );
      await rm(authPath, { recursive: true, force: true });
      continue;
    }

    return;
  }
}

async function singleConnect(authPath) {
  const { state, saveCreds } = await useMultiFileAuthState(authPath);

  const socket = makeWASocket({
    auth: state,
    printQRInTerminal: false,
    browser: Browsers.macOS("Google Chrome"),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    fireInitQueries: false,
    emitOwnEvents: false,
    defaultQueryTimeoutMs: 60_000,
    connectTimeoutMs: 60_000,
    keepAliveIntervalMs: 20_000,
    logger: silentLogger,
  });

  socket.ev.on("creds.update", saveCreds);

  let lastQr = null;
  let shownHint = false;
  let settled = false;

  return await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      reject(new Error("Authentication timed out after 180s."));
    }, 180_000);

    socket.ev.on("connection.update", async (update) => {
      if (settled) {
        return;
      }

      const { connection, qr, lastDisconnect } = update;

      if (qr && qr !== lastQr) {
        lastQr = qr;
        if (!shownHint) {
          shownHint = true;
          process.stderr.write(
            "Scan QR ini dari WhatsApp > Linked Devices > Link a device",
          );
          process.stderr.write("\n");
        }
        qrcodeTerminal.generate(qr, { small: true });
      }

      if (connection === "open") {
        settled = true;
        clearTimeout(timeout);
        // Pastikan state auth terbaru tersimpan sebelum proses keluar.
        await saveCreds();
        await wait(350);
        await socket.end(undefined);
        resolve("open");
        return;
      }

      if (connection === "close") {
        if (settled) {
          return;
        }

        clearTimeout(timeout);
        settled = true;

        const code = lastDisconnect?.error?.output?.statusCode;
        const conflictType = detectConflict(lastDisconnect);

        if (code === DisconnectReason.restartRequired || code === 515) {
          await socket.end(undefined);
          resolve("restart");
          return;
        }

        if (code === 401 && conflictType === "device_removed") {
          await socket.end(undefined);
          reject(
            new Error(
              "Auth ditolak WhatsApp (401 device_removed). Hapus perangkat bentrok di Linked Devices, lalu coba auth ulang.",
            ),
          );
          return;
        }

        if (code === 401) {
          await socket.end(undefined);
          resolve("reset_auth");
          return;
        }

        await socket.end(undefined);
        reject(
          new Error(
            `Auth connection closed${typeof code === "number" ? ` (code ${code})` : ""}.`,
          ),
        );
      }
    });
  });
}

function detectConflict(lastDisconnect) {
  try {
    const raw = JSON.stringify(lastDisconnect ?? {});
    if (raw.includes("device_removed")) {
      return "device_removed";
    }
  } catch {
    return null;
  }

  return null;
}

async function wait(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function createSilentLogger() {
  const base = {
    level: "silent",
    trace() {},
    debug() {},
    info() {},
    warn() {},
    error() {},
    fatal() {},
    child() {
      return base;
    },
  };

  return base;
}
