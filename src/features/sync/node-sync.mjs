import path from "node:path";
import process from "node:process";
import { DatabaseSync } from "node:sqlite";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";

const storeDir = process.argv[2];
const mode = process.argv[3] ?? "once";

if (!storeDir) {
  process.stderr.write("Missing store dir for node sync bridge.\n");
  process.exit(2);
}

const authDir = path.join(storeDir, "auth_info");
const dbPath = path.join(storeDir, "wacli.db");
const silentLogger = createSilentLogger();

try {
  if (mode === "follow") {
    await runFollow(authDir);
  } else {
    await runOnce(authDir);
  }
  process.exit(0);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

async function runOnce(authPath) {
  const { socket, db, insertMessage } = await createSocket(authPath);
  let settled = false;
  let opened = false;
  let idleTimer = null;

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      if (idleTimer) {
        clearTimeout(idleTimer);
      }
      reject(new Error("Sync --once timed out after 90s."));
    }, 90_000);

    const finishSuccess = async () => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      if (idleTimer) {
        clearTimeout(idleTimer);
      }
      await socket.end(undefined);
      db.close();
      resolve(undefined);
    };

    const refreshIdleTimer = () => {
      if (!opened || settled) {
        return;
      }

      if (idleTimer) {
        clearTimeout(idleTimer);
      }

      idleTimer = setTimeout(async () => {
        await finishSuccess();
      }, 8_000);
    };

    socket.ev.on("connection.update", async (update) => {
      if (settled) {
        return;
      }

      const { connection, qr, lastDisconnect } = update;

      if (qr) {
        settled = true;
        clearTimeout(timeout);
        if (idleTimer) {
          clearTimeout(idleTimer);
        }
        await socket.end(undefined);
        db.close();
        reject(
          new Error(
            "Sync must not request QR. Run `wacli auth` to authenticate first.",
          ),
        );
        return;
      }

      if (connection === "open") {
        opened = true;
        refreshIdleTimer();
        return;
      }

      if (connection === "close") {
        settled = true;
        clearTimeout(timeout);
        const code = lastDisconnect?.error?.output?.statusCode;
        await socket.end(undefined);
        db.close();
        reject(
          new Error(
            typeof code === "number"
              ? `Sync connection closed (code ${code}).`
              : "Sync connection closed.",
          ),
        );
      }
    });

    socket.ev.on("messages.upsert", (payload) => {
      storePayloadMessages(insertMessage, payload?.messages);
      refreshIdleTimer();
    });

    socket.ev.on("messaging-history.set", (payload) => {
      storePayloadMessages(insertMessage, payload?.messages);
      refreshIdleTimer();
    });
  });
}

async function runFollow(authPath) {
  let attempt = 0;

  for (;;) {
    const { socket, db, insertMessage } = await createSocket(authPath);

    const result = await new Promise((resolve) => {
      socket.ev.on("connection.update", async (update) => {
        const { connection, qr, lastDisconnect } = update;

        if (qr) {
          await socket.end(undefined);
          db.close();
          resolve({
            shouldRetry: false,
            error:
              "Sync must not request QR. Run `wacli auth` to authenticate first.",
          });
          return;
        }

        if (connection === "open") {
          attempt = 0;
          return;
        }

        if (connection === "close") {
          const code = lastDisconnect?.error?.output?.statusCode;
          await socket.end(undefined);
          db.close();

          if (
            code === DisconnectReason.loggedOut ||
            (typeof code === "number" && code === 401)
          ) {
            resolve({
              shouldRetry: false,
              error:
                "Sync session logged out by WhatsApp. Run `wacli auth` again.",
            });
            return;
          }

          resolve({ shouldRetry: true, error: null });
        }
      });

      socket.ev.on("messages.upsert", (payload) => {
        storePayloadMessages(insertMessage, payload?.messages);
      });

      socket.ev.on("messaging-history.set", (payload) => {
        storePayloadMessages(insertMessage, payload?.messages);
      });
    });

    if (!result.shouldRetry) {
      if (result.error) {
        throw new Error(result.error);
      }
      return;
    }

    attempt += 1;
    const backoffMs = Math.min(30_000, 1_000 * 2 ** Math.min(attempt, 5));
    await wait(backoffMs);
  }
}

async function createSocket(authPath) {
  const { state, saveCreds } = await useMultiFileAuthState(authPath);
  if (!hasUsableSession(state.creds)) {
    throw new Error(
      "Session belum valid/registered. Jalankan `wacli auth` sampai selesai lalu coba sync lagi.",
    );
  }

  const socket = makeWASocket({
    auth: state,
    printQRInTerminal: false,
    browser: Browsers.macOS("Google Chrome"),
    markOnlineOnConnect: false,
    syncFullHistory: true,
    fireInitQueries: false,
    emitOwnEvents: false,
    defaultQueryTimeoutMs: 60_000,
    connectTimeoutMs: 60_000,
    keepAliveIntervalMs: 20_000,
    logger: silentLogger,
  });

  socket.ev.on("creds.update", saveCreds);
  const db = new DatabaseSync(dbPath);
  const insertMessage = db.prepare(`
    INSERT INTO messages (
      chat_jid,
      msg_id,
      sender_jid,
      ts,
      from_me,
      text,
      media_type,
      media_caption,
      filename,
      mime_type,
      direct_path
    ) VALUES (
      $chat_jid,
      $msg_id,
      $sender_jid,
      $ts,
      $from_me,
      $text,
      $media_type,
      $media_caption,
      $filename,
      $mime_type,
      $direct_path
    )
    ON CONFLICT(chat_jid, msg_id) DO UPDATE SET
      sender_jid=excluded.sender_jid,
      ts=excluded.ts,
      from_me=excluded.from_me,
      text=COALESCE(excluded.text, messages.text),
      media_type=COALESCE(excluded.media_type, messages.media_type),
      media_caption=COALESCE(excluded.media_caption, messages.media_caption),
      filename=COALESCE(excluded.filename, messages.filename),
      mime_type=COALESCE(excluded.mime_type, messages.mime_type),
      direct_path=COALESCE(excluded.direct_path, messages.direct_path)
  `);

  return { socket, db, insertMessage };
}

