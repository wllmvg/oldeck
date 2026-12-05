// Claude Code runs this on every permission prompt and when it stops (see `bun run claude-hooks:on`).
// It hands the prompt to the oldeck agent and prints the phone's answer; printing nothing lets Claude Code ask on the PC.
// A stop only tells the agent, which answers at once with nothing to print.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { WAIT_MS } from "./asks";
import { dataDir, readJson } from "./config";

try {
  const input = await Bun.stdin.text();
  const token = (await readFile(join(dataDir(), "hook-token"), "utf8")).trim();
  const { port = 7420 } = await readJson<{ port?: number }>("settings.json", {});
  const r = await fetch(`http://127.0.0.1:${port}/api/claude/hook`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-oldeck-token": token },
    body: input,
    signal: AbortSignal.timeout(WAIT_MS + 10_000),
  });
  const { decision } = (await r.json()) as { decision?: unknown };
  if (decision) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PermissionRequest", decision } }));
} catch {
  // agent not running or no answer: Claude Code asks on the PC as usual
}
