const RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";

/** The command Windows runs at sign-in. The per-user Run key needs no administrator, unlike a logon scheduled task. */
export function autostartCommand(): string {
  const compiled = Bun.main.includes("~BUN") || Bun.main.includes("$bunfs");
  const cmd = compiled ? `"${process.execPath}"` : `"${process.execPath}" "${Bun.main}"`;
  // conhost --headless runs the agent with no console window (Windows 10 1809+)
  return `conhost.exe --headless ${cmd}`;
}

export async function setAutostart(on: boolean): Promise<void> {
  const args = on ? ["add", RUN_KEY, "/v", "oldeck", "/t", "REG_SZ", "/d", autostartCommand(), "/f"] : ["delete", RUN_KEY, "/v", "oldeck", "/f"];
  const p = Bun.spawn(["reg", ...args], { stdout: "ignore", stderr: "pipe" });
  if ((await p.exited) !== 0) throw new Error((await new Response(p.stderr).text()).trim());
}
