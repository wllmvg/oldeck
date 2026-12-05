// Turning the PC off, to sleep or to hibernate when the Alexa skill asks (it confirms with Willy first).
import { spawn } from "node:child_process";

export const POWER = ["shutdown", "sleep", "hibernate", "cancel"] as const;
export type Power = (typeof POWER)[number];
/** Shutting down waits this long so open apps can be saved, and so "cancela el apagado" still has time to arrive. */
export const SHUTDOWN_DELAY_MS = 60_000;

const ps = (script: string) => spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", script], { stdio: "ignore", windowsHide: true });

/** A Windows notification with fixed text (no caller input reaches the script). */
function toast(title: string, body: string) {
  ps(`[Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime] > $null
$x = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
$t = $x.GetElementsByTagName('text'); $t.Item(0).AppendChild($x.CreateTextNode('${title}')) > $null; $t.Item(1).AppendChild($x.CreateTextNode('${body}')) > $null
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show([Windows.UI.Notifications.ToastNotification]::new($x))`).on("error", (e) => console.error(`power: ${e.message}`));
}

const windows = {
  // /t 0 and no /f: Windows lets an app with unsaved work ask before closing ("/t" over 0 would imply /f)
  shutdown: () => spawn("shutdown.exe", ["/s", "/t", "0"], { stdio: "ignore", windowsHide: true }).on("error", (e) => console.error(`power: ${e.message}`)),
  // SetSuspendState through .NET: rundll32 powrprof would hibernate instead of sleeping whenever hibernation is on
  sleep: () => ps("Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)"),
  hibernate: () => ps("Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Hibernate', $false, $false)"),
  toast,
};
export type PowerSystem = typeof windows;

/** Runs the skill's power orders; a shutdown waits SHUTDOWN_DELAY_MS and "cancel" stops it. */
export function createPower(sys: Pick<PowerSystem, "shutdown" | "sleep" | "hibernate" | "toast"> = windows, delay = SHUTDOWN_DELAY_MS) {
  let pending: ReturnType<typeof setTimeout> | null = null;
  const stop = () => {
    if (!pending) return false;
    clearTimeout(pending);
    pending = null;
    return true;
  };
  return {
    run(p: Power) {
      console.log(`power: ${p} (asked through Alexa)`);
      if (p === "cancel") {
        if (stop()) sys.toast("Apagado cancelado", "El PC sigue encendido.");
        return;
      }
      stop();
      if (p === "shutdown") {
        sys.toast("El PC se apaga en 1 minuto", "Guarda lo que tengas abierto. Para cancelar, dile a Alexa: cancela el apagado.");
        pending = setTimeout(() => ((pending = null), sys.shutdown()), delay);
        return;
      }
      // a moment for Alexa to finish speaking and the network to settle
      setTimeout(() => sys[p](), 3000);
    },
    get waiting() {
      return pending !== null;
    },
  };
}
