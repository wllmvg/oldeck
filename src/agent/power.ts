// Turning the PC off, to sleep or to hibernate when the Alexa skill asks (it confirms with Willy first).
import { spawn } from "node:child_process";

export const POWER = ["shutdown", "sleep", "hibernate", "cancel"] as const;
export type Power = (typeof POWER)[number];
/** Shutting down waits this long so open apps can be saved, and so "cancela el apagado" still has time to arrive. */
export const SHUTDOWN_DELAY_MS = 60_000;

const ps = (script: string) => spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", script], { stdio: "ignore", windowsHide: true });

/** A warning window on top of everything, with fixed text (no caller input reaches the script). A notification would be
 * hidden by Do Not Disturb. `onCancel` runs if Cancel is pressed; the returned function closes the window. */
function warn(title: string, body: string, onCancel: () => void): () => void {
  // ServiceNotification: on top of every window even from this hidden process
  const p = ps(`Add-Type -AssemblyName System.Windows.Forms
$r = [System.Windows.Forms.MessageBox]::Show('${body}', '${title}', 'OKCancel', 'Warning', 'Button1', 'ServiceNotification')
if ($r -eq 'Cancel') { exit 3 }`);
  p.on("error", (e) => console.error(`power: ${e.message}`));
  p.on("exit", (code) => code === 3 && onCancel());
  return () => void p.kill();
}

const windows = {
  // /t 0 and no /f: Windows lets an app with unsaved work ask before closing ("/t" over 0 would imply /f)
  shutdown: () => spawn("shutdown.exe", ["/s", "/t", "0"], { stdio: "ignore", windowsHide: true }).on("error", (e) => console.error(`power: ${e.message}`)),
  // SetSuspendState through .NET: rundll32 powrprof would hibernate instead of sleeping whenever hibernation is on
  sleep: () => ps("Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)"),
  hibernate: () => ps("Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Hibernate', $false, $false)"),
  warn,
};
export type PowerSystem = typeof windows;

/** Runs the skill's power orders; a shutdown waits SHUTDOWN_DELAY_MS and "cancel" (or Cancel on the PC's warning or the
 * phone) stops it. `onChange` gets when the PC shuts down (ms since epoch), or null once nothing is waiting. */
export function createPower(sys: Pick<PowerSystem, "shutdown" | "sleep" | "hibernate" | "warn"> = windows, delay = SHUTDOWN_DELAY_MS, onChange: (at: number | null) => void = () => {}) {
  let pending: ReturnType<typeof setTimeout> | null = null;
  let closeWarning: (() => void) | null = null;
  let at: number | null = null;
  const stop = () => {
    if (!pending) return false;
    clearTimeout(pending);
    pending = null;
    closeWarning?.();
    closeWarning = null;
    onChange((at = null));
    return true;
  };
  return {
    run(p: Power) {
      console.log(`power: ${p}`);
      if (p === "cancel") return void stop(); // Alexa says it; the warning on the PC closes
      stop();
      if (p === "shutdown") {
        pending = setTimeout(() => ((pending = null), (closeWarning = null), onChange((at = null)), sys.shutdown()), delay);
        onChange((at = Date.now() + delay));
        closeWarning = sys.warn("El PC se apaga en 1 minuto", "Guarda lo que tengas abierto. Pulsa Cancelar para no apagarlo, o dile a Alexa: cancela el apagado.", () => {
          if (stop()) console.log("power: shutdown cancelled on the PC");
        });
        return;
      }
      // a moment for Alexa to finish speaking and the network to settle
      setTimeout(() => sys[p](), 3000);
    },
    get waiting() {
      return pending !== null;
    },
    /** when the PC shuts down, or null */
    get shutdownAt() {
      return at;
    },
  };
}
