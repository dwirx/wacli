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
});
