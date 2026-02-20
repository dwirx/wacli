import { resolveStoreDir } from "../core/config/store";

type MessageType = "text" | "image" | "video" | "audio" | "document";

type MessageFilterArgs = {
  chat?: string;
  from?: string;
  limit: number;
  before?: number;
  after?: number;
  type?: MessageType;
};

export type ParsedCommand =
  | {
      kind: "auth";
      storeDir: string;
      json: boolean;
      subcommand: "auth" | "status" | "logout";
      follow: boolean;
      idleExitMs: number;
    }
  | {
      kind: "sync";
      storeDir: string;
      json: boolean;
      once: boolean;
      follow: boolean;
      downloadMedia: boolean;
    }
  | {
      kind: "doctor";
      storeDir: string;
      json: boolean;
      connect: boolean;
    }
  | {
      kind: "messages";
      storeDir: string;
      json: boolean;
      action: "list";
      chat?: string;
      from?: string;
      limit: number;
      before?: number;
      after?: number;
      type?: MessageType;
    }
  | {
      kind: "messages";
      storeDir: string;
      json: boolean;
      action: "search";
      query: string;
      chat?: string;
      from?: string;
      limit: number;
      before?: number;
      after?: number;
      type?: MessageType;
    }
  | {
      kind: "messages";
      storeDir: string;
      json: boolean;
      action: "show";
      chat: string;
      id: string;
    }
  | {
      kind: "messages";
      storeDir: string;
      json: boolean;
      action: "context";
      chat: string;
      id: string;
      before: number;
      after: number;
    }
  | {
      kind: "messages";
      storeDir: string;
      json: boolean;
      action: "export";
      format: "json" | "csv";
      output: string;
      query?: string;
      chat?: string;
      from?: string;
      limit: number;
      before?: number;
      after?: number;
      type?: MessageType;
    }
  | {
      kind: "send";
      storeDir: string;
      json: boolean;
      action: "text";
      to: string;
      message: string;
    }
  | {
      kind: "contacts";
      storeDir: string;
      json: boolean;
      action: "list";
      limit: number;
    }
  | {
      kind: "contacts";
      storeDir: string;
      json: boolean;
      action: "search";
      query: string;
      limit: number;
    }
  | {
      kind: "contacts";
      storeDir: string;
      json: boolean;
      action: "show";
      jid: string;
    }
  | {
      kind: "contacts";
      storeDir: string;
      json: boolean;
      action: "alias_set";
      jid: string;
      alias: string;
    }
  | {
      kind: "contacts";
      storeDir: string;
      json: boolean;
      action: "alias_rm";
      jid: string;
    }
  | {
      kind: "contacts";
      storeDir: string;
      json: boolean;
      action: "tags_add";
      jid: string;
      tag: string;
    }
  | {
      kind: "contacts";
      storeDir: string;
      json: boolean;
      action: "tags_rm";
      jid: string;
      tag: string;
    }
  | {
      kind: "chats";
      storeDir: string;
      json: boolean;
      action: "list";
      query?: string;
      limit: number;
    }
  | {
      kind: "chats";
      storeDir: string;
      json: boolean;
      action: "show";
      jid: string;
    }
  | {
      kind: "groups";
      storeDir: string;
      json: boolean;
      action: "list";
      query?: string;
      limit: number;
    }
  | {
      kind: "groups";
      storeDir: string;
      json: boolean;
      action: "info";
      jid: string;
    }
  | {
      kind: "help";
      storeDir: string;
      json: boolean;
    }
  | {
      kind: "version";
      storeDir: string;
      json: boolean;
    };

export type ParseError = {
  error: string;
};

