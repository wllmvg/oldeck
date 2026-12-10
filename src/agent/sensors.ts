// Temperatures. GPU: nvidia-smi, which needs no admin rights. CPU: Windows only hands it to admin processes,
// so it is read from LibreHardwareMonitor's web server when the user runs it (Options → Remote Web Server).
const LHM_URL = "http://127.0.0.1:8085/data.json";
const LHM_RETRY_MS = 30_000;

export interface Gpu {
  temp: number;
  load: number;
  /** video memory in bytes; null when the driver doesn't report it */
  mem: { used: number; total: number } | null;
}

const MIB = 1024 ** 2;
/** One line of nvidia-smi's csv (temperature, load, memory used and total in MiB) → the reading, or null. */
export function gpuFrom(line: string): Gpu | null {
  const [temp, load, used, total] = line.split(",").map((x) => Number(x.trim()));
  if (!line.trim() || !Number.isFinite(temp)) return null;
  const mem = Number.isFinite(used) && Number.isFinite(total) && total! > 0 ? { used: used! * MIB, total: total! * MIB } : null;
  return { temp: temp!, load: Number.isFinite(load) ? load! : 0, mem };
}

/** Finds the CPU package temperature in LibreHardwareMonitor's sensor tree. Values look like "45,0 °C" or "45.0 °C". */
export function cpuTempFrom(tree: any): number | null {
  const stack = [tree];
  while (stack.length) {
    const n = stack.pop();
    if (!n || typeof n !== "object") continue;
    if (/^(CPU Package|Core \(Tctl\/Tdie\)|Core Average)$/.test(n.Text ?? "") && /°C/.test(n.Value ?? "")) {
      const v = parseFloat(String(n.Value).replace(",", "."));
      if (Number.isFinite(v)) return v;
    }
    if (Array.isArray(n.Children)) stack.push(...n.Children);
  }
  return null;
}

export function createSensors() {
  let noGpu = false;
  let lhmRetryAt = 0;

  async function gpu(): Promise<Gpu | null> {
    if (noGpu) return null;
    try {
      const p = Bun.spawn(["nvidia-smi", "--query-gpu=temperature.gpu,utilization.gpu,memory.used,memory.total", "--format=csv,noheader,nounits"], {
        stdout: "pipe",
        stderr: "ignore",
        windowsHide: true,
      });
      const out = await new Response(p.stdout).text();
      if ((await p.exited) !== 0) throw new Error("nvidia-smi failed");
      return gpuFrom(out.split("\n")[0]!);
    } catch {
      noGpu = true; // no NVIDIA card or driver: stop asking
      return null;
    }
  }

  async function cpu(): Promise<number | null> {
    if (Date.now() < lhmRetryAt) return null;
    try {
      const r = await fetch(LHM_URL, { signal: AbortSignal.timeout(800) });
      return cpuTempFrom(await r.json());
    } catch {
      lhmRetryAt = Date.now() + LHM_RETRY_MS; // not running; look again later
      return null;
    }
  }

  return { gpu, cpu };
}
