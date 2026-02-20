import { chmod, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export const DEFAULT_STORE_DIR = "~/.wacli";

export function resolveStoreDir(storeDir?: string): string {
  const raw = storeDir?.trim() ? storeDir : DEFAULT_STORE_DIR;
  return expandHome(raw);
}

export function authInfoPath(storeDir: string): string {
  return join(storeDir, "auth_info");
}

export function databasePath(storeDir: string): string {
  return join(storeDir, "wacli.db");
}

export function mediaPath(storeDir: string): string {
  return join(storeDir, "media");
}

export async function ensureStoreLayout(storeDir: string): Promise<void> {
  await mkdir(storeDir, { recursive: true, mode: 0o700 });
  await safeChmod(storeDir, 0o700);

  const dirs = [authInfoPath(storeDir), mediaPath(storeDir)];
  for (const dir of dirs) {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await safeChmod(dir, 0o700);
  }
}

function expandHome(pathValue: string): string {
  if (!pathValue.startsWith("~")) {
    return pathValue;
  }

  if (pathValue === "~") {
    return homedir();
  }

  if (pathValue.startsWith("~/")) {
    return join(homedir(), pathValue.slice(2));
  }

  return pathValue;
}

async function safeChmod(pathValue: string, mode: number): Promise<void> {
  try {
    await chmod(pathValue, mode);
  } catch {
    // chmod might fail on some filesystems; best effort only.
  }
}
