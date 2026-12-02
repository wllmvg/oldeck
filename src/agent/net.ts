/** The internet end of the latency check: Cloudflare's resolver answers pings from almost anywhere. */
export const INTERNET_HOST = "1.1.1.1";
/** samples kept for the chart: 90 × 2 s = 3 minutes */
export const HISTORY = 90;
/** samples behind loss, average and jitter: the last minute */
const WINDOW = 30;

export interface PingStats {
  host: string;
  /** ms of the latest reply; null when it was lost */
  last: number | null;
  avg: number | null;
  /** mean change between consecutive replies, in ms */
  jitter: number | null;
  /** lost share of the last minute, 0-1 */
  loss: number;
  /** oldest first; null for a lost reply */
  samples: (number | null)[];
}
export interface Wifi {
  ssid: string;
  /** 0-100 */
  signal: number;
  band: string;
  /** link speed, Mbit/s */
  rate: number | null;
}
export interface NetState {
  router: PingStats;
  internet: PingStats;
  wifi: Wifi | null;
}

export function statsFrom(host: string, samples: (number | null)[]): PingStats {
  const recent = samples.slice(-WINDOW);
  const ok = recent.filter((v): v is number => v !== null);
  let jitter: number | null = null;
  if (ok.length > 1) {
    let sum = 0;
    for (let i = 1; i < ok.length; i++) sum += Math.abs(ok[i]! - ok[i - 1]!);
    jitter = Math.round(sum / (ok.length - 1));
  }
  return {
    host,
    last: samples.length ? samples[samples.length - 1]! : null,
    avg: ok.length ? Math.round(ok.reduce((a, b) => a + b, 0) / ok.length) : null,
    jitter,
    loss: recent.length ? Math.round(((recent.length - ok.length) / recent.length) * 100) / 100 : 0,
    samples,
  };
}

/**
 * `netsh wlan show interfaces` → the Wi-Fi in use, or null on a cable.
 * Its labels are translated, so lines are recognized by their values: "SSID", a "%", "GHz", "(Mbps)".
 */
export function wifiFrom(text: string): Wifi | null {
  const lines = text.split(/\r?\n/);
  const value = (re: RegExp) => lines.map((l) => l.match(re)).find(Boolean)?.[1]?.trim() ?? "";
  const ssid = value(/^\s*SSID\s*:\s*(.+)$/);
  if (!ssid) return null;
  const rate = value(/\(Mbps\)\s*:\s*([\d.,]+)/);
  return {
    ssid,
    signal: Number(value(/:\s*(\d{1,3})\s*%\s*$/)) || 0,
    band: value(/:\s*([\d.,]+\s*GHz)\s*$/),
    rate: rate ? Number(rate.replace(",", ".")) : null,
  };
}
