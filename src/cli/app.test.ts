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
      messages: {
        list: async () => [],
        search: async () => ({ mode: "fts", warning: null, items: [] }),
        show: async () => null,
        context: async () => null,
        export: async () => ({
          format: "json",
          output: "/tmp/x.json",
          count: 0,
        }),
      },
      send: {
        sendText: async () => ({
          toJid: "x@s.whatsapp.net",
          messageId: "id",
        }),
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
        messages: {
          list: async () => [],
          search: async () => ({ mode: "fts", warning: null, items: [] }),
          show: async () => null,
          context: async () => null,
          export: async () => ({
            format: "json",
            output: "/tmp/x.json",
            count: 0,
          }),
        },
        send: {
          sendText: async () => ({
            toJid: "x@s.whatsapp.net",
            messageId: "id",
          }),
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

  test("doctor --connect fails when not authenticated", async () => {
    const result = await runCli(
      ["--store", "/tmp/wacli-test-doctor", "doctor", "--connect"],
      {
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
        messages: {
          list: async () => [],
          search: async () => ({ mode: "fts", warning: null, items: [] }),
          show: async () => null,
          context: async () => null,
          export: async () => ({
            format: "json",
            output: "/tmp/x.json",
            count: 0,
          }),
        },
        send: {
          sendText: async () => ({
            toJid: "x@s.whatsapp.net",
            messageId: "id",
          }),
        },
        output: {
          info: () => undefined,
          error: () => undefined,
        },
      },
    );

    expect(result.exitCode).toBe(1);
    const payload = result.data as {
      connectivity: "ok" | "skipped" | "failed";
      connectivityError: string | null;
    };
    expect(payload.connectivity).toBe("failed");
    expect(payload.connectivityError).toContain("run `wacli auth`");
  });
});
