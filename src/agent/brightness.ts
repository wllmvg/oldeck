// The laptop screen's brightness, through WMI (external monitors don't answer it: the command fails).
import { spawn } from "node:child_process";

/** A level from 0 to 100, or a step up or down from the current one. */
export type BrightnessChange = { level: number } | { change: number };

/** Turns an untrusted message into a brightness change, or null. */
export function parseBrightness(msg: any): BrightnessChange | null {
  const ok = (v: unknown, min: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= 100;
  if (msg?.level !== undefined) return msg.change === undefined && ok(msg.level, 0) ? { level: msg.level } : null;
  return ok(msg?.change, -100) && msg.change !== 0 ? { change: msg.change } : null;
}

/** The PowerShell that applies it; only the checked integer reaches the script. */
export function brightnessScript(b: BrightnessChange): string {
  const target = "level" in b ? `${b.level}` : `(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness + (${b.change})`;
  return `$v = [Math]::Max(0, [Math]::Min(100, ${target}))
foreach ($m in Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop) { Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]1; Brightness = [byte]$v } -ErrorAction Stop | Out-Null }`;
}

export function setBrightness(b: BrightnessChange): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", brightnessScript(b)], { stdio: "ignore", windowsHide: true });
    p.on("error", reject);
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error("no-brightness"))));
  });
}
