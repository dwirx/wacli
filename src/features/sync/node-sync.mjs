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
let stopRequested = false;
let activeSocket = null;
const stats = {
  messageRows: 0,
  chatRows: 0,
  contactRows: 0,
  groupRows: 0,
  lidMappings: 0,
};

process.on("SIGINT", () => {
  stopRequested = true;
  process.stderr.write("Received SIGINT, stopping sync follow...\n");
  try {
    activeSocket?.end(undefined);
  } catch {
    // best effort
  }
});

process.on("SIGTERM", () => {
  stopRequested = true;
  process.stderr.write("Received SIGTERM, stopping sync follow...\n");
  try {
    activeSocket?.end(undefined);
  } catch {
    // best effort
  }
});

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
  const {
    socket,
    db,
    writeMessageEnvelope,
    storeContactsPayload,
    storeChatsPayload,
    storeGroupsPayload,
    storeLidMappingsPayload,
  } = await createSocket(authPath);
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
      const totals = getTotals(db);
      process.stderr.write(renderSyncSummary(stats, totals));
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
      storePayloadMessages(writeMessageEnvelope, payload?.messages);
      refreshIdleTimer();
    });

    socket.ev.on("messaging-history.set", (payload) => {
      storeHistoryPayload(
        writeMessageEnvelope,
        storeContactsPayload,
        storeChatsPayload,
        storeGroupsPayload,
        payload,
      );
      refreshIdleTimer();
    });

    socket.ev.on("contacts.upsert", (payload) => {
      storeContactsPayload(payload);
      refreshIdleTimer();
    });

    socket.ev.on("chats.upsert", (payload) => {
      storeChatsPayload(payload);
      refreshIdleTimer();
    });

    socket.ev.on("chats.update", (payload) => {
      storeChatsPayload(payload);
      refreshIdleTimer();
    });

    socket.ev.on("groups.upsert", (payload) => {
      storeGroupsPayload(payload);
      refreshIdleTimer();
    });

    socket.ev.on("groups.update", (payload) => {
      storeGroupsPayload(payload);
      refreshIdleTimer();
    });

    socket.ev.on("lid-mapping.update", (payload) => {
      storeLidMappingsPayload(payload);
      refreshIdleTimer();
    });
  });
}

