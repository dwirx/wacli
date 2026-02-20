import { openDatabase } from "../../infra/db/database";
import { runBaileysAuth } from "./baileys-auth";
import {
  clearAuthState,
  ensureAuthDirectory,
  getAuthStatus,
  type AuthStatus,
} from "./session";

export type AuthOptions = {
  storeDir: string;
  follow: boolean;
  idleExitMs: number;
};

export type AuthResult = {
  phase: "authenticated";
};

export interface AuthAdapter {
  authenticate: (storeDir: string) => Promise<void>;
}

class BaileysAuthAdapter implements AuthAdapter {
  async authenticate(storeDir: string): Promise<void> {
    await runBaileysAuth(storeDir);
  }
}

export interface AuthService {
  status: (storeDir: string) => Promise<AuthStatus>;
  auth: (options: AuthOptions) => Promise<AuthResult>;
  logout: (storeDir: string) => Promise<void>;
}

export class DefaultAuthService implements AuthService {
  constructor(
    private readonly adapter: AuthAdapter = new BaileysAuthAdapter(),
  ) {}

  async status(storeDir: string): Promise<AuthStatus> {
    return getAuthStatus(storeDir);
  }

  async auth(options: AuthOptions): Promise<AuthResult> {
    await ensureAuthDirectory(options.storeDir);

    const db = openDatabase(options.storeDir);
    db.close(false);

    await this.adapter.authenticate(options.storeDir);

    if (!options.follow && options.idleExitMs > 0) {
      await Bun.sleep(options.idleExitMs);
    }

    return { phase: "authenticated" };
  }

  async logout(storeDir: string): Promise<void> {
    await clearAuthState(storeDir);
  }
}
