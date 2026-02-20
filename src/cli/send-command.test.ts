import { describe, expect, test } from "bun:test";
import { runCli } from "./app";

describe("send command", () => {
  test("runs send text", async () => {
    const output: string[] = [];
    const sent: Array<{ to: string; message: string }> = [];

    const result = await runCli(
      [
        "--store",
        "/tmp/wacli-send-cli",
        "send",
        "text",
        "--to",
        "628123456789",
        "--message",
        "halo",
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
            output: "/tmp/x.json",
            count: 0,
          }),
        },
        send: {
          sendText: async (options) => {
            sent.push({ to: options.to, message: options.message });
            return {
              toJid: "628123456789@s.whatsapp.net",
              messageId: "id-1",
            };
          },
        },
        output: {
          info: (line) => output.push(line),
          error: () => undefined,
        },
      },
    );

    expect(result.exitCode).toBe(0);
    expect(sent).toEqual([{ to: "628123456789", message: "halo" }]);
    expect(output.join("\n")).toContain("Message sent");
  });
});
