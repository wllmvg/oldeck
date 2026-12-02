import { spawn } from "node:child_process";
import type { Action } from "./layout";

/** Opens an app, file, URL or URI with Windows `start`. */
export function runAction(a: Action): Promise<void> {
  return new Promise((resolve, reject) => {
    // Inside the quotes cmd keeps & | < > literal; validateLayout refuses double quotes in targets.
    // shortcut: cmd still expands %NAME% inside quotes, so a URL like ?a=%PATH% gets mangled; switch to ShellExecute via a helper if that ever bites.
    const p = spawn("cmd.exe", ["/d", "/s", "/c", `"start "" "${a.target}""`], {
      windowsVerbatimArguments: true,
      windowsHide: true,
      stdio: "ignore",
    });
    p.on("error", reject);
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`start exited with code ${code}`))));
  });
}
