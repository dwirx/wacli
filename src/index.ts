import { runCli } from "./cli/app";

export { runCli };

if (import.meta.main) {
  const result = await runCli(process.argv.slice(2));
  if (result.error) {
    process.exitCode = result.exitCode;
  }

  const wantsJson = process.argv.includes("--json");
  if (wantsJson) {
    const payload = {
      success: result.exitCode === 0,
      data: result.data ?? null,
      error: result.error ?? null,
    };
    await Bun.write(Bun.stdout, `${JSON.stringify(payload)}\n`);
  }
}
