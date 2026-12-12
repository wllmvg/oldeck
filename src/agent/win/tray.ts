import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "../config";
import script from "./tray.ps1" with { type: "text" };

/** oldeck's icon in the notification area, so a run with no window still shows it is on and where. */
export function startTray(port: number, phoneUrl: string, spanish: boolean) {
  const dir = dataDir();
  mkdirSync(dir, { recursive: true });
  const path = join(dir, "tray.ps1");
  writeFileSync(path, "﻿" + script); // the BOM makes Windows PowerShell 5.1 read it as UTF-8
  const local = `http://localhost:${port}`;
  const tip = `oldeck · ${phoneUrl.replace(/^https?:\/\//, "")}`;
  const [qr, edit, quit] = spanish ? ["Conectar el teléfono (QR)", "Abrir el editor", "Cerrar oldeck"] : ["Connect the phone (QR)", "Open the editor", "Quit oldeck"];
  const proc = Bun.spawn(
    ["powershell.exe", "-STA", "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path, "-Owner", String(process.pid), "-Tip", tip, "-Pair", `${local}/pair`, "-Edit", `${local}/edit`, "-OpenQr", qr, "-OpenEdit", edit, "-Quit", quit],
    { stdout: "ignore", stderr: "ignore", windowsHide: true },
  );
  process.on("exit", () => proc.kill());
}
