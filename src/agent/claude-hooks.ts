import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { claudeDir } from "./claude";

const SCRIPT = join(import.meta.dir, "claude-hook.ts").replaceAll("\\", "/");
const ours = (h: any) => Array.isArray(h?.args) && h.args.some((a: unknown) => typeof a === "string" && a.endsWith("claude-hook.ts"));

/** Adds or removes oldeck's PermissionRequest hook in ~/.claude/settings.json, keeping everything else there. */
export function withHook(settings: any, on: boolean): any {
  const s = { ...settings, hooks: { ...settings.hooks } };
  const groups = (Array.isArray(s.hooks.PermissionRequest) ? s.hooks.PermissionRequest : [])
    .map((g: any) => ({ ...g, hooks: (g.hooks ?? []).filter((h: any) => !ours(h)) }))
    .filter((g: any) => g.hooks.length > 0);
  // exec form: no shell in between, so the paths need no quoting in bash or PowerShell
  if (on) groups.push({ matcher: "*", hooks: [{ type: "command", command: process.execPath.replaceAll("\\", "/"), args: [SCRIPT], timeout: 180 }] });
  if (groups.length) s.hooks.PermissionRequest = groups;
  else delete s.hooks.PermissionRequest;
  if (!Object.keys(s.hooks).length) delete s.hooks;
  return s;
}

export async function setClaudeHooks(on: boolean): Promise<string> {
  const path = join(claudeDir(), "settings.json");
  let text = "{}";
  try {
    text = await readFile(path, "utf8");
    await copyFile(path, `${path}.oldeck-backup`);
  } catch (e: any) {
    if (e?.code !== "ENOENT") throw e;
  }
  const settings = JSON.parse(text); // a broken file stops here instead of being overwritten
  await mkdir(claudeDir(), { recursive: true });
  await writeFile(path, JSON.stringify(withHook(settings, on), null, 2) + "\n");
  return path;
}
