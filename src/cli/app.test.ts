import { describe, expect, test } from "bun:test";
import { runCli } from "./app";

describe("cli command routing", () => {
  test("sync fails with clear message when not authenticated", async () => {
    const result = await runCli(["--store", "/tmp/wacli-test-sync", "sync"], {
      auth: {
        status: async () => ({
          authenticated: false,
          credsPath: "/tmp/no-session/creds.json",
        }),
        auth: async () => ({ phase: "authenticated" }),
        logout: async () => undefined,
      },
      sync: {
        run: async () => undefined,
      },
      output: {
        info: () => undefined,
        error: () => undefined,
      },
    });

    expect(result.exitCode).toBe(1);
    expect(result.error).toContain("run `wacli auth`");
  });

  test("auth status returns success and state", async () => {
    const messages: string[] = [];
    const result = await runCli(
      ["--store", "/tmp/wacli-test-auth", "auth", "status"],
      {
        auth: {
          status: async () => ({
            authenticated: true,
            credsPath: "/tmp/.wacli/auth_info/creds.json",
          }),
          auth: async () => ({ phase: "authenticated" }),
          logout: async () => undefined,
        },
        sync: {
          run: async () => undefined,
        },
        output: {
          info: (message) => {
            messages.push(message);
          },
          error: () => undefined,
        },
      },
    );

    expect(result.exitCode).toBe(0);
    expect(messages.join("\n")).toContain("authenticated");
  });
});
