import type { Input } from "./actions";
import { callArgs, consentApp, type CallApp, type CallKey } from "./calls";
import { BROWSER_APPS, browserArgs, tabTitle, titleHosts, toTab, topSites, type BrowserAction, type RawTab, type Site, type Tab, type TabOp } from "./browser";
import { createClaude, type ClaudeSummary } from "./claude";
import type { Dev, DevState } from "./dev";
import type { Place } from "./config";
import { mediaKey, type MediaCommand } from "./keys";
import { createSensors, type Gpu } from "./sensors";
import { createSpeedTest, type SpeedState } from "./speedtest";
import type { Spotify, SpotifyAction, SpotifyState } from "./spotify";
import type { Steam, SteamState } from "./steam";
import type { Lol, LolState } from "./lol";
import { HISTORY, INTERNET_HOST, statsFrom, wifiFrom, type NetState, type Wifi } from "./net";
import { createWeather, type Weather } from "./weather";
import type { WinHelper } from "./win/helper";

export type { SpeedState, Weather };
export interface AudioSession {
  pid: number;
  name: string;
  volume: number;
  mute: boolean;
  system: boolean;
}
export interface MediaInfo {
  title: string;
  artist: string;
  album: string;
  app: string;
  playing: boolean;
  /** URL of the cover on this agent, or null */
  art: string | null;
}
export interface SystemStats {
  /** 0..1 */
  cpu: number;
  ram: { used: number; total: number };
  /** bytes per second */
  net: { down: number; up: number };
  /** seconds */
  uptime: number;
  /** °C, null without LibreHardwareMonitor */
  cpuTemp: number | null;
  gpu: Gpu | null;
}
export interface LiveState {
  master: { volume: number; mute: boolean };
  sessions: AudioSession[];
  media: MediaInfo | null;
  system: SystemStats | null;
  weather: Weather | null;
  speed: SpeedState;
  /** process name of the app in front on the PC ("Code", "chrome") */
  foreground: string | null;
  /** the browser window used last and its tab, or null when no browser is open */
  browser: { app: string; title: string } | null;
  /** apps using the microphone right now */
  onAir: { mic: string[] };
  /** recent Claude Code sessions and the usage estimate; null until the first read */
  claude: ClaudeSummary | null;
  /** null while it hasn't been read yet */
  spotify: SpotifyState | null;
  /** null when Steam is not installed */
  steam: SteamState | null;
  /** null until the first read */
  storage: Storage | null;
  /** latency to the router and the internet, and the Wi-Fi; null until the first pings */
  network: NetState | null;
  /** champion select or a match in progress; null otherwise */
  lol: LolState | null;
  /** the project open in VS Code, its git, scripts and the dev servers; null while VS Code is closed */
  dev: DevState | null;
}
export interface Drive {
  /** "C:" */
  name: string;
  label: string;
  removable: boolean;
  total: number;
  free: number;
  /** bytes per second; -1 when Windows doesn't count it for this drive */
  read: number;
  write: number;
}
export interface Storage {
  drives: Drive[];
  bin: { bytes: number; items: number };
}
type RawDisks = { at: number; drives: { name: string; label: string; removable: boolean; total: number; free: number; read: number; written: number }[]; bin: number[] };

/** Two reads of the counters → the speed of each drive between them. */
export function storageFrom(prev: RawDisks | null, now: RawDisks): Storage {
  const secs = prev ? (now.at - prev.at) / 1000 : 0;
  const rate = (a: number, b: number | undefined) => (a < 0 || b === undefined || b < 0 || secs <= 0 ? (a < 0 ? -1 : 0) : Math.max(0, Math.round((a - b) / secs)));
  return {
    drives: now.drives.map((d) => {
      const p = prev?.drives.find((x) => x.name === d.name);
      return { name: d.name, label: d.label ?? "", removable: !!d.removable, total: d.total, free: d.free, read: rate(d.read, p?.read), write: rate(d.written, p?.written) };
    }),
    bin: { bytes: now.bin[0] ?? 0, items: now.bin[1] ?? 0 },
  };
}
export type VolumeTarget = "master" | number;
const APP_STEP = 0.1;
export interface VolumeChange {
  volume?: number;
  mute?: boolean;
}

