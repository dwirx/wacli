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
  DefaultContactsService,
  type ContactsService,
} from "../features/contacts/contacts-service";
import {
  DefaultChatsService,
  type ChatsService,
} from "../features/chats/chats-service";
import {
  DefaultGroupsService,
  type GroupsService,
} from "../features/groups/groups-service";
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
  contacts: ContactsService;
  chats: ChatsService;
  groups: GroupsService;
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

    if (parsed.kind === "version") {
      const version = process.env.npm_package_version ?? "0.0.0-dev";
      if (!parsed.json) {
        deps.output.info(version);
      }
      return {
        exitCode: 0,
        data: { version },
      };
    }

    if (parsed.kind === "doctor") {
      const auth = await deps.auth.status(parsed.storeDir);
      let connectivity: "ok" | "skipped" | "failed" = "skipped";
      let connectivityError: string | null = null;

      if (parsed.connect) {
        if (!auth.authenticated) {
          connectivity = "failed";
          connectivityError =
            "No authenticated session found; run `wacli auth` first.";
        } else {
          try {
            await deps.sync.run({
              storeDir: parsed.storeDir,
              once: true,
              follow: false,
              downloadMedia: false,
            });
            connectivity = "ok";
          } catch (error) {
            connectivity = "failed";
            connectivityError =
              error instanceof Error ? error.message : "Unknown sync error.";
          }
        }
      }

      if (!parsed.json) {
        deps.output.info(`store: ${parsed.storeDir}`);
        deps.output.info(
          `auth: ${auth.authenticated ? "authenticated" : "not authenticated"}`,
        );
        if (parsed.connect) {
          deps.output.info(
            `connectivity: ${connectivity}${connectivityError ? ` (${connectivityError})` : ""}`,
          );
        }
      }

      const doctorOk = connectivity !== "failed";
      return {
        exitCode: doctorOk ? 0 : 1,
        data: {
          storeDir: parsed.storeDir,
          authenticated: auth.authenticated,
          connect: parsed.connect,
          connectivity,
          connectivityError,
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

      if (parsed.action === "search") {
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

      if (parsed.action === "show") {
        const item = await deps.messages.show({
          storeDir: parsed.storeDir,
          chat: parsed.chat,
          id: parsed.id,
        });

        if (!item) {
          return {
            exitCode: 1,
            error: "Message not found.",
          };
        }

        if (!parsed.json) {
          deps.output.info(renderMessagesTable([item]));
        }

        return {
          exitCode: 0,
          data: { item },
        };
      }

      if (parsed.action === "export") {
        const result = await deps.messages.export({
          storeDir: parsed.storeDir,
          format: parsed.format,
          output: parsed.output,
          query: parsed.query,
          chat: parsed.chat,
          from: parsed.from,
          limit: parsed.limit,
          before: parsed.before,
          after: parsed.after,
          type: parsed.type,
        });

        if (!parsed.json) {
          deps.output.info(
            `Exported ${result.count} messages to ${result.output} (${result.format}).`,
          );
        }

        return {
          exitCode: 0,
          data: result,
        };
      }

      const context = await deps.messages.context({
        storeDir: parsed.storeDir,
        chat: parsed.chat,
        id: parsed.id,
        before: parsed.before,
        after: parsed.after,
      });

      if (!context) {
        return {
          exitCode: 1,
          error: "Message not found.",
        };
      }

      if (!parsed.json) {
        deps.output.info(
          renderMessagesTable([
            ...context.beforeItems,
            context.target,
            ...context.afterItems,
          ]),
        );
      }

      return {
        exitCode: 0,
        data: context,
      };
    }

    if (parsed.kind === "contacts") {
      if (parsed.action === "list") {
        const items = await deps.contacts.search(
          parsed.storeDir,
          "",
          parsed.limit,
        );
        if (!parsed.json) {
          deps.output.info(renderContactsTable(items));
        }
        return { exitCode: 0, data: { items } };
      }

      if (parsed.action === "search") {
        const items = await deps.contacts.search(
          parsed.storeDir,
          parsed.query,
          parsed.limit,
        );
        if (!parsed.json) {
          deps.output.info(renderContactsTable(items));
        }
        return { exitCode: 0, data: { items } };
      }

      if (parsed.action === "show") {
        const item = await deps.contacts.show(parsed.storeDir, parsed.jid);
        if (!item) {
          return { exitCode: 1, error: "Contact not found." };
        }
        if (!parsed.json) {
          deps.output.info(renderContactsTable([item]));
        }
        return { exitCode: 0, data: { item } };
      }

      if (parsed.action === "alias_set") {
        await deps.contacts.setAlias(parsed.storeDir, parsed.jid, parsed.alias);
        if (!parsed.json) {
          deps.output.info(`Alias updated for ${parsed.jid}.`);
        }
        return { exitCode: 0, data: { jid: parsed.jid, alias: parsed.alias } };
      }

      if (parsed.action === "alias_rm") {
        await deps.contacts.removeAlias(parsed.storeDir, parsed.jid);
        if (!parsed.json) {
          deps.output.info(`Alias removed for ${parsed.jid}.`);
        }
        return { exitCode: 0, data: { jid: parsed.jid } };
      }

      if (parsed.action === "tags_add") {
        const tags = await deps.contacts.addTag(
          parsed.storeDir,
          parsed.jid,
          parsed.tag,
        );
        if (!parsed.json) {
          deps.output.info(`Tag added. ${parsed.jid}: ${tags.join(", ")}`);
        }
        return { exitCode: 0, data: { jid: parsed.jid, tags } };
      }

      const tags = await deps.contacts.removeTag(
        parsed.storeDir,
        parsed.jid,
        parsed.tag,
      );
      if (!parsed.json) {
        deps.output.info(`Tag removed. ${parsed.jid}: ${tags.join(", ")}`);
      }
      return { exitCode: 0, data: { jid: parsed.jid, tags } };
    }

    if (parsed.kind === "chats") {
      if (parsed.action === "list") {
        const items = await deps.chats.list(
          parsed.storeDir,
          parsed.query,
          parsed.limit,
        );
        if (!parsed.json) {
          deps.output.info(renderChatsTable(items));
        }
        return { exitCode: 0, data: { items } };
      }

      const item = await deps.chats.show(parsed.storeDir, parsed.jid);
      if (!item) {
        return { exitCode: 1, error: "Chat not found." };
      }
      if (!parsed.json) {
        deps.output.info(renderChatsTable([item]));
      }
      return { exitCode: 0, data: { item } };
    }

    if (parsed.kind === "groups") {
      if (parsed.action === "list") {
        const items = await deps.groups.list(
          parsed.storeDir,
          parsed.query,
          parsed.limit,
        );
        if (!parsed.json) {
          deps.output.info(renderGroupsTable(items));
        }
        return { exitCode: 0, data: { items } };
      }

      const item = await deps.groups.info(parsed.storeDir, parsed.jid);
      if (!item) {
        return { exitCode: 1, error: "Group not found." };
      }
      if (!parsed.json) {
        deps.output.info(renderGroupsTable([item]));
      }
      return { exitCode: 0, data: { item } };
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
    contacts: overrides?.contacts ?? new DefaultContactsService(),
    chats: overrides?.chats ?? new DefaultChatsService(),
    groups: overrides?.groups ?? new DefaultGroupsService(),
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
  command:
    | "auth"
    | "sync"
    | "doctor"
    | "messages"
    | "contacts"
    | "chats"
    | "groups"
    | "send"
    | "help"
    | "version",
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
    "  wacli [--store DIR] [--json] [--help] [--version] <command>",
    "",
    "Commands:",
    "  auth [--follow] [--idle-exit 30s]",
    "  auth status",
    "  auth logout",
    "  sync [--once] [--follow] [--download-media]",
    "  messages list [--chat JID] [--limit N] [--before TS] [--after TS]",
    "  messages search <query> [--chat JID] [--from JID] [--limit N]",
    "  messages show --chat JID --id MSG_ID",
    "  messages context --chat JID --id MSG_ID [--before N] [--after N]",
    "  messages export --format json|csv --output PATH [--query Q] [--chat JID] [--from JID] [--limit N] [--before TS] [--after TS] [--type text|image|video|audio|document]",
    "  contacts list [--limit N]",
    "  contacts search <query> [--limit N]",
    "  contacts show --jid JID",
    '  contacts alias set --jid JID --alias "Name"',
    "  contacts alias rm --jid JID",
    "  contacts tags add --jid JID --tag TAG",
    "  contacts tags rm --jid JID --tag TAG",
    "  chats list [--query TEXT] [--limit N]",
    "  chats show --jid JID",
    "  groups list [--query TEXT] [--limit N]",
    "  groups info --jid GROUP_JID",
    "  send text --to PHONE_OR_JID --message TEXT",
    "  doctor [--connect]",
  ].join("\n");
}

function renderContactsTable(
  items: Array<{
    jid: string;
    alias: string | null;
    fullName: string | null;
    pushName: string | null;
    businessName: string | null;
    phone: string | null;
    tags: string[];
  }>,
): string {
  const rows = items.map((item) => [
    item.jid,
    item.alias ?? "-",
    resolveContactName(item),
    item.phone ?? jidToNumeric(item.jid) ?? "-",
    item.tags.join(", "),
  ]);

  return renderTable(["jid", "alias", "name", "phone", "tags"], rows);
}

function renderChatsTable(
  items: Array<{
    jid: string;
    name: string | null;
    kind: string;
    lastMessageTs: number | null;
  }>,
): string {
  const rows = items.map((item) => [
    item.jid,
    item.name ?? jidLeft(item.jid) ?? "-",
    item.kind,
    item.lastMessageTs ? String(item.lastMessageTs) : "-",
  ]);
  return renderTable(["jid", "name", "kind", "last_ts"], rows);
}

function renderGroupsTable(
  items: Array<{
    jid: string;
    name: string | null;
    ownerJid: string | null;
    createdTs: number | null;
  }>,
): string {
  const rows = items.map((item) => [
    item.jid,
    item.name ?? jidLeft(item.jid) ?? "-",
    item.ownerJid ?? "-",
    item.createdTs ? String(item.createdTs) : "-",
  ]);
  return renderTable(["jid", "name", "owner_jid", "created_ts"], rows);
}

function resolveContactName(item: {
  alias: string | null;
  fullName: string | null;
  pushName: string | null;
  businessName: string | null;
  phone: string | null;
  jid: string;
}): string {
  return (
    item.alias ??
    item.fullName ??
    item.pushName ??
    item.businessName ??
    item.phone ??
    jidLeft(item.jid) ??
    "-"
  );
}

function jidLeft(jid: string): string | null {
  const [left] = jid.split("@");
  return left || null;
}

function jidToNumeric(jid: string): string | null {
  const left = jidLeft(jid);
  if (!left || !/^\d+$/.test(left)) {
    return null;
  }
  return left;
}
