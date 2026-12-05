import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { claudeDir } from "./claude";

const SCRIPT = join(import.meta.dir, "claude-hook.ts").replaceAll("\\", "/");
const ours = (h: any) => Array.isArray(h?.args) && h.args.some((a: unknown) => typeof a === "string" && a.endsWith("claude-hook.ts"));

/** Adds or removes oldeck's hooks in ~/.claude/settings.json, keeping everything else there: PermissionRequest (the phone
 * answers prompts) and Stop (the phone can tell you Claude finished). */
export function withHook(settings: any, on: boolean): any {
  const s = { ...settings, hooks: { ...settings.hooks } };
  // exec form: no shell in between, so the paths need no quoting in bash or PowerShell
  const hook = (timeout: number) => ({ type: "command", command: process.execPath.replaceAll("\\", "/"), args: [SCRIPT], timeout });
  const mine = { PermissionRequest: { matcher: "*", hooks: [hook(180)] }, Stop: { hooks: [hook(15)] } };
  for (const [event, group] of Object.entries(mine)) {
    const groups = (Array.isArray(s.hooks[event]) ? s.hooks[event] : [])
      .map((g: any) => ({ ...g, hooks: (g.hooks ?? []).filter((h: any) => !ours(h)) }))
      .filter((g: any) => g.hooks.length > 0);
    if (on) groups.push(group);
    if (groups.length) s.hooks[event] = groups;
    else delete s.hooks[event];
  }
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
