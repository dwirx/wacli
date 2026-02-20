import { authInfoDir } from "../auth/session";

const BAILEYS_MODULE = "@whiskeysockets/baileys";

export type SendTextOptions = {
  storeDir: string;
  to: string;
  message: string;
};

export type SendTextResult = {
  toJid: string;
  messageId: string | null;
};

export interface SendService {
  sendText: (options: SendTextOptions) => Promise<SendTextResult>;
}

export class DefaultSendService implements SendService {
  async sendText(options: SendTextOptions): Promise<SendTextResult> {
    const baileys = await loadBaileysModule();
    const { state, saveCreds } = await baileys.useMultiFileAuthState(
      authInfoDir(options.storeDir),
    );

    const socket = baileys.default({
      auth: state,
      printQRInTerminal: false,
      syncFullHistory: false,
    });

    socket.ev.on("creds.update", saveCreds);

    await waitForOpen(socket);

    const jid = normalizeToJid(options.to);
    const sent = await socket.sendMessage(jid, { text: options.message });
    socket.end(new Error("wacli send finished"));

    return {
      toJid: jid,
      messageId: extractMessageId(sent),
    };
  }
}

function normalizeToJid(input: string): string {
  if (input.includes("@")) {
    return input;
  }

  const digits = input.replaceAll(/[^0-9]/g, "");
  if (digits.length === 0) {
    throw new Error(`Invalid destination: ${input}`);
  }

  return `${digits}@s.whatsapp.net`;
}

async function waitForOpen(socket: {
  ev: {
    on: (
      event: string,
      handler: (...args: unknown[]) => void | Promise<void>,
    ) => void;
  };
}): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error("Timed out waiting for WhatsApp connection to open."));
      }
    }, 30_000);

    socket.ev.on("connection.update", (...args: unknown[]) => {
      const update = (args[0] ?? {}) as { connection?: string; qr?: string };

      if (update.qr && !settled) {
        settled = true;
        clearTimeout(timeout);
        reject(new Error("Session requires QR. Run `wacli auth` first."));
        return;
      }

      if (update.connection === "open" && !settled) {
        settled = true;
        clearTimeout(timeout);
        resolve();
        return;
      }

      if (update.connection === "close" && !settled) {
        settled = true;
        clearTimeout(timeout);
        reject(new Error("Connection closed before send completed."));
      }
    });
  });
}

function extractMessageId(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const key = (payload as { key?: { id?: unknown } }).key;
  if (!key || typeof key.id !== "string") {
    return null;
  }

  return key.id;
}

async function loadBaileysModule(): Promise<{
  default: (options: Record<string, unknown>) => {
    ev: {
      on: (
        event: string,
        handler: (...args: unknown[]) => void | Promise<void>,
      ) => void;
    };
    sendMessage: (
      jid: string,
      content: { text: string },
    ) => Promise<{ key?: { id?: string } }>;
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
        sendMessage: (
          jid: string,
          content: { text: string },
        ) => Promise<{ key?: { id?: string } }>;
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
