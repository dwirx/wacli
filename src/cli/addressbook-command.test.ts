import { describe, expect, test } from "bun:test";
import { runCli } from "./app";

describe("contacts/chats/groups command", () => {
  test("runs contacts list", async () => {
    const output: string[] = [];
    const result = await runCli(
      ["--store", "/tmp/wacli-ab", "contacts", "list"],
      {
        contacts: {
          search: async () => [
            {
              jid: "1@s.whatsapp.net",
              alias: "Budi",
              fullName: "Budi Santoso",
              pushName: null,
              businessName: null,
              phone: "62812",
              notes: null,
              tags: ["vip"],
            },
          ],
          show: async () => null,
          setAlias: async () => undefined,
          removeAlias: async () => undefined,
          addTag: async () => [],
          removeTag: async () => [],
        },
        output: {
          info: (line) => output.push(line),
          error: () => undefined,
        },
      },
    );

    expect(result.exitCode).toBe(0);
    expect(output.join("\n")).toContain("Budi");
  });

  test("runs contacts search", async () => {
    const output: string[] = [];
    const result = await runCli(
      ["--store", "/tmp/wacli-ab", "contacts", "search", "budi"],
      {
        contacts: {
          search: async () => [
            {
              jid: "1@s.whatsapp.net",
              alias: "Budi",
              fullName: "Budi Santoso",
              pushName: null,
              businessName: null,
              phone: "62812",
              notes: null,
              tags: ["vip"],
            },
          ],
          show: async () => null,
          setAlias: async () => undefined,
          removeAlias: async () => undefined,
          addTag: async () => [],
          removeTag: async () => [],
        },
        output: {
          info: (line) => output.push(line),
          error: () => undefined,
        },
      },
    );

    expect(result.exitCode).toBe(0);
    expect(output.join("\n")).toContain("Budi");
  });

  test("runs chats list", async () => {
    const output: string[] = [];
    const result = await runCli(["--store", "/tmp/wacli-ab", "chats", "list"], {
      chats: {
        list: async () => [
          {
            jid: "1@s.whatsapp.net",
            name: "Budi",
            kind: "dm",
            lastMessageTs: 123,
          },
        ],
        show: async () => null,
      },
      output: {
        info: (line) => output.push(line),
        error: () => undefined,
      },
    });

    expect(result.exitCode).toBe(0);
    expect(output.join("\n")).toContain("1@s.whatsapp.net");
  });

  test("runs groups info", async () => {
    const output: string[] = [];
    const result = await runCli(
      ["--store", "/tmp/wacli-ab", "groups", "info", "--jid", "123@g.us"],
      {
        groups: {
          list: async () => [],
          info: async () => ({
            jid: "123@g.us",
            name: "Keluarga",
            ownerJid: "1@s.whatsapp.net",
            createdTs: 100,
          }),
        },
        output: {
          info: (line) => output.push(line),
          error: () => undefined,
        },
      },
    );

    expect(result.exitCode).toBe(0);
    expect(output.join("\n")).toContain("Keluarga");
  });
});