export function parseCliArgs(argv: string[]): ParsedCommand | ParseError {
  const tokens = [...argv];
  let storeArg: string | undefined;
  let json = false;

  while (tokens[0]?.startsWith("--")) {
    const flag = tokens.shift()!;
    if (flag === "--help" || flag === "-h") {
      return { kind: "help", storeDir: resolveStoreDir(storeArg), json };
    }
    if (flag === "--version") {
      return { kind: "version", storeDir: resolveStoreDir(storeArg), json };
    }
    if (flag === "--json") {
      json = true;
      continue;
    }

    if (flag === "--store") {
      const value = tokens.shift();
      if (!value) {
        return { error: "Missing value for --store" };
      }
      storeArg = value;
      continue;
    }

    return { error: `Unknown global flag: ${flag}` };
  }

  const storeDir = resolveStoreDir(storeArg);
  const command = tokens.shift();

  if (!command) {
    return { kind: "help", storeDir, json };
  }

  if (command === "auth") {
    const maybeSub = tokens[0];
    if (maybeSub === "status" || maybeSub === "logout") {
      tokens.shift();
      return {
        kind: "auth",
        storeDir,
        json,
        subcommand: maybeSub,
        follow: false,
        idleExitMs: 30_000,
      };
    }

    let follow = false;
    let idleExitMs = 30_000;

    while (tokens.length > 0) {
      const flag = tokens.shift()!;
      if (flag === "--follow") {
        follow = true;
        continue;
      }
      if (flag === "--idle-exit") {
        const value = tokens.shift();
        if (!value) {
          return { error: "Missing value for --idle-exit" };
        }
        const parsedDuration = parseDuration(value);
        if (parsedDuration === null) {
          return { error: `Invalid duration for --idle-exit: ${value}` };
        }
        idleExitMs = parsedDuration;
        continue;
      }
      return { error: `Unknown auth flag: ${flag}` };
    }

    return {
      kind: "auth",
      storeDir,
      json,
      subcommand: "auth",
      follow,
      idleExitMs,
    };
  }

  if (command === "sync") {
    let once = false;
    let follow = false;
    let downloadMedia = false;

    while (tokens.length > 0) {
      const flag = tokens.shift()!;
      if (flag === "--once") {
        once = true;
        continue;
      }
      if (flag === "--follow") {
        follow = true;
        continue;
      }
      if (flag === "--download-media") {
        downloadMedia = true;
        continue;
      }
      return { error: `Unknown sync flag: ${flag}` };
    }

    return {
      kind: "sync",
      storeDir,
      json,
      once,
      follow,
      downloadMedia,
    };
  }

  if (command === "doctor") {
    let connect = false;
    while (tokens.length > 0) {
      const flag = tokens.shift()!;
      if (flag === "--connect") {
        connect = true;
        continue;
      }
      return { error: `Unknown doctor flag: ${flag}` };
    }

    return {
      kind: "doctor",
      storeDir,
      json,
      connect,
    };
  }

  if (command === "messages") {
    const action = tokens.shift();
    if (action === "list") {
      const parsed = parseMessageFilters(tokens);
      if ("error" in parsed) {
        return parsed;
      }

      return {
        kind: "messages",
        storeDir,
        json,
        action: "list",
        ...parsed,
      };
    }

    if (action === "search") {
      const query = tokens.shift();
      if (!query) {
        return { error: "messages search requires <query>" };
      }

      const parsed = parseMessageFilters(tokens);
      if ("error" in parsed) {
        return parsed;
      }

      return {
        kind: "messages",
        storeDir,
        json,
        action: "search",
        query,
        ...parsed,
      };
    }

    if (action === "show") {
      let chat: string | undefined;
      let id: string | undefined;

      while (tokens.length > 0) {
        const flag = tokens.shift()!;
        if (flag === "--chat") {
          const value = tokens.shift();
          if (!value) {
            return { error: "Missing value for --chat" };
          }
          chat = value;
          continue;
        }
        if (flag === "--id") {
          const value = tokens.shift();
          if (!value) {
            return { error: "Missing value for --id" };
          }
          id = value;
          continue;
        }
        return { error: `Unknown messages show flag: ${flag}` };
      }

      if (!chat) {
        return { error: "messages show requires --chat" };
      }
      if (!id) {
        return { error: "messages show requires --id" };
      }

      return {
        kind: "messages",
        storeDir,
        json,
        action: "show",
        chat,
        id,
      };
    }

    if (action === "context") {
      let chat: string | undefined;
      let id: string | undefined;
      let before = 5;
      let after = 5;

      while (tokens.length > 0) {
        const flag = tokens.shift()!;
        if (flag === "--chat") {
          const value = tokens.shift();
          if (!value) {
            return { error: "Missing value for --chat" };
          }
          chat = value;
          continue;
        }
        if (flag === "--id") {
          const value = tokens.shift();
          if (!value) {
            return { error: "Missing value for --id" };
          }
          id = value;
          continue;
        }
        if (flag === "--before") {
          const value = tokens.shift();
          const numeric = Number(value);
          if (!value || !Number.isFinite(numeric) || numeric < 0) {
            return { error: `Invalid --before value: ${value ?? ""}` };
          }
          before = Math.floor(numeric);
          continue;
        }
        if (flag === "--after") {
          const value = tokens.shift();
          const numeric = Number(value);
          if (!value || !Number.isFinite(numeric) || numeric < 0) {
            return { error: `Invalid --after value: ${value ?? ""}` };
          }
          after = Math.floor(numeric);
          continue;
        }
        return { error: `Unknown messages context flag: ${flag}` };
      }

      if (!chat) {
        return { error: "messages context requires --chat" };
      }
      if (!id) {
        return { error: "messages context requires --id" };
      }

      return {
        kind: "messages",
        storeDir,
        json,
        action: "context",
        chat,
        id,
        before,
        after,
      };
    }

    if (action === "export") {
      let format: "json" | "csv" | undefined;
      let output: string | undefined;
      let query: string | undefined;
      let limit = 50;
      let chat: string | undefined;
      let from: string | undefined;
      let before: number | undefined;
      let after: number | undefined;
      let type: MessageType | undefined;

      while (tokens.length > 0) {
        const flag = tokens.shift()!;

        if (flag === "--format") {
          const value = tokens.shift();
          if (value !== "json" && value !== "csv") {
            return { error: `Invalid --format value: ${value ?? ""}` };
          }
          format = value;
          continue;
        }

        if (flag === "--output") {
          const value = tokens.shift();
          if (!value) {
            return { error: "Missing value for --output" };
          }
          output = value;
          continue;
        }

        if (flag === "--query") {
          const value = tokens.shift();
          if (!value) {
            return { error: "Missing value for --query" };
          }
          query = value;
          continue;
        }

        if (flag === "--chat") {
          const value = tokens.shift();
          if (!value) {
            return { error: "Missing value for --chat" };
          }
          chat = value;
          continue;
        }

        if (flag === "--from") {
          const value = tokens.shift();
          if (!value) {
            return { error: "Missing value for --from" };
          }
          from = value;
          continue;
        }

        if (flag === "--limit") {
          const value = tokens.shift();
          if (!value) {
            return { error: "Missing value for --limit" };
          }
          const numeric = Number(value);
          if (!Number.isFinite(numeric) || numeric <= 0) {
            return { error: `Invalid --limit value: ${value}` };
          }
          limit = Math.floor(numeric);
          continue;
        }

        if (flag === "--before") {
          const value = tokens.shift();
          const numeric = Number(value);
          if (!value || !Number.isFinite(numeric)) {
            return { error: `Invalid --before value: ${value ?? ""}` };
          }
          before = numeric;
          continue;
        }

        if (flag === "--after") {
          const value = tokens.shift();
          const numeric = Number(value);
          if (!value || !Number.isFinite(numeric)) {
            return { error: `Invalid --after value: ${value ?? ""}` };
          }
          after = numeric;
          continue;
        }

        if (flag === "--type") {
          const value = tokens.shift();
          if (
            value !== "text" &&
            value !== "image" &&
            value !== "video" &&
            value !== "audio" &&
            value !== "document"
          ) {
            return { error: `Invalid --type value: ${value ?? ""}` };
          }
          type = value;
          continue;
        }

        return { error: `Unknown messages export flag: ${flag}` };
      }

      if (!format) {
        return { error: "messages export requires --format json|csv" };
      }
      if (!output) {
        return { error: "messages export requires --output PATH" };
      }

      return {
        kind: "messages",
        storeDir,
        json,
        action: "export",
        format,
        output,
        query,
        chat,
        from,
        limit,
        before,
        after,
        type,
      };
    }

    return {
      error: "messages requires subcommand: list|search|show|context|export",
    };
  }

  if (command === "send") {
    const action = tokens.shift();
    if (action !== "text") {
      return { error: "send requires subcommand: text" };
    }

    let to: string | undefined;
    let message: string | undefined;

    while (tokens.length > 0) {
      const flag = tokens.shift()!;

      if (flag === "--to") {
        const value = tokens.shift();
        if (!value) {
          return { error: "Missing value for --to" };
        }
        to = value;
        continue;
      }

      if (flag === "--message") {
        const value = tokens.shift();
        if (!value) {
          return { error: "Missing value for --message" };
        }
        message = value;
        continue;
      }

      return { error: `Unknown send flag: ${flag}` };
    }

    if (!to) {
      return { error: "send text requires --to" };
    }

    if (!message) {
      return { error: "send text requires --message" };
    }

    return {
      kind: "send",
      storeDir,
      json,
      action: "text",
      to,
      message,
    };
  }

  if (command === "contacts") {
    const action = tokens.shift();
    if (action === "list") {
      let limit = 50;
      while (tokens.length > 0) {
        const flag = tokens.shift()!;
        if (flag === "--limit") {
          const value = tokens.shift();
          const numeric = Number(value);
          if (!value || !Number.isFinite(numeric) || numeric <= 0) {
            return { error: `Invalid --limit value: ${value ?? ""}` };
          }
          limit = Math.floor(numeric);
          continue;
        }
        return { error: `Unknown contacts list flag: ${flag}` };
      }
      return {
        kind: "contacts",
        storeDir,
        json,
        action: "list",
        limit,
      };
    }

    if (action === "search") {
      const query = tokens.shift();
      if (!query) {
        return { error: "contacts search requires <query>" };
      }
      let limit = 50;
      while (tokens.length > 0) {
        const flag = tokens.shift()!;
        if (flag === "--limit") {
          const value = tokens.shift();
          const numeric = Number(value);
          if (!value || !Number.isFinite(numeric) || numeric <= 0) {
            return { error: `Invalid --limit value: ${value ?? ""}` };
          }
          limit = Math.floor(numeric);
          continue;
        }
        return { error: `Unknown contacts search flag: ${flag}` };
      }
      return {
        kind: "contacts",
        storeDir,
        json,
        action: "search",
        query,
        limit,
      };
    }

    if (action === "show") {
      const parsed = parseRequiredJid(tokens, "contacts show");
      if ("error" in parsed) {
        return parsed;
      }
      return {
        kind: "contacts",
        storeDir,
        json,
        action: "show",
        jid: parsed.jid,
      };
    }

    if (action === "alias") {
      const aliasAction = tokens.shift();
      if (aliasAction === "set") {
        let jid: string | undefined;
        let alias: string | undefined;
        while (tokens.length > 0) {
          const flag = tokens.shift()!;
          if (flag === "--jid") {
            jid = tokens.shift();
            if (!jid) {
              return { error: "Missing value for --jid" };
            }
            continue;
          }
          if (flag === "--alias") {
            alias = tokens.shift();
            if (!alias) {
              return { error: "Missing value for --alias" };
            }
            continue;
          }
          return { error: `Unknown contacts alias set flag: ${flag}` };
        }
        if (!jid) {
          return { error: "contacts alias set requires --jid" };
        }
        if (!alias) {
          return { error: "contacts alias set requires --alias" };
        }
        return {
          kind: "contacts",
          storeDir,
          json,
          action: "alias_set",
          jid,
          alias,
        };
      }
      if (aliasAction === "rm") {
        const parsed = parseRequiredJid(tokens, "contacts alias rm");
        if ("error" in parsed) {
          return parsed;
        }
        return {
          kind: "contacts",
          storeDir,
          json,
          action: "alias_rm",
          jid: parsed.jid,
        };
      }
      return { error: "contacts alias requires subcommand: set|rm" };
    }

    if (action === "tags") {
      const tagsAction = tokens.shift();
      const parsed = parseJidAndTag(
        tokens,
        `contacts tags ${tagsAction ?? ""}`.trim(),
      );
      if ("error" in parsed) {
        return parsed;
      }
      if (tagsAction === "add") {
        return {
          kind: "contacts",
          storeDir,
          json,
          action: "tags_add",
          jid: parsed.jid,
          tag: parsed.tag,
        };
      }
      if (tagsAction === "rm") {
        return {
          kind: "contacts",
          storeDir,
          json,
          action: "tags_rm",
          jid: parsed.jid,
          tag: parsed.tag,
        };
      }
      return { error: "contacts tags requires subcommand: add|rm" };
    }

    return {
      error: "contacts requires subcommand: list|search|show|alias|tags",
    };
  }

  if (command === "chats") {
    const action = tokens.shift();
    if (action === "list") {
      let query: string | undefined;
      let limit = 50;
      while (tokens.length > 0) {
        const flag = tokens.shift()!;
        if (flag === "--query") {
          query = tokens.shift();
          if (!query) {
            return { error: "Missing value for --query" };
          }
          continue;
        }
        if (flag === "--limit") {
          const value = tokens.shift();
          const numeric = Number(value);
          if (!value || !Number.isFinite(numeric) || numeric <= 0) {
            return { error: `Invalid --limit value: ${value ?? ""}` };
          }
          limit = Math.floor(numeric);
          continue;
        }
        return { error: `Unknown chats list flag: ${flag}` };
      }
      return {
        kind: "chats",
        storeDir,
        json,
        action: "list",
        query,
        limit,
      };
    }

    if (action === "show") {
      const parsed = parseRequiredJid(tokens, "chats show");
      if ("error" in parsed) {
        return parsed;
      }
      return {
        kind: "chats",
        storeDir,
        json,
        action: "show",
        jid: parsed.jid,
      };
    }

    return { error: "chats requires subcommand: list|show" };
  }

  if (command === "groups") {
    const action = tokens.shift();
    if (action === "list") {
      let query: string | undefined;
      let limit = 50;
      while (tokens.length > 0) {
        const flag = tokens.shift()!;
        if (flag === "--query") {
          query = tokens.shift();
          if (!query) {
            return { error: "Missing value for --query" };
          }
          continue;
        }
        if (flag === "--limit") {
          const value = tokens.shift();
          const numeric = Number(value);
          if (!value || !Number.isFinite(numeric) || numeric <= 0) {
            return { error: `Invalid --limit value: ${value ?? ""}` };
          }
          limit = Math.floor(numeric);
          continue;
        }
        return { error: `Unknown groups list flag: ${flag}` };
      }
      return {
        kind: "groups",
        storeDir,
        json,
        action: "list",
        query,
        limit,
      };
    }
    if (action === "info") {
      const parsed = parseRequiredJid(tokens, "groups info");
      if ("error" in parsed) {
        return parsed;
      }
      return {
        kind: "groups",
        storeDir,
        json,
        action: "info",
        jid: parsed.jid,
      };
    }
    return { error: "groups requires subcommand: list|info" };
  }

  if (command === "help" || command === "--help" || command === "-h") {
    return { kind: "help", storeDir, json };
  }

  return { error: `Unknown command: ${command}` };
}