/** What the server needs: the latest state and the controls that change it. */
export interface Live extends Input {
  state(): LiveState | null;
  art(): { type: string; bytes: Uint8Array<ArrayBuffer> } | null;
  refresh(): Promise<void>;
  media(command: MediaCommand): Promise<void>;
  volume(target: VolumeTarget, change: VolumeChange): Promise<void>;
  /** starts a speed test; progress arrives with the state */
  speedtest(): void;
  /** presses the app's own mute shortcut in its window; false when that app has no call open */
  callMute(app: CallApp, what?: CallKey): Promise<boolean>;
  browser(a: BrowserAction): Promise<void>;
  /** the tabs of every browser window, front window first */
  tabs(): Promise<Tab[]>;
  /** shows or closes a tab; false when it is gone */
  tab(id: string, op: TabOp): Promise<boolean>;
  /** the sites you visit most, from the history of the browser you used last */
  sites(): Promise<Site[]>;
  /** a site among your most visited or your open tabs: the only ones whose icon the phone may ask for */
  knownSite(host: string): Promise<boolean>;
  lock(): Promise<void>;
  spotify(a: SpotifyAction): Promise<void>;
  emptyBin(): Promise<void>;
  /** a script finished or a server stopped: read the dev state on the next poll */
  devChanged(): void;
}

const POLL_MS = 1500;
const SITES_MS = 10 * 60_000;
const TITLES_MS = 60_000;
/** polls (~6 s) that re-read the cover after a song change */
const ART_CHECKS = 4;
const round = (v: number, places = 2) => Math.round(v * 10 ** places) / 10 ** places;
/** "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify" → "Spotify", "chrome.exe" → "chrome" */
export const appName = (id: string) => (id.split("!").pop() ?? id).replace(/\.exe$/i, "");

/** Two readings of the helper's raw counters → CPU use and network speed between them. */
export function systemFrom(prev: number[] | null, now: number[]): Omit<SystemStats, "cpuTemp" | "gpu"> {
  const [idle, kernel, user, total, free, uptimeMs, rx, tx] = now as [number, number, number, number, number, number, number, number];
  let cpu = 0;
  let down = 0;
  let up = 0;
  if (prev) {
    const busy = kernel - prev[1]! + (user - prev[2]!); // kernel time includes idle time
    cpu = busy > 0 ? Math.min(1, Math.max(0, 1 - (idle - prev[0]!) / busy)) : 0;
    const secs = (uptimeMs - prev[5]!) / 1000;
    if (secs > 0) {
      down = Math.max(0, (rx - prev[6]!) / secs);
      up = Math.max(0, (tx - prev[7]!) / secs);
    }
  }
  return { cpu: round(cpu), ram: { used: total - free, total }, net: { down: Math.round(down), up: Math.round(up) }, uptime: Math.floor(uptimeMs / 1000) };
}

async function readWifi(): Promise<Wifi | null> {
  try {
    const p = Bun.spawn(["netsh", "wlan", "show", "interfaces"], { stdout: "pipe", stderr: "ignore", windowsHide: true });
    // netsh writes in the console's OEM code page; the values read here are ASCII either way
    return wifiFrom(new TextDecoder("latin1").decode(await new Response(p.stdout).arrayBuffer()));
  } catch {
    return null;
  }
}

const apps = (keys: unknown) => [...new Set((Array.isArray(keys) ? keys : []).map((k) => consentApp(String(k))))];

