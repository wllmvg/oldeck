// Which screen shows the image: the PC's own (monitor 1), the TV (monitor 2), both extended, or both the same.
import { spawn } from "node:child_process";

export const DISPLAY_MODES = { pc: "/internal", tv: "/external", extend: "/extend", duplicate: "/clone" } as const;
export type DisplayMode = keyof typeof DISPLAY_MODES;
export const isDisplayMode = (v: unknown): v is DisplayMode => typeof v === "string" && Object.hasOwn(DISPLAY_MODES, v);

/** Windows' own projection switch, the same as Win+P. */
export function setDisplay(mode: DisplayMode): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn("DisplaySwitch.exe", [DISPLAY_MODES[mode]], { stdio: "ignore", windowsHide: true });
    p.on("error", reject);
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error("no-display"))));
  });
}
