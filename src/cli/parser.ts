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
      kind: "send";
      storeDir: string;
      json: boolean;
      action: "text";
      to: string;
      message: string;
    }
  | {
      kind: "help";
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

    return { error: "messages requires subcommand: list|search" };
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
