import { access, mkdir, readFile, rm } from "node:fs/promises";
import { constants } from "node:fs";
import { join } from "node:path";

export type AuthStatus = {
  authenticated: boolean;
  credsPath: string;
};

export function authInfoDir(storeDir: string): string {
  return join(storeDir, "auth_info");
}

export function credsPath(storeDir: string): string {
  return join(authInfoDir(storeDir), "creds.json");
}

export async function ensureAuthDirectory(storeDir: string): Promise<void> {
  await mkdir(authInfoDir(storeDir), { recursive: true, mode: 0o700 });
}

export async function getAuthStatus(storeDir: string): Promise<AuthStatus> {
  const targetCredsPath = credsPath(storeDir);

  if (!(await pathExists(targetCredsPath))) {
    return {
      authenticated: false,
      credsPath: targetCredsPath,
    };
  }

  return {
    authenticated: await isRegisteredCreds(targetCredsPath),
    credsPath: targetCredsPath,
  };
}

export async function clearAuthState(storeDir: string): Promise<void> {
  await rm(authInfoDir(storeDir), { recursive: true, force: true });
}

async function pathExists(pathValue: string): Promise<boolean> {
  try {
    await access(pathValue, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function isRegisteredCreds(pathValue: string): Promise<boolean> {
  try {
    const raw = await readFile(pathValue, "utf8");
    const parsed = JSON.parse(raw) as {
      registered?: unknown;
      me?: { id?: unknown };
      account?: { details?: unknown; accountSignatureKey?: unknown };
      advSecretKey?: unknown;
    };

    if (parsed.registered === true) {
      return true;
    }

    const hasIdentity = typeof parsed.me?.id === "string";
    const hasAccount =
      typeof parsed.account?.details === "string" &&
      typeof parsed.account?.accountSignatureKey === "string";
    const hasSecret = typeof parsed.advSecretKey === "string";

    return hasIdentity && hasAccount && hasSecret;
  } catch {
    return false;
  }
}