async function wait(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function hasUsableSession(creds) {
  if (creds?.registered === true) {
    return true;
  }

  const hasIdentity = typeof creds?.me?.id === "string";
  const hasAccount =
    typeof creds?.account?.details === "string" &&
    typeof creds?.account?.accountSignatureKey === "string";
  const hasSecret = typeof creds?.advSecretKey === "string";

  return hasIdentity && hasAccount && hasSecret;
}

function storePayloadMessages(insertMessage, messages) {
  if (!Array.isArray(messages)) {
    return;
  }

  for (const message of messages) {
    const row = normalizeMessageRow(message);
    if (!row) {
      continue;
    }

    try {
      insertMessage.run(row);
    } catch {
      // Best effort persistence; ignore malformed rows.
    }
  }
}

function normalizeMessageRow(message) {
  if (!message || typeof message !== "object") {
    return null;
  }

  const key = message.key;
  if (!key || typeof key !== "object") {
    return null;
  }

  const chatJid = typeof key.remoteJid === "string" ? key.remoteJid : null;
  const msgId = typeof key.id === "string" ? key.id : null;
  if (!chatJid || !msgId) {
    return null;
  }

  const fromMe = key.fromMe === true ? 1 : 0;
  const senderJid =
    typeof key.participant === "string" ? key.participant : chatJid;

  const ts = normalizeTimestamp(message.messageTimestamp);
  const body = message.message ?? {};

  const conversation =
    typeof body.conversation === "string" ? body.conversation : null;
  const extended =
    typeof body.extendedTextMessage?.text === "string"
      ? body.extendedTextMessage.text
      : null;
  const imageCaption =
    typeof body.imageMessage?.caption === "string"
      ? body.imageMessage.caption
      : null;
  const videoCaption =
    typeof body.videoMessage?.caption === "string"
      ? body.videoMessage.caption
      : null;
  const documentCaption =
    typeof body.documentMessage?.caption === "string"
      ? body.documentMessage.caption
      : null;
  const documentName =
    typeof body.documentMessage?.fileName === "string"
      ? body.documentMessage.fileName
      : null;

  const text =
    conversation ??
    extended ??
    imageCaption ??
    videoCaption ??
    documentCaption ??
    null;

  const mediaType = inferMediaType(body);
  const mediaCaption =
    imageCaption ?? videoCaption ?? documentCaption ?? conversation ?? extended;
  const mimeType =
    typeof body.imageMessage?.mimetype === "string"
      ? body.imageMessage.mimetype
      : typeof body.videoMessage?.mimetype === "string"
        ? body.videoMessage.mimetype
        : typeof body.audioMessage?.mimetype === "string"
          ? body.audioMessage.mimetype
          : typeof body.documentMessage?.mimetype === "string"
            ? body.documentMessage.mimetype
            : null;
  const directPath =
    typeof body.imageMessage?.directPath === "string"
      ? body.imageMessage.directPath
      : typeof body.videoMessage?.directPath === "string"
        ? body.videoMessage.directPath
        : typeof body.audioMessage?.directPath === "string"
          ? body.audioMessage.directPath
          : typeof body.documentMessage?.directPath === "string"
            ? body.documentMessage.directPath
            : null;

  return {
    $chat_jid: chatJid,
    $msg_id: msgId,
    $sender_jid: senderJid,
    $ts: ts,
    $from_me: fromMe,
    $text: text,
    $media_type: mediaType,
    $media_caption: mediaCaption,
    $filename: documentName,
    $mime_type: mimeType,
    $direct_path: directPath,
  };
}

function inferMediaType(body) {
  if (body.imageMessage) {
    return "image";
  }
  if (body.videoMessage) {
    return "video";
  }
  if (body.audioMessage) {
    return "audio";
  }
  if (body.documentMessage) {
    return "document";
  }
  return null;
}

function normalizeTimestamp(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value > 10_000_000_000 ? Math.floor(value / 1000) : value;
  }

  if (typeof value === "bigint") {
    const asNumber = Number(value);
    return asNumber > 10_000_000_000 ? Math.floor(asNumber / 1000) : asNumber;
  }

  if (typeof value === "string" && value.length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed > 10_000_000_000 ? Math.floor(parsed / 1000) : parsed;
    }
  }

  return Math.floor(Date.now() / 1000);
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
