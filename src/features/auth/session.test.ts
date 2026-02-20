import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { authInfoDir, credsPath, getAuthStatus } from "./session";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe("auth session status", () => {
  test("returns unauthenticated when creds.json is missing", async () => {
    const storeDir = await mkdtemp(join(tmpdir(), "wacli-auth-test-"));
    tempDirs.push(storeDir);

    const status = await getAuthStatus(storeDir);

    expect(status.authenticated).toBe(false);
    expect(status.credsPath).toBe(credsPath(storeDir));
  });

  test("returns unauthenticated when creds exists but not registered", async () => {
    const storeDir = await mkdtemp(join(tmpdir(), "wacli-auth-test-"));
    tempDirs.push(storeDir);
    await Bun.write(join(authInfoDir(storeDir), "placeholder"), "");
    await writeFile(credsPath(storeDir), "{}", "utf8");

    const status = await getAuthStatus(storeDir);

    expect(status.authenticated).toBe(false);
  });

  test("returns authenticated when creds.registered is true", async () => {
    const storeDir = await mkdtemp(join(tmpdir(), "wacli-auth-test-"));
    tempDirs.push(storeDir);
    await Bun.write(join(authInfoDir(storeDir), "placeholder"), "");
    await writeFile(credsPath(storeDir), '{ "registered": true }', "utf8");

    const status = await getAuthStatus(storeDir);

    expect(status.authenticated).toBe(true);
  });

  test("returns authenticated for baileys v7 creds with me/account even when registered is false", async () => {
    const storeDir = await mkdtemp(join(tmpdir(), "wacli-auth-test-"));
    tempDirs.push(storeDir);
    await Bun.write(join(authInfoDir(storeDir), "placeholder"), "");
    await writeFile(
      credsPath(storeDir),
      JSON.stringify({
        registered: false,
        advSecretKey: "secret",
        me: { id: "6281:1@s.whatsapp.net" },
        account: {
          details: "details",
          accountSignatureKey: "sig",
        },
      }),
      "utf8",
    );

    const status = await getAuthStatus(storeDir);

    expect(status.authenticated).toBe(true);
  });
});
