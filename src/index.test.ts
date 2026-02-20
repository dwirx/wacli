import { describe, expect, test } from "bun:test";
import { runCli } from "./index";

describe("wacli entry", () => {
  test("returns help when command is empty", async () => {
    const logs: string[] = [];
    const result = await runCli(["--store", "/tmp/wacli-test-help"], {
      output: {
        info: (line) => {
          logs.push(line);
        },
        error: () => undefined,
      },
    });

    expect(result.exitCode).toBe(0);
    expect(logs.join("\n")).toContain("Usage:");
  });
});