async function runFollow(authPath) {
  let attempt = 0;
  let connectedOnce = false;

  for (;;) {
    if (stopRequested) {
      return;
    }

    const {
      socket,
      db,
      writeMessageEnvelope,
      storeContactsPayload,
      storeChatsPayload,
      storeGroupsPayload,
      storeLidMappingsPayload,
    } = await createSocket(authPath);
    activeSocket = socket;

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
          if (!connectedOnce) {
            connectedOnce = true;
            process.stderr.write("Sync follow connected.\n");
          }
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

          if (stopRequested) {
            resolve({ shouldRetry: false, error: null });
            return;
          }

          resolve({ shouldRetry: true, error: null });
        }
      });

      socket.ev.on("messages.upsert", (payload) => {
        storePayloadMessages(writeMessageEnvelope, payload?.messages);
      });

      socket.ev.on("messaging-history.set", (payload) => {
        storeHistoryPayload(
          writeMessageEnvelope,
          storeContactsPayload,
          storeChatsPayload,
          storeGroupsPayload,
          payload,
        );
      });

      socket.ev.on("contacts.upsert", (payload) => {
        storeContactsPayload(payload);
      });

      socket.ev.on("chats.upsert", (payload) => {
        storeChatsPayload(payload);
      });

      socket.ev.on("chats.update", (payload) => {
        storeChatsPayload(payload);
      });

      socket.ev.on("groups.upsert", (payload) => {
        storeGroupsPayload(payload);
      });

      socket.ev.on("groups.update", (payload) => {
        storeGroupsPayload(payload);
      });

      socket.ev.on("lid-mapping.update", (payload) => {
        storeLidMappingsPayload(payload);
      });
    });

    if (!result.shouldRetry) {
      if (result.error) {
        throw new Error(result.error);
      }
      return;
    }

    attempt += 1;
    const baseBackoffMs = Math.min(30_000, 1_000 * 2 ** Math.min(attempt, 5));
    const jitterMs = Math.floor(Math.random() * 500);
    const backoffMs = baseBackoffMs + jitterMs;
    process.stderr.write(
      `Sync disconnected, retrying in ${Math.floor(backoffMs / 1000)}s (attempt ${attempt}).\n`,
    );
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
  activeSocket = socket;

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
  const upsertChat = db.prepare(`
    INSERT INTO chats (jid, name, kind, last_message_ts)
    VALUES ($jid, $name, $kind, $last_message_ts)
    ON CONFLICT(jid) DO UPDATE SET
      name = COALESCE(excluded.name, chats.name),
      last_message_ts = CASE
        WHEN chats.last_message_ts IS NULL OR excluded.last_message_ts > chats.last_message_ts
        THEN excluded.last_message_ts
        ELSE chats.last_message_ts
      END
  `);
  const upsertContact = db.prepare(`
    INSERT INTO contacts (jid, push_name, full_name, business_name, phone)
    VALUES ($jid, $push_name, $full_name, $business_name, $phone)
    ON CONFLICT(jid) DO UPDATE SET
      push_name = COALESCE(excluded.push_name, contacts.push_name),
      full_name = COALESCE(excluded.full_name, contacts.full_name),
      business_name = COALESCE(excluded.business_name, contacts.business_name),
      phone = COALESCE(excluded.phone, contacts.phone)
  `);
  const upsertGroup = db.prepare(`
    INSERT INTO groups (jid, name, owner_jid, created_ts)
    VALUES ($jid, $name, $owner_jid, $created_ts)
    ON CONFLICT(jid) DO UPDATE SET
      name = COALESCE(excluded.name, groups.name),
      owner_jid = COALESCE(excluded.owner_jid, groups.owner_jid),
      created_ts = COALESCE(excluded.created_ts, groups.created_ts)
  `);
  const upsertLidMapping = db.prepare(`
    INSERT INTO lid_mappings (lid_jid, pn_jid, updated_ts)
    VALUES ($lid_jid, $pn_jid, $updated_ts)
    ON CONFLICT(lid_jid) DO UPDATE SET
      pn_jid = excluded.pn_jid,
      updated_ts = excluded.updated_ts
  `);

  const writeMessageEnvelope = (message) => {
    const row = normalizeMessageRow(message);
    if (!row) {
      return;
    }

    try {
      insertMessage.run(row.message);
      stats.messageRows += 1;
      upsertChat.run(row.chat);
      stats.chatRows += 1;

      if (row.contact) {
        upsertContact.run(row.contact);
        stats.contactRows += 1;
      }
      if (row.altContact) {
        upsertContact.run(row.altContact);
        stats.contactRows += 1;
      }
      if (row.lidMapping) {
        upsertLidMapping.run(row.lidMapping);
        stats.lidMappings += 1;
      }
      if (row.group) {
        upsertGroup.run(row.group);
        stats.groupRows += 1;
      }
    } catch {
      // Best effort persistence; ignore malformed rows.
    }
  };

  const storeContactsPayload = (payload) => {
    if (!Array.isArray(payload)) {
      return;
    }

    for (const contact of payload) {
      const row = normalizeContactEntry(contact);
      if (!row) {
        continue;
      }

      try {
        upsertContact.run(row);
        stats.contactRows += 1;
        if (row.altContact) {
          upsertContact.run(row.altContact);
          stats.contactRows += 1;
        }
        if (row.lidMapping) {
          upsertLidMapping.run(row.lidMapping);
          stats.lidMappings += 1;
        }
      } catch {
        // Best effort.
      }
    }
  };

  const storeChatsPayload = (payload) => {
    if (!Array.isArray(payload)) {
      return;
    }

    for (const chat of payload) {
      const row = normalizeChatEntry(chat);
      if (!row) {
        continue;
      }

      try {
        upsertChat.run(row);
        stats.chatRows += 1;
        if (row.$kind === "group") {
          upsertGroup.run({
            $jid: row.$jid,
            $name: row.$name,
            $owner_jid: null,
            $created_ts: null,
          });
          stats.groupRows += 1;
        }
      } catch {
        // Best effort.
      }
    }
  };

  const storeGroupsPayload = (payload) => {
    if (!Array.isArray(payload)) {
      return;
    }

    for (const group of payload) {
      const row = normalizeGroupEntry(group);
      if (!row) {
        continue;
      }

      try {
        upsertGroup.run(row);
        stats.groupRows += 1;
      } catch {
        // Best effort.
      }
    }
  };

  const storeLidMappingsPayload = (payload) => {
    const entries = normalizeLidMappingsPayload(payload);
    for (const entry of entries) {
      try {
        upsertLidMapping.run(entry);
        stats.lidMappings += 1;
      } catch {
        // Best effort.
      }
    }
  };

  return {
    socket,
    db,
    writeMessageEnvelope,
    storeContactsPayload,
    storeChatsPayload,
    storeGroupsPayload,
    storeLidMappingsPayload,
  };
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

function storePayloadMessages(writeMessageEnvelope, messages) {
  if (!Array.isArray(messages)) {
    return;
  }

  for (const message of messages) {
    writeMessageEnvelope(message);
  }
}

