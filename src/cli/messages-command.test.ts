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
});