function parseMessageFilters(tokens: string[]): MessageFilterArgs | ParseError {
  let limit = 50;
  let chat: string | undefined;
  let from: string | undefined;
  let before: number | undefined;
  let after: number | undefined;
  let type: MessageType | undefined;

  while (tokens.length > 0) {
    const flag = tokens.shift()!;

    if (flag === "--chat") {
      const value = tokens.shift();
      if (!value) {
        return { error: "Missing value for --chat" };
      }
      chat = value;
      continue;
    }

    if (flag === "--from") {
      const value = tokens.shift();
      if (!value) {
        return { error: "Missing value for --from" };
      }
      from = value;
      continue;
    }

    if (flag === "--limit") {
      const value = tokens.shift();
      if (!value) {
        return { error: "Missing value for --limit" };
      }
      const numeric = Number(value);
      if (!Number.isFinite(numeric) || numeric <= 0) {
        return { error: `Invalid --limit value: ${value}` };
      }
      limit = Math.floor(numeric);
      continue;
    }

    if (flag === "--before") {
      const value = tokens.shift();
      const numeric = Number(value);
      if (!value || !Number.isFinite(numeric)) {
        return { error: `Invalid --before value: ${value ?? ""}` };
      }
      before = numeric;
      continue;
    }

    if (flag === "--after") {
      const value = tokens.shift();
      const numeric = Number(value);
      if (!value || !Number.isFinite(numeric)) {
        return { error: `Invalid --after value: ${value ?? ""}` };
      }
      after = numeric;
      continue;
    }

    if (flag === "--type") {
      const value = tokens.shift();
      if (
        value !== "text" &&
        value !== "image" &&
        value !== "video" &&
        value !== "audio" &&
        value !== "document"
      ) {
        return { error: `Invalid --type value: ${value ?? ""}` };
      }
      type = value;
      continue;
    }

    return { error: `Unknown messages flag: ${flag}` };
  }

  return { chat, from, limit, before, after, type };
}