function storeHistoryPayload(
  writeMessageEnvelope,
  storeContactsPayload,
  storeChatsPayload,
  storeGroupsPayload,
  payload,
) {
  if (!payload || typeof payload !== "object") {
    return;
  }

  storePayloadMessages(writeMessageEnvelope, payload.messages);
  storeContactsPayload(payload.contacts);
  storeChatsPayload(payload.chats);
  storeGroupsPayload(payload.groups);
}

function normalizeMessageRow(message) {
  if (!message || typeof message !== "object") {
    return null;
  }

  const key = message.key;
  if (!key || typeof key !== "object") {
    return null;
  }

  const chatJid = selectPreferredJid(key.remoteJid, key.remoteJidAlt);
  const msgId = typeof key.id === "string" ? key.id : null;
  if (!chatJid || !msgId) {
    return null;
  }

  const fromMe = key.fromMe === true ? 1 : 0;
  const participantJid = selectPreferredJid(
    key.participant,
    key.participantAlt,
  );
  const senderJid = participantJid ?? chatJid;

  const ts =
    normalizeTimestamp(message.messageTimestamp) ??
    Math.floor(Date.now() / 1000);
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

  const chatKind = inferChatKind(chatJid);
  const pushName = cleanDisplayName(message.pushName);
  const altChatJid = getAlternateJid(chatJid, key.remoteJid, key.remoteJidAlt);
  const altSenderJid = getAlternateJid(
    senderJid,
    key.participant,
    key.participantAlt,
  );
  const contactJid =
    chatKind === "group"
      ? isLikelyUserJid(senderJid)
        ? senderJid
        : null
      : isLikelyUserJid(chatJid)
        ? chatJid
        : null;
  const alternateForContact = chatKind === "group" ? altSenderJid : altChatJid;
  const altContact = buildAlternateContact(
    contactJid,
    alternateForContact,
    pushName,
  );
  const lidMapping = buildLidMapping(contactJid, alternateForContact);

  return {
    message: {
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
    },
    chat: {
      $jid: chatJid,
      $name: chatKind === "dm" ? pushName : null,
      $kind: chatKind,
      $last_message_ts: ts,
    },
    contact: contactJid
      ? {
          $jid: contactJid,
          $push_name: pushName,
          $full_name: null,
          $business_name: null,
          $phone: jidToPhone(contactJid),
        }
      : null,
    altContact,
    lidMapping,
    group:
      chatKind === "group"
        ? {
            $jid: chatJid,
            $name: null,
            $owner_jid: null,
            $created_ts: null,
          }
        : null,
  };
}

function normalizeContactEntry(contact) {
  if (!contact || typeof contact !== "object") {
    return null;
  }

  const jid = selectPreferredJid(contact.id, contact.jid);
  if (!jid) {
    return null;
  }

  const alternate =
    typeof contact.phoneNumber === "string"
      ? toPnJid(contact.phoneNumber)
      : typeof contact.lid === "string"
        ? contact.lid
        : null;

  return {
    $jid: jid,
    $push_name: cleanDisplayName(contact.notify || contact.name || null),
    $full_name: cleanDisplayName(contact.name || null),
    $business_name: cleanDisplayName(
      contact.verifiedName || contact.businessName || null,
    ),
    $phone: jidToPhone(jid) ?? jidToPhone(alternate),
    altContact: buildAlternateContact(
      jid,
      alternate,
      cleanDisplayName(contact.notify || contact.name || null),
    ),
    lidMapping: buildLidMapping(jid, alternate),
  };
}

function normalizeChatEntry(chat) {
  if (!chat || typeof chat !== "object") {
    return null;
  }

  const jid = typeof chat.id === "string" ? chat.id : null;
  if (!jid) {
    return null;
  }

  return {
    $jid: jid,
    $name: cleanDisplayName(chat.name || chat.subject || null),
    $kind: inferChatKind(jid),
    $last_message_ts: normalizeTimestamp(
      chat.conversationTimestamp ?? chat.lastMessageRecvTimestamp ?? null,
    ),
  };
}

function normalizeGroupEntry(group) {
  if (!group || typeof group !== "object") {
    return null;
  }

  const jid =
    typeof group.id === "string"
      ? group.id
      : typeof group.jid === "string"
        ? group.jid
        : null;
  if (!jid) {
    return null;
  }

  return {
    $jid: jid,
    $name: cleanDisplayName(group.subject || group.name || null),
    $owner_jid:
      typeof group.owner === "string"
        ? group.owner
        : typeof group.ownerJid === "string"
          ? group.ownerJid
          : null,
    $created_ts: normalizeTimestamp(group.creation ?? group.createdAt ?? null),
  };
}

