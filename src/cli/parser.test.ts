import { describe, expect, test } from "bun:test";
import { parseCliArgs } from "./parser";

describe("cli parser", () => {
  test("parses messages list command", () => {
    const parsed = parseCliArgs([
      "--store",
      "/tmp/wacli-p",
      "messages",
      "list",
      "--limit",
      "5",
    ]);

    if ("error" in parsed) {
      throw new Error(parsed.error);
    }

    expect(parsed.kind).toBe("messages");
    if (parsed.kind !== "messages") {
      return;
    }
    expect(parsed.action).toBe("list");
    if (parsed.action !== "list") {
      return;
    }
    expect(parsed.limit).toBe(5);
  });

  test("parses messages search command", () => {
    const parsed = parseCliArgs([
      "messages",
      "search",
      "hello",
      "--chat",
      "1@s.whatsapp.net",
    ]);

    if ("error" in parsed) {
      throw new Error(parsed.error);
    }

    expect(parsed.kind).toBe("messages");
    if (parsed.kind !== "messages") {
      return;
    }
    expect(parsed.action).toBe("search");
    if (parsed.action !== "search") {
      return;
    }
    expect(parsed.query).toBe("hello");
    expect(parsed.chat).toBe("1@s.whatsapp.net");
  });

  test("parses send text command", () => {
    const parsed = parseCliArgs([
      "send",
      "text",
      "--to",
      "628123456",
      "--message",
      "halo",
    ]);

    if ("error" in parsed) {
      throw new Error(parsed.error);
    }

    expect(parsed.kind).toBe("send");
    if (parsed.kind !== "send") {
      return;
    }
    expect(parsed.action).toBe("text");
    expect(parsed.to).toBe("628123456");
    expect(parsed.message).toBe("halo");
  });

  test("parses messages show command", () => {
    const parsed = parseCliArgs([
      "messages",
      "show",
      "--chat",
      "1@s.whatsapp.net",
      "--id",
      "abc123",
    ]);

    if ("error" in parsed) {
      throw new Error(parsed.error);
    }

    expect(parsed.kind).toBe("messages");
    if (parsed.kind !== "messages") {
      return;
    }
    expect(parsed.action).toBe("show");
    if (parsed.action !== "show") {
      return;
    }
    expect(parsed.chat).toBe("1@s.whatsapp.net");
    expect(parsed.id).toBe("abc123");
  });

  test("parses messages context command", () => {
    const parsed = parseCliArgs([
      "messages",
      "context",
      "--chat",
      "1@s.whatsapp.net",
      "--id",
      "abc123",
      "--before",
      "2",
      "--after",
      "3",
    ]);

    if ("error" in parsed) {
      throw new Error(parsed.error);
    }

    expect(parsed.kind).toBe("messages");
    if (parsed.kind !== "messages") {
      return;
    }
    expect(parsed.action).toBe("context");
    if (parsed.action !== "context") {
      return;
    }
    expect(parsed.chat).toBe("1@s.whatsapp.net");
    expect(parsed.id).toBe("abc123");
    expect(parsed.before).toBe(2);
    expect(parsed.after).toBe(3);
  });

  test("parses messages export command", () => {
    const parsed = parseCliArgs([
      "messages",
      "export",
      "--format",
      "csv",
      "--output",
      "/tmp/out.csv",
      "--query",
      "invoice",
      "--chat",
      "1@s.whatsapp.net",
      "--limit",
      "20",
    ]);

    if ("error" in parsed) {
      throw new Error(parsed.error);
    }

    expect(parsed.kind).toBe("messages");
    if (parsed.kind !== "messages") {
      return;
    }
    expect(parsed.action).toBe("export");
    if (parsed.action !== "export") {
      return;
    }
    expect(parsed.format).toBe("csv");
    expect(parsed.output).toBe("/tmp/out.csv");
    expect(parsed.query).toBe("invoice");
    expect(parsed.chat).toBe("1@s.whatsapp.net");
    expect(parsed.limit).toBe(20);
  });

  test("parses global --help", () => {
    const parsed = parseCliArgs(["--help"]);
    if ("error" in parsed) {
      throw new Error(parsed.error);
    }
    expect(parsed.kind).toBe("help");
  });

  test("parses global --version", () => {
    const parsed = parseCliArgs(["--version"]);
    if ("error" in parsed) {
      throw new Error(parsed.error);
    }
    expect(parsed.kind).toBe("version");
  });

  test("parses contacts alias set command", () => {
    const parsed = parseCliArgs([
      "contacts",
      "alias",
      "set",
      "--jid",
      "1@s.whatsapp.net",
      "--alias",
      "Budi",
    ]);
    if ("error" in parsed) {
      throw new Error(parsed.error);
    }
    expect(parsed.kind).toBe("contacts");
    if (parsed.kind !== "contacts") {
      return;
    }
    expect(parsed.action).toBe("alias_set");
    if (parsed.action !== "alias_set") {
      return;
    }
    expect(parsed.jid).toBe("1@s.whatsapp.net");
    expect(parsed.alias).toBe("Budi");
  });

  test("parses contacts list command", () => {
    const parsed = parseCliArgs(["contacts", "list", "--limit", "10"]);
    if ("error" in parsed) {
      throw new Error(parsed.error);
    }
    expect(parsed.kind).toBe("contacts");
    if (parsed.kind !== "contacts") {
      return;
    }
    expect(parsed.action).toBe("list");
    if (parsed.action !== "list") {
      return;
    }
    expect(parsed.limit).toBe(10);
  });

  test("parses chats list command", () => {
    const parsed = parseCliArgs([
      "chats",
      "list",
      "--query",
      "tim",
      "--limit",
      "15",
    ]);
    if ("error" in parsed) {
      throw new Error(parsed.error);
    }
    expect(parsed.kind).toBe("chats");
    if (parsed.kind !== "chats") {
      return;
    }
    expect(parsed.action).toBe("list");
    if (parsed.action !== "list") {
      return;
    }
    expect(parsed.query).toBe("tim");
    expect(parsed.limit).toBe(15);
  });

  test("parses groups info command", () => {
    const parsed = parseCliArgs(["groups", "info", "--jid", "123456@g.us"]);
    if ("error" in parsed) {
      throw new Error(parsed.error);
    }
    expect(parsed.kind).toBe("groups");
    if (parsed.kind !== "groups") {
      return;
    }
    expect(parsed.action).toBe("info");
    if (parsed.action !== "info") {
      return;
    }
    expect(parsed.jid).toBe("123456@g.us");
  });
});