export function createLive(helper: WinHelper, place: Place, spotify: Spotify, steam: Steam, lol: Lol, dev: Dev) {
  let current: LiveState | null = null;
  let sites: { app: string; at: number; list: Promise<Site[]> } | null = null;
  let titles: { app: string; at: number; map: Promise<Map<string, string>> } | null = null;
  let tabHosts = new Set<string>();
  let art: { type: string; bytes: Uint8Array<ArrayBuffer> } | null = null;
  let artFor = "";
  let artData = "";
  let artChecks = 0;
  let artVersion = 0;
  let running: Promise<void> | null = null;
  let lastError = "";
  let publish: (s: LiveState) => void = () => {};
  let prevSys: number[] | null = null;
  let temps: { cpuTemp: number | null; gpu: Gpu | null } = { cpuTemp: null, gpu: null };
  let tick = 0;
  const sensors = createSensors();
  const weather = createWeather(place);
  const speed = createSpeedTest(() => void live.refresh());
  const claude = createClaude();
  let claudeState: ClaudeSummary | null = null;
  let spotifyState: SpotifyState | null = null;
  let steamState: SteamState | null = null;
  let disks: RawDisks | null = null;
  let storage: Storage | null = null;
  let pings = { router: "", toRouter: [] as (number | null)[], toInternet: [] as (number | null)[] };
  let wifi: Wifi | null = null;
  let lolState: LolState | null = null;
  const keep = (list: (number | null)[], v: number) => (v === -2 ? list : [...list, v < 0 ? null : v].slice(-HISTORY));
  let spotifyDue = true;
  let devState: DevState | null = null;
  let devDue = true;
  let spotifyError = "";

  async function poll() {
    // transcripts every 7th poll (about 10 s); a slow read never holds up the rest
    if (tick % 7 === 0) claude.summary().then((c) => void (claudeState = c)).catch((e) => console.error(`[claude] ${e.message}`));
    if (tick % 2 === 0) steam.state().then((s) => void (steamState = s)).catch((e) => console.error(`[steam] ${e.message}`));
    helper.call<{ router: string; samples: number[][] }>("pings", { host: INTERNET_HOST }).then(
      (p) => {
        if (p.router !== pings.router) pings = { router: p.router, toRouter: [], toInternet: pings.toInternet }; // another network: its history doesn't apply
        for (const [r, i] of p.samples) pings = { ...pings, toRouter: keep(pings.toRouter, r!), toInternet: keep(pings.toInternet, i!) };
      },
      (e) => console.error(`[pings] ${e.message}`),
    );
    if (tick % 2 === 0) lol.state().then((s) => void (lolState = s)).catch((e) => console.error(`[lol] ${e.message}`));
    if (tick % 7 === 3) readWifi().then((w) => void (wifi = w));
    if (tick % 2 === 1)
      helper.call<RawDisks>("disks").then(
        (d) => void ((storage = storageFrom(disks, d)), (disks = d)),
        (e) => console.error(`[disks] ${e.message}`),
      );
    // Spotify every other poll (3 s, well inside its rate limit), and right after a command
    const readSpotify = spotifyDue || tick % 2 === 1;
    spotifyDue = false;
    // temperatures every other poll: nvidia-smi is a process start each time
    const [raw] = await Promise.all([
      helper.call<any>("state", { browsers: BROWSER_APPS }),
      readSpotify &&
        spotify.state().then(
          (s) => void ((spotifyState = s), (spotifyError = "")),
          (e) => e.message !== spotifyError && console.error(`[spotify] ${(spotifyError = e.message)}`),
        ),
      tick++ % 2 === 0 && Promise.all([sensors.cpu(), sensors.gpu()]).then(([cpuTemp, gpu]) => void (temps = { cpuTemp, gpu })),
    ]);
    // the VS Code page: git and the servers every few seconds, and right after a script or a stop
    if (devDue || tick % 4 === 1) {
      devDue = false;
      dev.read(Array.isArray(raw.code) ? String(raw.code[1] ?? "") : null).then((d) => void (devState = d), (e) => console.error(`[dev] ${e.message}`));
    }
    const m = raw.media;
    const trackKey = m ? `${m.title}\n${m.artist}\n${m.app}` : "";
    if (trackKey !== artFor) {
      artFor = trackKey;
      art = null;
      artData = "";
      artChecks = ART_CHECKS;
    }
    // Spotify gives Windows the new title first and the cover a moment later, at first often the last song's:
    // read it again for a few polls after each change, and publish it whenever the picture differs
    if (artChecks > 0) {
      artChecks--;
      const a = m?.hasArt ? await helper.call<{ type: string; data: string } | null>("art").catch(() => null) : null;
      if (a?.data && a.data !== artData) {
        artData = a.data;
        art = { type: a.type, bytes: Buffer.from(a.data, "base64") };
        artVersion++;
      }
    }
    const system = Array.isArray(raw.sys) ? { ...systemFrom(prevSys, raw.sys), ...temps } : null;
    if (Array.isArray(raw.sys)) prevSys = raw.sys;
    const next: LiveState = {
      master: { volume: round(raw.master.volume), mute: !!raw.master.mute },
      sessions: (raw.sessions ?? []).map((s: any) => ({ pid: s.pid, name: s.name ?? "", volume: round(s.volume), mute: !!s.mute, system: !!s.system })),
      media: m
        ? { title: m.title ?? "", artist: m.artist ?? "", album: m.album ?? "", app: appName(m.app ?? ""), playing: !!m.playing, art: art ? `/api/media/art?v=${artVersion}` : null }
        : null,
      system,
      weather: weather.get(),
      speed: speed.state(),
      foreground: typeof raw.fg === "string" ? raw.fg : null,
      browser: Array.isArray(raw.browser) && typeof raw.browser[1] === "string" ? { app: String(raw.browser[0] ?? ""), title: tabTitle(raw.browser[1]) } : null,
      onAir: { mic: apps(raw.mic) },
      claude: claudeState,
      spotify: spotifyState,
      steam: steamState,
      storage,
      lol: lolState,
      dev: devState,
      network: pings.toInternet.length || pings.toRouter.length ? { router: statsFrom(pings.router, pings.toRouter), internet: statsFrom(INTERNET_HOST, pings.toInternet), wifi } : null,
    };
    if (JSON.stringify(next) !== JSON.stringify(current)) {
      current = next;
      publish(next);
    }
  }

  const live: Live & { chat: typeof claude.chat } = {
    chat: claude.chat,
    state: () => current,
    art: () => art,
    refresh() {
      // concurrent callers share one poll
      running ??= poll()
        .then(() => void (lastError = ""))
        .catch((e) => {
          if (e.message !== lastError) console.error(`[live] ${(lastError = e.message)}`);
        })
        .finally(() => (running = null));
      return running;
    },
    keys: (vks) => helper.call<void>("keys", { vks }),
    text: (text) => helper.call<void>("text", { text }),
    async emptyBin() {
      await helper.call<void>("emptybin");
      disks = null; // the next read shows the empty bin; speeds start over
      tick = 1;
      await live.refresh();
    },
    async appVolume(app, change) {
      const mine = (current?.sessions ?? []).filter((s) => s.name.toLowerCase() === app);
      if (!mine.length) throw new Error(`${app} is not playing`);
      // an app can have several sessions; they move together from the first one's level
      const muted = !mine[0]!.mute;
      const level = Math.min(1, Math.max(0, mine[0]!.volume + (change === "up" ? APP_STEP : -APP_STEP)));
      for (const s of mine) await helper.call<void>("session", { pid: s.pid, ...(change === "mute" ? { mute: muted } : { volume: level, mute: false }) });
      await live.refresh();
    },
    media: (command) => helper.call<void>("keys", { vks: [mediaKey(command)] }),
    volume: (target, change) =>
      target === "master" ? helper.call<void>("master", { ...change }) : helper.call<void>("session", { pid: target, ...change }),
    speedtest: () => void speed.run(),
    callMute: (app, what) => helper.call<boolean>("sendto", callArgs(app, what)),
    async browser(a) {
      if (!(await helper.call<boolean>("sendto", browserArgs(a)))) throw new Error("no-browser");
      await live.refresh(); // the new tab's title right away
    },
    async tabs() {
      const raw = await helper.call<RawTab[]>("tabs", { procs: BROWSER_APPS });
      const app = raw[0]?.app.toLowerCase() ?? "chrome";
      // a tab opened a minute ago may not be in the copy yet; it gets its icon on the next read
      if (!titles || titles.app !== app || Date.now() - titles.at > TITLES_MS) titles = { app, at: Date.now(), map: titleHosts(app).catch(() => new Map()) };
      const hosts = await titles.map;
      const tabs = raw.map((t) => toTab(t, hosts));
      tabHosts = new Set(tabs.flatMap((t) => (t.host ? [t.host] : [])));
      return tabs;
    },
    async knownSite(host) {
      return tabHosts.has(host) || (await live.sites()).some((s) => s.host === host);
    },
    async tab(id, op) {
      // "id" is taken: the helper matches replies by it
      const done = await helper.call<boolean>("tab", { procs: BROWSER_APPS, tab: id, op });
      await live.refresh();
      return done;
    },
    sites() {
      const app = current?.browser?.app.toLowerCase() ?? "chrome";
      // history changes slowly and reading it copies a big file: once every few minutes is plenty
      if (!sites || sites.app !== app || Date.now() - sites.at > SITES_MS) sites = { app, at: Date.now(), list: topSites(app).catch(() => []) };
      return sites.list;
    },
    lock: () => helper.call<void>("lock"),
    devChanged() {
      devDue = true;
      void live.refresh();
    },
    async spotify(a) {
      await spotify.run(a, spotifyState?.now ?? null);
      spotifyDue = true;
    },
  };

  /** Polls while `hasListeners()` and hands every change to `onChange`. */
  function start(onChange: (s: LiveState) => void, hasListeners: () => boolean) {
    publish = onChange;
    setInterval(() => hasListeners() && live.refresh(), POLL_MS);
  }

  return { live, start };
}
