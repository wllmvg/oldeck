import { createHash, randomBytes } from "node:crypto";
import { readJson, writeJson } from "./config";

const FILE = "spotify.json";
const ACCOUNTS = "https://accounts.spotify.com";
const API = "https://api.spotify.com/v1";
const LRCLIB = "https://lrclib.net/api/get";
const SCOPES = [
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
  "user-read-recently-played",
  "playlist-read-private",
  "playlist-read-collaborative",
  "playlist-modify-private",
  "playlist-modify-public",
  "user-library-read",
  "user-library-modify",
].join(" ");
/** Spotify only accepts loopback redirects as 127.0.0.1, never "localhost". */
export const redirectUri = (port: number) => `http://127.0.0.1:${port}/spotify/callback`;
export const isClientId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{32}$/i.test(v);

interface Saved {
  clientId?: string;
  refreshToken?: string;
  user?: string;
}
export interface Track {
  id: string;
  uri: string;
  name: string;
  artists: string;
  album: string;
  art: string | null;
  durationMs: number;
}
export interface Playing extends Track {
  progressMs: number;
  /** when progressMs was read, so the phone can move the bar on its own */
  at: number;
  playing: boolean;
  shuffle: boolean;
  repeat: "off" | "context" | "track";
  liked: boolean;
  device: string;
}
export interface SpotifyState {
  /** false until a Client ID is set and an account connected on the PC */
  connected: boolean;
  user: string;
  now: Playing | null;
}
export interface LyricLine {
  t: number;
  text: string;
}
export interface Lyrics {
  synced: LyricLine[] | null;
  plain: string | null;
}
export interface PlaylistInfo {
  id: string;
  uri: string;
  name: string;
  art: string | null;
  tracks: number;
  /** the user can add songs to it */
  editable: boolean;
}

const ID = /^[A-Za-z0-9]{22}$/;
const URI = /^spotify:(track|episode):[A-Za-z0-9]{22}$/;
const CONTEXT = /^spotify:(playlist|album|artist):[A-Za-z0-9]{22}$/;
const REPEAT = ["off", "context", "track"] as const;
export type SpotifyAction =
  | { action: "play" | "pause" | "next" | "prev" }
  | { action: "seek"; ms: number }
  | { action: "shuffle"; on: boolean }
  | { action: "repeat"; mode: (typeof REPEAT)[number] }
  | { action: "like"; on: boolean }
  | { action: "playUri"; uri: string }
  | { action: "playContext"; uri: string }
  | { action: "addToPlaylist"; playlist: string }
  | { action: "skip"; count: number };

/** A phone's Spotify request, checked field by field, or null. */
export function parseAction(m: any): SpotifyAction | null {
  switch (m?.action) {
    case "play":
    case "pause":
    case "next":
    case "prev":
      return { action: m.action };
    case "seek":
      return Number.isInteger(m.ms) && m.ms >= 0 && m.ms <= 24 * 3_600_000 ? { action: "seek", ms: m.ms } : null;
    case "shuffle":
    case "like":
      return typeof m.on === "boolean" ? { action: m.action, on: m.on } : null;
    case "repeat":
      return REPEAT.includes(m.mode) ? { action: "repeat", mode: m.mode } : null;
    case "playUri":
      return typeof m.uri === "string" && URI.test(m.uri) ? { action: "playUri", uri: m.uri } : null;
    case "playContext":
      return typeof m.uri === "string" && CONTEXT.test(m.uri) ? { action: "playContext", uri: m.uri } : null;
    case "addToPlaylist":
      return typeof m.playlist === "string" && ID.test(m.playlist) ? { action: "addToPlaylist", playlist: m.playlist } : null;
    case "skip":
      return Number.isInteger(m.count) && m.count >= 1 && m.count <= 20 ? { action: "skip", count: m.count } : null;
  }
  return null;
}

/** "[01:02.50] line" → { t: 62500, text: "line" }; lines without a time are dropped. */
export function parseLrc(lrc: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const line of lrc.split(/\r?\n/)) {
    const times = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const text = line.replace(/\[[^\]]*\]/g, "").trim();
    for (const [, m, s] of times) out.push({ t: Math.round((Number(m) * 60 + Number(s)) * 1000), text });
  }
  return out.sort((a, b) => a.t - b.t);
}

const b64url = (b: Buffer) => b.toString("base64url");
const bigArt = (images: any) => (Array.isArray(images) && images[0]?.url) || null;
function track(t: any): Track | null {
  if (!t?.id || !t.uri) return null;
  return {
    id: t.id,
    uri: t.uri,
    name: t.name ?? "",
    artists: (t.artists ?? []).map((a: any) => a.name).join(", "),
    album: t.album?.name ?? t.show?.name ?? "",
    // the smallest cover that still looks sharp on a phone
    art: (t.album?.images ?? t.images ?? []).at(-2)?.url ?? bigArt(t.album?.images ?? t.images),
    durationMs: t.duration_ms ?? 0,
  };
}

