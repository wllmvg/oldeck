import { spawn } from "node:child_process";
import { mediaKey, parseCombo } from "./keys";
import type { Action, AppVolumeChange, Step } from "./layout";

/** What actions need from Windows beyond `start` (the helper process, or a fake in tests). */
export interface Input {
  keys(vks: number[]): Promise<void>;
  text(text: string): Promise<void>;
  appVolume(app: string, change: AppVolumeChange): Promise<void>;
}

/** Opens an app, file, URL or URI with Windows `start`. */
export function openTarget(target: string, minimized = false): Promise<void> {
  return new Promise((resolve, reject) => {
    // Inside the quotes cmd keeps & | < > literal; validateLayout refuses double quotes in targets.
    // shortcut: cmd still expands %NAME% inside quotes, so a URL like ?a=%PATH% gets mangled; switch to ShellExecute via the helper if that ever bites.
    const p = spawn("cmd.exe", ["/d", "/s", "/c", `"start "" ${minimized ? "/min " : ""}"${target}""`], {
      windowsVerbatimArguments: true,
      windowsHide: true,
      stdio: "ignore",
    });
    p.on("error", reject);
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`start exited with code ${code}`))));
  });
}

/** Runs an action that validateLayout already accepted. */
export async function runAction(a: Action | Step, input: Input, open = openTarget): Promise<void> {
  switch (a.type) {
    case "open":
      return open(a.target);
    case "keys":
      return input.keys(parseCombo(a.keys)!);
    case "text":
      return input.text(a.text);
    case "media":
      return input.keys([mediaKey(a.command)]);
    case "appvolume":
      return input.appVolume(a.app, a.change);
    case "delay":
      return void (await Bun.sleep(a.ms));
    case "macro":
      for (const step of a.steps) await runAction(step, input, open);
  }
}
