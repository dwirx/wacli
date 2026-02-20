import { describe, expect, test } from "bun:test";
import { DefaultAuthService, type AuthAdapter } from "./auth-service";

describe("auth service", () => {
  test("delegates to adapter and returns authenticated phase", async () => {
    const calls: string[] = [];
    const adapter: AuthAdapter = {
      authenticate: async (storeDir) => {
        calls.push(storeDir);
      },
    };

    const service = new DefaultAuthService(adapter);
    const result = await service.auth({
      storeDir: "/tmp/wacli-auth-service",
      follow: true,
      idleExitMs: 0,
    });

    expect(result.phase).toBe("authenticated");
    expect(calls).toEqual(["/tmp/wacli-auth-service"]);
  });
});