export const TRANSFER_RESULTS = ["ok", "already", "no-device", "not-connected", "offline", "error"] as const;
export type TransferResult = (typeof TRANSFER_RESULTS)[number];

export function createSpotify(port: number) {
  let saved: Saved = {};
  let access = { token: "", expires: 0 };
  let pkce: { state: string; verifier: string } | null = null;
  let liked = { id: "", value: false };
  let me = "";
  const lyricsCache = new Map<string, Lyrics>();
  const loaded = readJson<Saved>(FILE, {}).then((s) => void (saved = s));

  const connected = () => !!(saved.clientId && saved.refreshToken);
  const save = () => writeJson(FILE, saved);

  async function tokenRequest(form: Record<string, string>) {
    const r = await fetch(`${ACCOUNTS}/api/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) {
      // a revoked or expired grant needs the user to connect again
      if (j.error === "invalid_grant") {
        delete saved.refreshToken;
        await save();
      }
      throw new Error(j.error_description ?? j.error ?? `Spotify token ${r.status}`);
    }
    access = { token: j.access_token, expires: Date.now() + j.expires_in * 1000 };
    if (j.refresh_token && j.refresh_token !== saved.refreshToken) {
      saved.refreshToken = j.refresh_token;
      await save();
    }
  }

  async function token() {
    if (Date.now() < access.expires - 30_000) return access.token;
    if (!connected()) throw new Error("not-connected");
    await tokenRequest({ grant_type: "refresh_token", refresh_token: saved.refreshToken!, client_id: saved.clientId! });
    return access.token;
  }

  async function api<T = any>(method: string, path: string, body?: unknown, retry = true): Promise<T | null> {
    const r = await fetch(API + path, {
      method,
      headers: { authorization: `Bearer ${await token()}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 401 && retry) {
      access.expires = 0;
      return api(method, path, body, false);
    }
    const text = await r.text();
    let j: any = null;
    try {
      j = text ? JSON.parse(text) : null;
    } catch {
      // Spotify sometimes answers with a bot-check page instead of JSON
      throw new Error(`Spotify ${r.status}: unexpected reply, try again`);
    }
    if (r.status === 429) throw new Error(`Spotify: too many requests, wait ${r.headers.get("retry-after") ?? "a few"} s`);
    if (!r.ok) throw new Error(j?.error?.message ?? `Spotify ${r.status}`);
    return j;
  }

  async function myId() {
    if (!me) {
      const profile = await api("GET", "/me");
      me = profile?.id ?? "";
      if (!saved.user && me) (saved.user = profile?.display_name || me), await save();
    }
    return me;
  }

  return {
    loaded,
    connected,
    clientId: () => saved.clientId ?? "",
    user: () => saved.user ?? "",

    async setClientId(id: string) {
      saved = { clientId: id }; // a new app means a new grant
      access = { token: "", expires: 0 };
      await save();
    },

    /** Where to send the browser to approve oldeck; PKCE, so no secret is ever stored. */
    loginUrl(): string {
      const verifier = b64url(randomBytes(48));
      pkce = { state: b64url(randomBytes(16)), verifier };
      const q = new URLSearchParams({
        client_id: saved.clientId!,
        response_type: "code",
        redirect_uri: redirectUri(port),
        code_challenge_method: "S256",
        code_challenge: b64url(createHash("sha256").update(verifier).digest()),
        scope: SCOPES,
        state: pkce.state,
      });
      return `${ACCOUNTS}/authorize?${q}`;
    },

    async callback(code: string | null, state: string | null) {
      const p = pkce;
      pkce = null;
      if (!p || !code || state !== p.state) throw new Error("This sign-in link expired; start again.");
      await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri(port), client_id: saved.clientId!, code_verifier: p.verifier });
      const profile = await api("GET", "/me").catch(() => null); // the grant is saved; a name is nice to have
      me = profile?.id ?? "";
      saved.user = profile?.display_name || me;
      await save();
    },

    async disconnect() {
      saved = { clientId: saved.clientId };
      access = { token: "", expires: 0 };
      me = "";
      await save();
    },

    /** What is playing, or null when Spotify is not connected. */
    async state(): Promise<SpotifyState> {
      if (!connected()) return { connected: false, user: "", now: null };
      const p = await api("GET", "/me/player");
      const t = track(p?.item);
      if (!t) return { connected: true, user: saved.user ?? "", now: null };
      if (liked.id !== t.id) {
        const [v] = (await api<boolean[]>("GET", `/me/tracks/contains?ids=${t.id}`).catch(() => null)) ?? [false];
        liked = { id: t.id, value: !!v };
      }
      return {
        connected: true,
        user: saved.user ?? "",
        now: {
          ...t,
          progressMs: p.progress_ms ?? 0,
          at: p.is_playing ? Date.now() : 0, // a paused song stays the same state, so nothing is sent again
          playing: !!p.is_playing,
          shuffle: !!p.shuffle_state,
          repeat: REPEAT.includes(p.repeat_state) ? p.repeat_state : "off",
          liked: liked.value,
          device: p.device?.name ?? "",
        },
      };
    },

    async run(a: SpotifyAction, current: Track | null): Promise<void> {
      switch (a.action) {
        case "play":
          return void (await api("PUT", "/me/player/play"));
        case "pause":
          return void (await api("PUT", "/me/player/pause"));
        case "next":
          return void (await api("POST", "/me/player/next"));
        case "prev":
          return void (await api("POST", "/me/player/previous"));
        case "seek":
          return void (await api("PUT", `/me/player/seek?position_ms=${a.ms}`));
        case "shuffle":
          return void (await api("PUT", `/me/player/shuffle?state=${a.on}`));
        case "repeat":
          return void (await api("PUT", `/me/player/repeat?state=${a.mode}`));
        case "playUri":
          return void (await api("PUT", "/me/player/play", { uris: [a.uri] }));
        case "playContext":
          return void (await api("PUT", "/me/player/play", { context_uri: a.uri }));
        case "skip":
          // shortcut: the Web API can't jump into the queue, so this skips n times; fine for the 20 songs the queue shows
          for (let i = 0; i < a.count; i++) await api("POST", "/me/player/next");
          return;
        case "like":
          if (!current) throw new Error("nothing-playing");
          await api(a.on ? "PUT" : "DELETE", `/me/tracks?ids=${current.id}`);
          liked = { id: current.id, value: a.on };
          return;
        case "addToPlaylist":
          if (!current) throw new Error("nothing-playing");
          return void (await api("POST", `/playlists/${a.playlist}/tracks`, { uris: [current.uri] }));
      }
    },

    /** Moves what is playing (on the Echo, say) to the phone or this PC; Spotify Connect keeps the exact position. */
    async transfer(to: "phone" | "pc"): Promise<TransferResult> {
      if (!connected()) return "not-connected";
      const devices: any[] = (await api("GET", "/me/player/devices"))?.devices ?? [];
      // the phone shows up only while its Spotify app is open or was used a moment ago
      const d = devices.find((x) => x?.type === (to === "phone" ? "Smartphone" : "Computer") && typeof x.id === "string");
      if (!d) return "no-device";
      if (d.is_active) return "already";
      await api("PUT", "/me/player", { device_ids: [d.id], play: true });
      return "ok";
    },

    async playlists(): Promise<PlaylistInfo[]> {
      const id = await myId();
      const r = await api("GET", "/me/playlists?limit=50");
      return (r?.items ?? []).filter(Boolean).map((p: any) => ({
        id: p.id,
        uri: p.uri,
        name: p.name ?? "",
        art: (p.images ?? []).at(-1)?.url ?? null,
        tracks: p.tracks?.total ?? p.items?.total ?? 0,
        editable: p.owner?.id === id || !!p.collaborative,
      }));
    },
    async queue(): Promise<Track[]> {
      return ((await api("GET", "/me/player/queue"))?.queue ?? []).map(track).filter(Boolean).slice(0, 20);
    },
    async recent(): Promise<Track[]> {
      const items = (await api("GET", "/me/player/recently-played?limit=30"))?.items ?? [];
      const seen = new Set<string>();
      // the same song played twice shows once
      return items.map((i: any) => track(i.track)).filter((t: Track | null) => t && !seen.has(t.id) && seen.add(t.id));
    },
    async search(q: string): Promise<Track[]> {
      if (!q.trim()) return [];
      return ((await api("GET", `/search?type=track&limit=15&q=${encodeURIComponent(q.slice(0, 100))}`))?.tracks?.items ?? []).map(track).filter(Boolean);
    },

    /** Lyrics from LRCLIB (free, no key), cached per song. */
    async lyrics(t: Track): Promise<Lyrics> {
      const hit = lyricsCache.get(t.id);
      if (hit) return hit;
      const q = new URLSearchParams({ track_name: t.name, artist_name: t.artists.split(", ")[0] ?? "", album_name: t.album, duration: String(Math.round(t.durationMs / 1000)) });
      const r = await fetch(`${LRCLIB}?${q}`, { headers: { "user-agent": "oldeck" } });
      const j: any = r.ok ? await r.json() : null;
      const found: Lyrics = { synced: j?.syncedLyrics ? parseLrc(j.syncedLyrics) : null, plain: j?.plainLyrics ?? null };
      // a miss is cached too, so a song without lyrics isn't asked for again and again
      if (r.ok || r.status === 404) lyricsCache.set(t.id, found);
      return found;
    },
  };
}
export type Spotify = ReturnType<typeof createSpotify>;
