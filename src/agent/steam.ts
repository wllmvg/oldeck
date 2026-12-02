import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { readJson, writeJson } from "./config";

const FILE = "steam.json";
const API = "https://api.steampowered.com/ISteamUser";
const FRIENDS_EVERY_MS = 60_000;

export const isSteamKey = (v: unknown): v is string => typeof v === "string" && /^[0-9A-F]{32}$/i.test(v);

/** Valve's KeyValues text: quoted keys, quoted values or nested { } blocks. */
export function parseVdf(text: string): any {
  const tokens = text.match(/"(?:[^"\\]|\\.)*"|[{}]/g) ?? [];
  const str = (t: string) => t.slice(1, -1).replace(/\\(.)/g, (_, c: string) => (c === "n" ? "\n" : c === "t" ? "\t" : c));
  let i = 0;
  const block = (): any => {
    const out: any = {};
    while (i < tokens.length) {
      const t = tokens[i++]!;
      if (t === "}") return out;
      const next = tokens[i++];
      out[str(t)] = next === "{" ? block() : next ? str(next) : "";
    }
    return out;
  };
  return block();
}

export interface SteamDownload {
  appid: string;
  name: string;
  art: string;
  done: number;
  total: number;
  /** Steam is working on it right now; otherwise it waits in the queue or is paused */
  active: boolean;
}
export interface SteamFriend {
  id: string;
  name: string;
  avatar: string;
  state: "online" | "busy" | "away";
  /** the game they are in, or "" */
  game: string;
}
export interface SteamState {
  account: string;
  downloads: SteamDownload[];
  /** null without a Web API key */
  friends: SteamFriend[] | null;
  friendsError: string;
}

// EAppState bits
const UPDATE_REQUIRED = 2;
const WORKING = 256 | 1024 | 1048576 | 2097152 | 4194304; // running, started, downloading, staging, committing

/** An app manifest → a download, or null when the game is fully installed. */
export function downloadFrom(m: any): SteamDownload | null {
  const s = m?.AppState;
  if (!s?.appid) return null;
  const flags = Number(s.StateFlags) || 0;
  const done = Number(s.BytesDownloaded) || 0;
  const total = Number(s.BytesToDownload) || 0;
  if (!(flags & UPDATE_REQUIRED) && !(flags & WORKING)) return null;
  return {
    appid: String(s.appid),
    name: s.name || `App ${s.appid}`,
    art: `https://cdn.cloudflare.steamstatic.com/steam/apps/${s.appid}/header.jpg`,
    done,
    total,
    active: !!(flags & WORKING),
  };
}

const STATES: Record<number, SteamFriend["state"]> = { 1: "online", 2: "busy", 3: "away", 4: "away", 5: "online", 6: "online" };
/** Player summaries → the friends that are online, the ones in a game first. */
export function friendsFrom(players: any[]): SteamFriend[] {
  return players
    .filter((p) => p.personastate > 0 || p.gameextrainfo)
    .map((p) => ({
      id: String(p.steamid),
      name: String(p.personaname ?? "?"),
      avatar: String(p.avatarmedium ?? ""),
      state: STATES[p.personastate] ?? "online",
      game: String(p.gameextrainfo ?? ""),
    }))
    .sort((a, b) => +!!b.game - +!!a.game || a.name.localeCompare(b.name));
}

async function steamRoot(): Promise<string | null> {
  const p = Bun.spawn(["reg", "query", "HKCU\\Software\\Valve\\Steam", "/v", "SteamPath"], { stdout: "pipe", stderr: "ignore", windowsHide: true });
  const out = await new Response(p.stdout).text();
  return out.match(/SteamPath\s+REG_SZ\s+(.+)/)?.[1]?.trim() ?? null;
}

export type Steam = ReturnType<typeof createSteam>;

/** Steam on this PC: downloads from its own files, friends from the Web API with the person's key. */
export function createSteam() {
  let saved: { key?: string } = {};
  let root: string | null = null;
  let user = { id: "", name: "" };
  let friends: { list: SteamFriend[]; at: number; error: string; busy: boolean } = { list: [], at: 0, error: "", busy: false };
  const loaded = Promise.all([
    readJson<{ key?: string }>(FILE, {}).then((s) => void (saved = s)),
    steamRoot().then((r) => void (root = r)),
  ]).then(() => readUser());

  /** The account last signed in on this PC. */
  async function readUser() {
    if (!root) return;
    const users = parseVdf(await readFile(join(root, "config", "loginusers.vdf"), "utf8").catch(() => "")).users ?? {};
    const [id, u] = Object.entries<any>(users).sort(([, a], [, b]) => +(b.MostRecent === "1") - +(a.MostRecent === "1") || Number(b.Timestamp ?? b.timestamp ?? 0) - Number(a.Timestamp ?? a.timestamp ?? 0))[0] ?? [];
    if (id) user = { id, name: u.PersonaName ?? "" };
  }

  async function libraries(): Promise<string[]> {
    const vdf = parseVdf(await readFile(join(root!, "steamapps", "libraryfolders.vdf"), "utf8").catch(() => "")).libraryfolders ?? {};
    const paths = Object.values<any>(vdf).map((l) => l?.path).filter(Boolean);
    return paths.length ? paths : [root!];
  }

  async function downloads(): Promise<SteamDownload[]> {
    const out: SteamDownload[] = [];
    for (const lib of await libraries()) {
      const dir = join(lib, "steamapps");
      const files = (await readdir(dir).catch(() => [])).filter((f) => /^appmanifest_\d+\.acf$/.test(f));
      for (const f of files) {
        const d = downloadFrom(parseVdf(await readFile(join(dir, f), "utf8").catch(() => "")));
        if (d) out.push(d);
      }
    }
    return out.sort((a, b) => +b.active - +a.active);
  }

  async function api(path: string, q: Record<string, string>) {
    const r = await fetch(`${API}/${path}?${new URLSearchParams({ key: saved.key!, ...q })}`);
    if (r.status === 401 || r.status === 403) throw new Error(r.status === 401 ? "private" : "bad-key");
    if (!r.ok) throw new Error(`Steam ${r.status}`);
    return r.json() as Promise<any>;
  }

  async function refreshFriends() {
    friends.busy = true;
    try {
      const ids: string[] = ((await api("GetFriendList/v1/", { steamid: user.id, relationship: "friend" })).friendslist?.friends ?? []).map((f: any) => f.steamid);
      const players: any[] = [];
      for (let i = 0; i < ids.length; i += 100) players.push(...((await api("GetPlayerSummaries/v2/", { steamids: ids.slice(i, i + 100).join(",") })).response?.players ?? []));
      friends = { list: friendsFrom(players), at: Date.now(), error: "", busy: false };
    } catch (e: any) {
      friends = { ...friends, at: Date.now(), error: e.message, busy: false };
    }
  }

  return {
    loaded,
    installed: () => !!root,
    account: () => user.name,
    hasKey: () => !!saved.key,

    async setKey(key: string | null) {
      saved = key ? { key } : {};
      friends = { list: [], at: 0, error: "", busy: false };
      await writeJson(FILE, saved);
    },

    /** Read on every other live poll; friends come from a cache the Web API refreshes once a minute. */
    async state(): Promise<SteamState | null> {
      if (!root) return null;
      if (saved.key && user.id && !friends.busy && Date.now() - friends.at > FRIENDS_EVERY_MS) void refreshFriends();
      return {
        account: user.name,
        downloads: await downloads(),
        friends: saved.key ? friends.list : null,
        friendsError: saved.key ? friends.error : "",
      };
    },
  };
}