function parseRequiredJid(
  tokens: string[],
  command: string,
): { jid: string } | ParseError {
  let jid: string | undefined;
  while (tokens.length > 0) {
    const flag = tokens.shift()!;
    if (flag === "--jid") {
      jid = tokens.shift();
      if (!jid) {
        return { error: "Missing value for --jid" };
      }
      continue;
    }
    return { error: `Unknown ${command} flag: ${flag}` };
  }

  if (!jid) {
    return { error: `${command} requires --jid` };
  }

  return { jid };
}

function parseJidAndTag(
  tokens: string[],
  command: string,
): { jid: string; tag: string } | ParseError {
  let jid: string | undefined;
  let tag: string | undefined;
  while (tokens.length > 0) {
    const flag = tokens.shift()!;
    if (flag === "--jid") {
      jid = tokens.shift();
      if (!jid) {
        return { error: "Missing value for --jid" };
      }
      continue;
    }
    if (flag === "--tag") {
      tag = tokens.shift();
      if (!tag) {
        return { error: "Missing value for --tag" };
      }
      continue;
    }
    return { error: `Unknown ${command} flag: ${flag}` };
  }
  if (!jid) {
    return { error: `${command} requires --jid` };
  }
  if (!tag) {
    return { error: `${command} requires --tag` };
  }
  return { jid, tag };
}

function parseDuration(value: string): number | null {
  const match = value.match(/^(\d+)(ms|s|m|h)$/);
  if (!match) {
    return null;
  }

  const amount = Number(match[1]);
  const unit = match[2];

  if (!Number.isFinite(amount) || amount < 0) {
    return null;
  }

  if (unit === "ms") {
    return amount;
  }
  if (unit === "s") {
    return amount * 1000;
  }
  if (unit === "m") {
    return amount * 60_000;
  }
  return amount * 3_600_000;
}
