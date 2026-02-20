import { ensureStoreLayout } from "../core/config/store";
import { renderTable } from "../core/io/table";
import {
  acquireStoreLock,
  StoreLockedError,
  type StoreLock,
} from "../core/locking/store-lock";
import {
  DefaultAuthService,
  type AuthService,
} from "../features/auth/auth-service";
import {
  DefaultMessagesService,
  type MessagesService,
} from "../features/messages/messages-service";
import {
  DefaultSendService,
  type SendService,
} from "../features/send/send-service";
import {
  DefaultSyncService,
  type SyncService,
} from "../features/sync/sync-service";
import { parseCliArgs } from "./parser";

export type CliResult = {
  exitCode: number;
  data?: unknown;
  error?: string;
};

export type CliOutput = {
  info: (message: string) => void;
  error: (message: string) => void;
};

export type CliDependencies = {
  auth: AuthService;
  sync: SyncService;
  messages: MessagesService;
  send: SendService;
  output: CliOutput;
  acquireLock: (storeDir: string) => Promise<StoreLock>;
};

export async function runCli(
  argv: string[],
  dependencies?: Partial<CliDependencies>,
): Promise<CliResult> {
  const parsed = parseCliArgs(argv);
  if ("error" in parsed) {
    dependencies?.output?.error?.(parsed.error);
    return { exitCode: 1, error: parsed.error };
  }

  const deps = createDependencies(dependencies);
  await ensureStoreLayout(parsed.storeDir);

  let lock: StoreLock | null = null;
  if (
    needsLock(
      parsed.kind,
      "subcommand" in parsed ? parsed.subcommand : undefined,
    )
  ) {
    try {
      lock = await deps.acquireLock(parsed.storeDir);
    } catch (error) {
      if (error instanceof StoreLockedError) {
        deps.output.error(error.message);
        return { exitCode: 1, error: error.message };
      }
      throw error;
    }
  }

  try {
    if (parsed.kind === "help") {
      const help = renderHelp();
      if (!parsed.json) {
        deps.output.info(help);
      }
      return {
        exitCode: 0,
        data: {
          help,
        },
      };
    }

    if (parsed.kind === "doctor") {
      const auth = await deps.auth.status(parsed.storeDir);
      if (!parsed.json) {
        deps.output.info(`store: ${parsed.storeDir}`);
        deps.output.info(
          `auth: ${auth.authenticated ? "authenticated" : "not authenticated"}`,
        );
      }
      return {
        exitCode: 0,
        data: {
          storeDir: parsed.storeDir,
          authenticated: auth.authenticated,
          connect: parsed.connect,
        },
      };
    }

    if (parsed.kind === "auth") {
      if (parsed.subcommand === "status") {
        const status = await deps.auth.status(parsed.storeDir);
        if (!parsed.json) {
          deps.output.info(
            `auth status: ${status.authenticated ? "authenticated" : "not authenticated"}`,
          );
          deps.output.info(`creds path: ${status.credsPath}`);
        }
        return {
          exitCode: 0,
          data: status,
        };
      }

      if (parsed.subcommand === "logout") {
        await deps.auth.logout(parsed.storeDir);
        if (!parsed.json) {
          deps.output.info("Logged out. Local auth state removed.");
        }
        return {
          exitCode: 0,
          data: { loggedOut: true },
        };
      }

      if (!parsed.json) {
        deps.output.info("Menunggu QR auth WhatsApp...");
      }

      const result = await deps.auth.auth({
        storeDir: parsed.storeDir,
        follow: parsed.follow,
        idleExitMs: parsed.idleExitMs,
      });

      if (!parsed.json) {
        deps.output.info("Authentication completed.");
      }
      return {
        exitCode: 0,
        data: result,
      };
    }

    if (parsed.kind === "messages") {
      if (parsed.action === "list") {
        const items = await deps.messages.list({
          storeDir: parsed.storeDir,
          chat: parsed.chat,
          from: parsed.from,
          limit: parsed.limit,
          before: parsed.before,
          after: parsed.after,
          type: parsed.type,
        });

        if (!parsed.json) {
          deps.output.info(renderMessagesTable(items));
        }

        return {
          exitCode: 0,
          data: {
            items,
          },
        };
      }

      const result = await deps.messages.search({
        storeDir: parsed.storeDir,
        query: parsed.query,
        chat: parsed.chat,
        from: parsed.from,
        limit: parsed.limit,
        before: parsed.before,
        after: parsed.after,
        type: parsed.type,
      });

      if (!parsed.json) {
        if (result.warning) {
          deps.output.error(result.warning);
        }
        deps.output.info(renderMessagesTable(result.items));
      }

      return {
        exitCode: 0,
        data: result,
      };
    }

    if (parsed.kind === "send") {
      const authError = await assertAuthenticated(parsed.storeDir, deps.auth);
      if (authError) {
        deps.output.error(authError);
        return { exitCode: 1, error: authError };
      }

      const sent = await deps.send.sendText({
        storeDir: parsed.storeDir,
        to: parsed.to,
        message: parsed.message,
      });

      if (!parsed.json) {
        deps.output.info(
          `Message sent to ${sent.toJid}${sent.messageId ? ` (${sent.messageId})` : ""}`,
        );
      }

      return {
        exitCode: 0,
        data: sent,
      };
    }

    const authError = await assertAuthenticated(parsed.storeDir, deps.auth);
    if (authError) {
      deps.output.error(authError);
      return {
        exitCode: 1,
        error: authError,
      };
    }

    await deps.sync.run({
      storeDir: parsed.storeDir,
      once: parsed.once,
      follow: parsed.follow,
      downloadMedia: parsed.downloadMedia,
    });

    if (!parsed.json) {
      deps.output.info("Sync completed.");
    }

    return {
      exitCode: 0,
      data: {
        synced: true,
        once: parsed.once,
        follow: parsed.follow,
        downloadMedia: parsed.downloadMedia,
      },
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown command error.";
    deps.output.error(message);
    return {
      exitCode: 1,
      error: message,
    };
  } finally {
    await lock?.release();
  }
}

function createDependencies(
  overrides?: Partial<CliDependencies>,
): CliDependencies {
  return {
    auth: overrides?.auth ?? new DefaultAuthService(),
    sync: overrides?.sync ?? new DefaultSyncService(),
    messages: overrides?.messages ?? new DefaultMessagesService(),
    send: overrides?.send ?? new DefaultSendService(),
    output: overrides?.output ?? {
      info: (message) => {
        Bun.write(Bun.stdout, `${message}\n`);
      },
      error: (message) => {
        Bun.write(Bun.stderr, `${message}\n`);
      },
    },
    acquireLock: overrides?.acquireLock ?? acquireStoreLock,
  };
}

function needsLock(
  command: "auth" | "sync" | "doctor" | "messages" | "send" | "help",
  subcommand?: "auth" | "status" | "logout",
): boolean {
  if (command === "sync" || command === "send") {
    return true;
  }

  if (command === "auth") {
    return subcommand !== "status";
  }

  return false;
}

async function assertAuthenticated(
  storeDir: string,
  authService: AuthService,
): Promise<string | null> {
  const status = await authService.status(storeDir);
  if (status.authenticated) {
    return null;
  }

  return "No authenticated session found; run `wacli auth` first.";
}

function renderMessagesTable(
  items: Array<{
    chatJid: string;
    msgId: string;
    senderJid: string | null;
    ts: number;
    text: string | null;
    mediaType: string | null;
    snippet: string | null;
  }>,
): string {
  const rows = items.map((item) => [
    item.chatJid,
    item.msgId,
    item.senderJid ?? "-",
    String(item.ts),
    truncate(item.text ?? item.snippet ?? "", 48),
    item.mediaType ?? "text",
  ]);

  return renderTable(
    ["chat_jid", "msg_id", "sender_jid", "ts", "text", "type"],
    rows,
  );
}

function truncate(input: string, maxLength: number): string {
  if (input.length <= maxLength) {
    return input;
  }

  return `${input.slice(0, maxLength - 1)}…`;
}

export function renderHelp(): string {
  return [
    "wacli v1 (foundation)",
    "",
    "Usage:",
    "  wacli [--store DIR] [--json] <command>",
    "",
    "Commands:",
    "  auth [--follow] [--idle-exit 30s]",
    "  auth status",
    "  auth logout",
    "  sync [--once] [--follow] [--download-media]",
    "  messages list [--chat JID] [--limit N] [--before TS] [--after TS]",
    "  messages search <query> [--chat JID] [--from JID] [--limit N]",
    "  send text --to PHONE_OR_JID --message TEXT",
    "  doctor [--connect]",
  ].join("\n");
}
