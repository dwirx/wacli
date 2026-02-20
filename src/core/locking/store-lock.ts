import { readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

export type LockHolder = {
  pid: number;
  startedAt: string;
  command: string;
};

export type StoreLock = {
  holder: LockHolder;
  lockPath: string;
  release: () => Promise<void>;
};

export class StoreLockedError extends Error {
  holder: LockHolder | null;

  constructor(storeDir: string, holder: LockHolder | null) {
    const holderText = holder
      ? `PID ${holder.pid}, started at ${holder.startedAt}`
      : "unknown holder";
    super(`Store is already locked (${holderText}). Store: ${storeDir}`);
    this.name = "StoreLockedError";
    this.holder = holder;
  }
}

export async function acquireStoreLock(storeDir: string): Promise<StoreLock> {
  const lockPath = join(storeDir, "LOCK");
  const holder: LockHolder = {
    pid: process.pid,
    startedAt: new Date().toISOString(),
    command: process.argv.join(" "),
  };

  try {
    await writeFile(lockPath, JSON.stringify(holder, null, 2), {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    });
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code !== "EEXIST") {
      throw error;
    }

    throw new StoreLockedError(storeDir, await readExistingHolder(lockPath));
  }

  return {
    holder,
    lockPath,
    release: async () => {
      try {
        await unlink(lockPath);
      } catch (error) {
        const err = error as NodeJS.ErrnoException;
        if (err.code !== "ENOENT") {
          throw error;
        }
      }
    },
  };
}

async function readExistingHolder(
  lockPath: string,
): Promise<LockHolder | null> {
  try {
    const content = await readFile(lockPath, "utf8");
    const parsed = JSON.parse(content) as Partial<LockHolder>;
    if (
      typeof parsed.pid === "number" &&
      typeof parsed.startedAt === "string" &&
      typeof parsed.command === "string"
    ) {
      return {
        pid: parsed.pid,
        startedAt: parsed.startedAt,
        command: parsed.command,
      };
    }
  } catch {
    return null;
  }

  return null;
}
