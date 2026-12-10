/** An oldeck process, run from source ("bun src/agent/index.ts", quoted or not) or as this same compiled exe. */
export const isOldeck = (exe: string, cmd: string, self = process.execPath) =>
  /src[\\/]agent[\\/]index\.ts"?\s*$/i.test(cmd) || (!/[\\/]bun\.exe$/i.test(self) && exe.toLowerCase() === self.toLowerCase());

/**
 * Closes the oldeck already listening on this port, like the hidden one Windows starts at sign-in, so this one can take
 * its place. Any other program on the port is left alone. True when the port was freed.
 */
export async function closePrevious(port: number): Promise<boolean> {
  const ps = `$c = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($c) { $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)"; "$($p.ProcessId)\`n$($p.ExecutablePath)\`n$($p.CommandLine)" }`;
  const p = Bun.spawn(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps], { stdout: "pipe", stderr: "ignore" });
  const [pid, exe = "", cmd = ""] = (await new Response(p.stdout).text()).trim().split(/\r?\n/);
  if (!Number(pid) || Number(pid) === process.pid || !isOldeck(exe, cmd)) return false;
  console.log(`Closing the oldeck that was already running (process ${pid}).`);
  process.kill(Number(pid));
  return true;
}
