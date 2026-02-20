import { describe, expect, test } from "bun:test";
import { runCli } from "./app";

describe("messages command", () => {
  test("runs messages list", async () => {
    const output: string[] = [];
    const result = await runCli(
      ["--store", "/tmp/wacli-msg-cli", "messages", "list"],
      {
        auth: {
          status: async () => ({ authenticated: true, credsPath: "/tmp/x" }),
          auth: async () => ({ phase: "authenticated" }),
          logout: async () => undefined,
        },
        sync: { run: async () => undefined },
        messages: {
          list: async () => [
            {
              chatJid: "1@s.whatsapp.net",
              msgId: "abc",
              senderJid: "1@s.whatsapp.net",
              ts: 123,
              fromMe: false,
              text: "hello",
              mediaType: null,
              snippet: null,
            },
          ],
          search: async () => ({ mode: "fts", warning: null, items: [] }),
          show: async () => null,
          context: async () => null,
          export: async () => ({
            format: "json",
            output: "/tmp/x.json",
            count: 0,
          }),
        },
        output: {
          info: (line) => output.push(line),
          error: () => undefined,
        },
      },
    );

    expect(result.exitCode).toBe(0);
    expect(output.join("\n")).toContain("chat_jid");
  });

  test("runs messages show", async () => {
    const output: string[] = [];
    const result = await runCli(
      [
        "--store",
        "/tmp/wacli-msg-cli",
        "messages",
        "show",
        "--chat",
        "1@s.whatsapp.net",
        "--id",
        "abc",
      ],
      {
        auth: {
          status: async () => ({ authenticated: true, credsPath: "/tmp/x" }),
          auth: async () => ({ phase: "authenticated" }),
          logout: async () => undefined,
        },
        sync: { run: async () => undefined },
        messages: {
          list: async () => [],
          search: async () => ({ mode: "fts", warning: null, items: [] }),
          show: async () => ({
            chatJid: "1@s.whatsapp.net",
            msgId: "abc",
            senderJid: "1@s.whatsapp.net",
            ts: 123,
            fromMe: false,
            text: "hello",
            mediaType: null,
            snippet: null,
          }),
          context: async () => null,
          export: async () => ({
            format: "json",
            output: "/tmp/x.json",
            count: 0,
          }),
        },
        output: {
          info: (line) => output.push(line),
          error: () => undefined,
        },
      },
    );

    expect(result.exitCode).toBe(0);
    expect(output.join("\n")).toContain("abc");
  });

  test("runs messages export", async () => {
    const output: string[] = [];
    const result = await runCli(
      [
        "--store",
        "/tmp/wacli-msg-cli",
        "messages",
        "export",
        "--format",
        "json",
        "--output",
        "/tmp/messages.json",
        "--query",
        "hello",
        "--limit",
        "10",
      ],
      {
        auth: {
          status: async () => ({ authenticated: true, credsPath: "/tmp/x" }),
          auth: async () => ({ phase: "authenticated" }),
          logout: async () => undefined,
        },
        sync: { run: async () => undefined },
        messages: {
          list: async () => [],
          search: async () => ({ mode: "fts", warning: null, items: [] }),
          show: async () => null,
          context: async () => null,
          export: async () => ({
            format: "json",
            output: "/tmp/messages.json",
            count: 1,
          }),
        },
        output: {
          info: (line) => output.push(line),
          error: () => undefined,
        },
      },
    );

    expect(result.exitCode).toBe(0);
    expect(output.join("\n")).toContain("Exported 1 messages");
  });
});