function inferChatKind(jid) {
  if (typeof jid !== "string") {
    return "dm";
  }
  if (jid.endsWith("@g.us")) {
    return "group";
  }
  if (jid.endsWith("@broadcast")) {
    return "broadcast";
  }
  if (jid.endsWith("@lid")) {
    return "dm";
  }
  return "dm";
}

function isLikelyUserJid(jid) {
  if (typeof jid !== "string") {
    return false;
  }

  return jid.endsWith("@s.whatsapp.net") || jid.endsWith("@lid");
}

function isLidJid(jid) {
  return typeof jid === "string" && jid.endsWith("@lid");
}

function isPnJid(jid) {
  return typeof jid === "string" && jid.endsWith("@s.whatsapp.net");
}

function selectPreferredJid(primary, alternate) {
  const a = typeof primary === "string" ? primary : null;
  const b = typeof alternate === "string" ? alternate : null;
  if (isLidJid(a)) {
    return a;
  }
  if (isLidJid(b)) {
    return b;
  }
  return a ?? b;
}

function getAlternateJid(selected, primary, alternate) {
  const a = typeof primary === "string" ? primary : null;
  const b = typeof alternate === "string" ? alternate : null;
  if (selected === a) {
    return b;
  }
  if (selected === b) {
    return a;
  }
  return b ?? a;
}

function buildLidMapping(primary, alternate) {
  if (isLidJid(primary) && isPnJid(alternate)) {
    return {
      $lid_jid: primary,
      $pn_jid: alternate,
      $updated_ts: Math.floor(Date.now() / 1000),
    };
  }

  if (isPnJid(primary) && isLidJid(alternate)) {
    return {
      $lid_jid: alternate,
      $pn_jid: primary,
      $updated_ts: Math.floor(Date.now() / 1000),
    };
  }

  return null;
}

function buildAlternateContact(primary, alternate, name) {
  if (
    typeof alternate !== "string" ||
    !isLikelyUserJid(alternate) ||
    primary === alternate
  ) {
    return null;
  }

  return {
    $jid: alternate,
    $push_name: name,
    $full_name: null,
    $business_name: null,
    $phone: jidToPhone(alternate),
  };
}

function normalizeLidMappingsPayload(payload) {
  const entries = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object"
      ? [payload]
      : [];
  const results = [];

  for (const entry of entries) {
    if (!entry || typeof entry !== "object") {
      continue;
    }

    const lid = typeof entry.lid === "string" ? entry.lid : null;
    const pn =
      typeof entry.pn === "string"
        ? entry.pn
        : typeof entry.phoneNumber === "string"
          ? toPnJid(entry.phoneNumber)
          : null;

    if (!isLidJid(lid) || !isPnJid(pn)) {
      continue;
    }

    results.push({
      $lid_jid: lid,
      $pn_jid: pn,
      $updated_ts: Math.floor(Date.now() / 1000),
    });
  }

  return results;
}

function jidToPhone(jid) {
  if (typeof jid !== "string") {
    return null;
  }
  const [left] = jid.split("@");
  return left && /^\d+$/.test(left) ? left : null;
}

function toPnJid(value) {
  if (typeof value !== "string") {
    return null;
  }

  if (value.endsWith("@s.whatsapp.net")) {
    return value;
  }

  const digits = value.replace(/[^\d]/g, "");
  if (!digits) {
    return null;
  }
  return `${digits}@s.whatsapp.net`;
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
  if (value === null || value === undefined) {
    return null;
  }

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

  return null;
}

function cleanDisplayName(value) {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length > 0 ? normalized : null;
}

function getTotals(db) {
  const count = (table) => {
    const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get();
    return Number(row?.c ?? 0);
  };

  return {
    messages: count("messages"),
    chats: count("chats"),
    contacts: count("contacts"),
    groups: count("groups"),
    lidMappings: count("lid_mappings"),
  };
}

function renderSyncSummary(delta, totals) {
  const headers = ["metric", "delta", "total"];
  const rows = [
    ["messages", String(delta.messageRows), String(totals.messages)],
    ["chats", String(delta.chatRows), String(totals.chats)],
    ["contacts", String(delta.contactRows), String(totals.contacts)],
    ["groups", String(delta.groupRows), String(totals.groups)],
    ["lid_mappings", String(delta.lidMappings), String(totals.lidMappings)],
  ];
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => row[index]?.length ?? 0)),
  );
  const join = (cols) =>
    cols
      .map((col, index) => col.padEnd(widths[index] ?? col.length))
      .join("  ");
  const lines = [
    "Sync summary (real):",
    join(headers),
    join(widths.map((w) => "-".repeat(w))),
    ...rows.map(join),
    "",
  ];
  return `${lines.join("\n")}\n`;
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
