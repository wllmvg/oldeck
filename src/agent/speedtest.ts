// Internet speed test against Cloudflare's public endpoints (the ones speed.cloudflare.com uses).
const BASE = "https://speed.cloudflare.com";
const DOWN_BYTES = 25_000_000;
const UP_BYTES = 10_000_000;
const PINGS = 5;

export interface SpeedState {
  phase: "idle" | "ping" | "down" | "up" | "done" | "error";
  /** ms */
  ping?: number;
  /** bits per second */
  down?: number;
  up?: number;
  /** when the last test finished, ms since epoch */
  at?: number;
  error?: string;
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;

export function createSpeedTest(onChange: () => void) {
  let s: SpeedState = { phase: "idle" };
  const set = (patch: Partial<SpeedState>) => {
    s = { ...s, ...patch };
    onChange();
  };
  const timed = async (work: () => Promise<unknown>) => {
    const t0 = performance.now();
    await work();
    return (performance.now() - t0) / 1000;
  };

  async function run() {
    if (s.phase === "ping" || s.phase === "down" || s.phase === "up") return; // one at a time
    try {
      set({ phase: "ping", ping: undefined, down: undefined, up: undefined, error: undefined });
      const pings: number[] = [];
      for (let i = 0; i < PINGS; i++) pings.push((await timed(() => fetch(`${BASE}/__down?bytes=0`).then((r) => r.arrayBuffer()))) * 1000);
      set({ phase: "down", ping: Math.round(median(pings)) });

      // shortcut: one fixed-size transfer, so a slow link takes longer and a very fast one reads low; use parallel streams if that matters
      const opts = { signal: AbortSignal.timeout(60_000) };
      const down = await timed(() => fetch(`${BASE}/__down?bytes=${DOWN_BYTES}`, opts).then((r) => r.arrayBuffer()));
      set({ phase: "up", down: (DOWN_BYTES * 8) / down });

      const body = new Uint8Array(UP_BYTES);
      const up = await timed(() => fetch(`${BASE}/__up`, { ...opts, method: "POST", body }).then((r) => r.arrayBuffer()));
      set({ phase: "done", up: (UP_BYTES * 8) / up, at: Date.now() });
    } catch (e: any) {
      set({ phase: "error", error: e?.message ?? String(e) });
    }
  }

  return { state: () => s, run };
}
