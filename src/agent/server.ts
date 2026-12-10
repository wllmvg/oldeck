import { basename, join, normalize, sep } from "node:path";
import QRCode from "qrcode";
import type { Asks } from "./asks";
import { parseBrightness, type BrightnessChange } from "./brightness";
import { isDisplayMode, type DisplayMode } from "./display";
import type { createPower } from "./power";
import { isCallApp, isCallKey } from "./calls";
import type { ChatLine } from "./claude";
import { phoneSettingsProblem, type PhoneSettings } from "./config";
import { hostAllowed, isLoopback, lanAddresses } from "./guard";
import { MEDIA_COMMANDS } from "./keys";
import { findItem, type Action, type Layout } from "./layout";
import type { Icon } from "./icons";
import { isBrowserAction, isSiteHost, isTabId, TAB_OPS } from "./browser";
import type { Live, VolumeChange, VolumeTarget } from "./live";
import { COOKIE, readCookie, type Pairing } from "./pairing";
import { isClientId, parseAction, type Spotify } from "./spotify";
import { spotifyPage } from "./spotify-page";
import { isDiscordId, isDiscordSecret, type Discord } from "./discord";
import { discordPage } from "./discord-page";
import { isSteamKey, type Steam } from "./steam";
import { steamPage } from "./steam-page";
import { adviceFrom, isChampionKey, isPosition, myChampionFrom, opggRegion, overallFrom, rankPicks, rivalTagsFrom, type Opgg } from "./opgg";
/** the counter-pick tool looks at this many of your champions in the lane, each with at least this many games */
const POOL_SIZE = 6;
const POOL_MIN_GAMES = 2;
import type { Lol } from "./lol";
import { isTask, type Dev } from "./dev";

export interface AgentOptions {
  port: number;
  webDir: string;
  pairing: Pairing;
  getLayout: () => Layout;
  pcName: string;
  spanish: boolean;
  lang: string;
  run: (a: Action) => Promise<void>;
  /** Validates and stores a layout from an editor; returns the problems, empty when saved. */
  saveLayout: (l: unknown) => Promise<string[]>;
  live?: Live;
  settings: () => PhoneSettings;
  /** stores a validated change and tells every phone */
  setSettings: (patch: Partial<PhoneSettings>) => Promise<void>;
  /** a phone (not the PC's own browser) opened or closed its connection */
  phones?: { connected(): void; disconnected(): void };
  /** Claude Code prompts waiting for a phone, the secret the hook proves itself with, and session transcripts */
  spotify?: Spotify;
  discord?: Discord;
  steam?: Steam;
  opgg?: Opgg;
  lol?: Lol;
  /** the VS Code page: scripts, git and dev servers */
  dev?: Dev;
  claude?: { asks: Asks; hookToken: string; chat: (id: string) => Promise<ChatLine[] | null>; done?: (session: { sessionId: string; project: string }) => void };
  /** tells the phones to bring up a page, and to pin (true) or unpin (false) it */
  goto?: (pageId: string | null, pin?: boolean) => void;
  /** changes the screen's brightness */
  brightness?: (b: BrightnessChange) => Promise<void>;
  /** the real icon of what a key opens */
  icon?: (target: string) => Promise<Icon | null>;
  /** sends the image to the PC's screen, the TV, or both */
  display?: (mode: DisplayMode) => Promise<void>;
  /** a shutdown Alexa ordered: when it happens, and the phone's Cancel */
  power?: Pick<ReturnType<typeof createPower>, "shutdownAt" | "run">;
}

const MAX_LAYOUT_BYTES = 1_000_000;
const RECENT_MIN = 10;
const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Turns an untrusted phone message into a volume change, or null. */
export function parseVolume(msg: any): { target: VolumeTarget; change: VolumeChange } | null {
  const target = msg?.target === "master" ? "master" : Number.isInteger(msg?.target) && msg.target >= 0 ? (msg.target as number) : null;
  if (target === null) return null;
  const change: VolumeChange = {};
  if (msg.volume !== undefined) {
    if (typeof msg.volume !== "number" || !Number.isFinite(msg.volume) || msg.volume < 0 || msg.volume > 1) return null;
    change.volume = msg.volume;
  }
  if (msg.mute !== undefined) {
    if (typeof msg.mute !== "boolean") return null;
    change.mute = msg.mute;
  }
  return change.volume === undefined && change.mute === undefined ? null : { target, change };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const text = (body: string, status: number) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

type Result = { ok: boolean; error?: string };

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
/** A page by id, or by name ignoring case and accents. */
export function findPage(l: Layout, name: unknown) {
  if (typeof name !== "string" || !name.trim()) return null;
  return l.pages.find((p) => p.id === name) ?? l.pages.find((p) => plain(p.name) === plain(name)) ?? null;
}

/** The folders a phone (or Alexa) may open by name, without a button for each. */
export const FOLDERS: Record<string, string> = {
  downloads: "shell:Downloads",
  documents: "shell:Personal",
  desktop: "shell:Desktop",
  pictures: "shell:My Pictures",
  music: "shell:My Music",
  videos: "shell:My Video",
};

/** A phone's command (or the Alexa skill's, which sends the same ones), checked and run; null for an unknown type. */
export async function runCommand(o: AgentOptions, msg: any): Promise<Result | null> {
  const reply = (ok: boolean, error?: string): Result => (error === undefined ? { ok } : { ok, error });
  const attempt = async (work: () => Promise<void>): Promise<Result> => {
    let r: Result;
    try {
      await work();
      r = reply(true);
    } catch (e: any) {
      r = reply(false, e?.message ?? String(e));
    }
    o.live?.refresh(); // show the effect without waiting for the next poll
    return r;
  };
  // the phone only names an item or a fixed control; what runs is decided here
  switch (msg?.type) {
    case "press": {
      const item = findItem(o.getLayout(), msg.itemId);
      return item?.action ? attempt(() => o.run(item.action!)) : reply(false, "no-action");
    }
    case "page": {
      // by name as said aloud ("la de spotify") or by id; pin is optional. No page: pin or unpin the one shown ("desfíjala")
      if (msg.pin !== undefined && typeof msg.pin !== "boolean") return reply(false, "bad-request");
      // the model may send the empty field instead of leaving it out
      if ((msg.page === undefined || msg.page === null || msg.page === "") && typeof msg.pin === "boolean" && o.goto) return o.goto(null, msg.pin), reply(true);
      const p = findPage(o.getLayout(), msg.page);
      if (!p || !o.goto) return reply(false, "no-page");
      o.goto(p.id, msg.pin);
      return reply(true);
    }
    case "folder": {
      const target = typeof msg.name === "string" && Object.hasOwn(FOLDERS, msg.name) ? FOLDERS[msg.name] : null;
      return target ? attempt(() => o.run({ type: "open", target })) : reply(false, "bad-request");
    }
    case "brightness": {
      const b = parseBrightness(msg);
      return b && o.brightness ? attempt(() => o.brightness!(b)) : reply(false, "bad-request");
    }
    case "shutdown.cancel":
      // only stops a shutdown already counting down; the phone never starts one
      if (!o.power?.shutdownAt) return reply(false, "gone");
      o.power.run("cancel");
      return reply(true);
    case "display":
      return isDisplayMode(msg.mode) && o.display ? attempt(() => o.display!(msg.mode)) : reply(false, "bad-request");
    case "media":
      if (!o.live || !MEDIA_COMMANDS.includes(msg.command)) return reply(false, "bad-request");
      return attempt(() => o.live!.media(msg.command));
    case "volume": {
      const v = parseVolume(msg);
      if (!o.live || !v) return reply(false, "bad-request");
      return attempt(() => o.live!.volume(v.target, v.change));
    }
    case "speedtest":
      // runs for several seconds; progress goes out with the live state
      if (!o.live) return reply(false, "bad-request");
      o.live.speedtest();
      return reply(true);
    case "callmute":
      if (!o.live || !isCallApp(msg.app) || (msg.what !== undefined && !isCallKey(msg.what))) return reply(false, "bad-request");
      return attempt(async () => {
        // linked to Discord: change it directly; otherwise press its shortcut
        if (msg.app === "discord" && (await o.discord?.toggle(msg.what === "deafen" ? "deaf" : "mute"))) return;
        if (!(await o.live!.callMute(msg.app, msg.what))) throw new Error("no-call");
      });
    case "discord.join":
      // "conéctame a Blitz": a voice channel of that server, by name
      if (typeof msg.server !== "string" || !msg.server.trim() || msg.server.length > 100) return reply(false, "bad-request");
      if (!o.discord) return reply(false, "no-discord");
      return attempt(async () => void (await o.discord!.join(msg.server)));
    case "browser":
      // the browser's own shortcuts, sent to its window: never to whatever else is in front
      if (!o.live || !isBrowserAction(msg.action)) return reply(false, "bad-request");
      return attempt(() => o.live!.browser(msg.action));
    case "browser.tab":
      if (!o.live || !isTabId(msg.id) || !TAB_OPS.includes(msg.op)) return reply(false, "bad-request");
      return attempt(async () => {
        if (!(await o.live!.tab(msg.id, msg.op))) throw new Error("no-tab");
      });
    case "browser.site":
      // only a site from your own list: the phone can not make the PC open any address
      if (!o.live || !isSiteHost(msg.host)) return reply(false, "bad-request");
      if (!(await o.live.sites()).some((x) => x.host === msg.host)) return reply(false, "no-site");
      return attempt(() => o.run({ type: "open", target: `https://${msg.host}/` }));
    case "discord.sound":
      if (typeof msg.guild !== "string" || typeof msg.sound !== "string") return reply(false, "bad-request");
      if (!o.discord) return reply(false, "no-discord");
      return attempt(() => o.discord!.play(msg.guild, msg.sound));
    case "discord.leave":
      if (!o.discord) return reply(false, "no-discord");
      return attempt(() => o.discord!.leave());
    case "emptybin":
      if (!o.live) return reply(false, "bad-request");
      return attempt(() => o.live!.emptyBin());
    case "spotify": {
      const a = parseAction(msg);
      if (!o.live || !a) return reply(false, "bad-request");
      return attempt(() => o.live!.spotify(a));
    }
    case "dev.task":
      if (!o.dev || !isTask(msg.name)) return reply(false, "bad-request");
      return o.dev.task(msg.name) ? reply(true) : reply(false, "no-script");
    case "dev.start":
      if (!o.dev || typeof msg.script !== "string") return reply(false, "bad-request");
      return o.dev.start(msg.script) ? reply(true) : reply(false, "no-script");
    case "dev.stop":
      // only a server in the list: the phone can not close any process
      if (!o.dev || !Number.isInteger(msg.pid) || msg.pid <= 0) return reply(false, "bad-request");
      return (await o.dev.stop(msg.pid)) ? reply(true) : reply(false, "gone");
    case "dev.open": {
      const url = o.dev && Number.isInteger(msg.port) ? o.dev.url(msg.port) : null;
      return url ? attempt(() => o.run({ type: "open", target: url })) : reply(false, "gone");
    }
    case "claude.answer":
      return o.claude?.asks.answer(msg.id, msg) ? reply(true) : reply(false, "gone");
    case "settings": {
      const patch = { followApp: msg.settings?.followApp, lockAfter: msg.settings?.lockAfter, theme: msg.settings?.theme };
      if (phoneSettingsProblem(patch)) return reply(false, "bad-request");
      return attempt(() => o.setSettings(JSON.parse(JSON.stringify(patch))));
    }
  }
  return null;
}

/** The read-only API answers (LoL, Spotify lists and lyrics, Claude transcripts); null when the path is none of them. */
export async function runQuery(o: AgentOptions, path: string, q: URLSearchParams): Promise<Response | null> {
  if (path === "/api/lol/me") {
    if (!o.opgg || !o.lol) return json({ error: "not-found" }, 404);
    const champion = q.get("champion");
    const position = q.get("position");
    if (!isChampionKey(champion) || !isPosition(position)) return json({ error: "bad-request" }, 400);
    try {
      const [me, history, champions, build] = await Promise.all([o.lol.account(), o.lol.history(), o.opgg.champions(), o.opgg.build(champion, position, null).catch(() => null)]);
      const id = champions.find((c) => c.key === champion)?.id;
      const average = build?.winRate ?? null;
      // your last games in this lane (normals and ranked) when the client has them; else your ranked season on OP.GG
      const lane = id !== undefined ? history?.[String(id)]?.[position] : undefined;
      if (lane) {
        const stats = myChampionFrom(lane);
        return json({ source: "history", riotId: me ? `${me.gameName}#${me.tagLine}` : "", stats, average, advice: adviceFrom(stats, position, average) });
      }
      if (!me) return json({ error: "no-client" }, 409);
      const region = opggRegion(me.platform);
      if (!region) return json({ error: "no-region" }, 409);
      const mine = await o.opgg.profile(me.gameName, me.tagLine, region);
      const stats = (id !== undefined && mine.get(id)) || null;
      return json({ source: "ranked", riotId: `${me.gameName}#${me.tagLine}`, stats, average, advice: adviceFrom(stats, position, average) });
    } catch (e: any) {
      return json({ error: e.message }, 502);
    }
  }
  if (path === "/api/lol/pick") {
    if (!o.opgg || !o.lol) return json({ error: "not-found" }, 404);
    const position = q.get("position");
    const enemy = q.get("enemy") || null;
    if (!isPosition(position) || (enemy !== null && !isChampionKey(enemy))) return json({ error: "bad-request" }, 400);
    try {
      const [history, champions, meta] = await Promise.all([o.lol.history(), o.opgg.champions(), o.opgg.meta(position)]);
      const keyOf = new Map(champions.map((c) => [c.id, c.key]));
      // your champions in this lane from your last games (normals and ranked), as you played them
      let source: "history" | "ranked" = "history";
      let pool = Object.entries(history ?? {}).flatMap(([id, lanes]) => {
        const rec = lanes[position];
        return rec ? [{ key: keyOf.get(Number(id)) ?? "", mine: myChampionFrom(rec) }] : [];
      });
      pool = pool.filter((c) => c.key && c.key !== enemy && c.mine.games >= POOL_MIN_GAMES);
      if (!pool.length) {
        // no history from the client: your ranked season on OP.GG, champions usually played in this lane
        source = "ranked";
        const me = await o.lol.account();
        if (!me) return json({ error: "no-client" }, 409);
        const region = opggRegion(me.platform);
        if (!region) return json({ error: "no-region" }, 409);
        const [mine, roles] = await Promise.all([o.opgg.profile(me.gameName, me.tagLine, region), o.opgg.roles()]);
        pool = [...mine]
          .map(([id, stats]) => ({ key: keyOf.get(id) ?? "", mine: stats }))
          .filter((c) => c.key && c.key !== enemy && c.mine.games >= POOL_MIN_GAMES && roles[position].includes(c.key));
      }
      pool = pool.sort((a, b) => b.mine.games - a.mine.games).slice(0, POOL_SIZE);
      const versus = new Map(enemy ? await Promise.all(pool.map(async (c) => [c.key, await o.opgg!.versus(c.key, position, enemy).catch(() => null)] as const)) : []);
      return json({ source, picks: rankPicks(pool, meta, versus) });
    } catch (e: any) {
      return json({ error: e.message }, 502);
    }
  }
  if (path === "/api/lol/rival") {
    if (!o.opgg || !o.lol) return json({ error: "not-found" }, 404);
    const [gameName, tagLine] = (q.get("riotId") ?? "").split("#");
    const champion = q.get("champion");
    const position = q.get("position");
    if (!gameName || !tagLine || gameName.length > 32 || tagLine.length > 8 || !isChampionKey(champion) || (position && !isPosition(position))) return json({ error: "bad-request" }, 400);
    try {
      const me = await o.lol.account();
      const region = me && opggRegion(me.platform);
      if (!region) return json({ error: "no-client" }, 409);
      const id = (await o.opgg.champions()).find((c) => c.key === champion)?.id;
      const all = await o.opgg.profile(gameName, tagLine, region);
      const stats = (id !== undefined && all.get(id)) || null;
      const overall = overallFrom([...all.values()]);
      return json({ riotId: `${gameName}#${tagLine}`, stats, overall, tags: rivalTagsFrom(stats, overall, isPosition(position) ? position : null) });
    } catch (e: any) {
      return json({ error: e.message }, 502);
    }
  }
  if (path === "/api/lol/champions" || path === "/api/lol/build") {
    if (!o.opgg) return json({ error: "not-found" }, 404);
    try {
      if (path === "/api/lol/champions")
        return json({ version: await o.opgg.ddragon(), champions: await o.opgg.champions(), roles: await o.opgg.roles().catch(() => null) });
        const champion = q.get("champion");
      const position = q.get("position");
      const opponent = q.get("opponent") || null;
      if (!isChampionKey(champion) || !isPosition(position) || (opponent !== null && !isChampionKey(opponent))) return json({ error: "bad-request" }, 400);
      return json(await o.opgg.build(champion, position, opponent));
    } catch (e: any) {
      return json({ error: e.message }, 502);
    }
  }
  if (path === "/api/browser/tabs" || path === "/api/browser/sites") {
    if (!o.live) return json({ error: "not-found" }, 404);
    try {
      return json(path === "/api/browser/tabs" ? await o.live.tabs() : await o.live.sites());
    } catch (e: any) {
      return json({ error: e.message }, 502);
    }
  }
  if (path === "/api/spotify/lyrics" || path === "/api/spotify/list") {
    if (!o.spotify) return json({ error: "not-found" }, 404);
    const sp = o.spotify;
    try {
      if (path === "/api/spotify/lyrics") {
        const t = o.live?.state()?.spotify?.now;
        return t ? json(await sp.lyrics(t)) : json({ error: "nothing-playing" }, 404);
      }
      const what = q.get("what");
      if (what === "playlists") return json({ items: await sp.playlists() });
      if (what === "queue") return json({ items: await sp.queue() });
      if (what === "recent") return json({ items: await sp.recent() });
      if (what === "search") return json({ items: await sp.search(q.get("q") ?? "") });
      return json({ error: "bad-request" }, 400);
    } catch (e: any) {
      return json({ error: e.message }, 502);
    }
  }
  if (path === "/api/claude/chat") {
    const lines = await o.claude?.chat(q.get("id") ?? "");
    return lines ? json({ lines }) : json({ error: "not-found" }, 404);
  }
  return null;
}

const sessionCookie = (token: string) => `${COOKIE}=${token}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict`;
/** A page served from this network (a private IPv4 or a .local name), which may be the panel at the PC's old address. */
export const isLanOrigin = (origin: string) =>
  /^http:\/\/((10|127)\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[a-z0-9-]+\.local)(:\d{1,5})?$/i.test(origin);

export const phoneUrl = (port: number) => `http://${lanAddresses()[0] ?? "localhost"}:${port}`;

export function startServer(o: AgentOptions) {
  return Bun.serve<{ deviceId: string; local: boolean }>({
    port: o.port,
    hostname: "0.0.0.0",
    // the first LoL pick waits on the client's match history and several OP.GG answers; Bun's default cuts requests at 10 s
    idleTimeout: 120,
    async fetch(req, server) {
      if (!hostAllowed(req.headers.get("host"))) return text("forbidden: unknown host", 403);
      const path = new URL(req.url).pathname;
      const device = o.pairing.find(readCookie(req.headers.get("cookie")));

      const local = isLoopback(server.requestIP(req)?.address);
      if (path === "/pair") {
        if (!isLoopback(server.requestIP(req)?.address)) return text("forbidden: open this page on the computer", 403);
        return new Response(await pairPage(o), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
      }
      if (path === "/api/pair") {
        if (req.method !== "POST") return json({ error: "method" }, 405);
        if (!/^application\/json\b/i.test(req.headers.get("content-type") ?? "")) return json({ error: "json only" }, 415);
        const wait = o.pairing.lockedFor();
        if (wait > 0) return json({ error: "locked", retryAfter: Math.ceil(wait / 1000) }, 429, { "retry-after": String(Math.ceil(wait / 1000)) });
        const body = (await req.json().catch(() => null)) as { pin?: unknown; name?: unknown } | null;
        const token = await o.pairing.pair(body?.pin, body?.name);
        if (!token) return json({ error: "bad-pin" }, 401);
        return json({ ok: true }, 200, { "set-cookie": sessionCookie(token) });
      }
      if (path === "/api/hello") {
        // a phone left on the PC's old address looks for it across the network; only pages on this network may read the answer
        const origin = req.headers.get("origin");
        const cors: Record<string, string> = origin && isLanOrigin(origin) ? { "access-control-allow-origin": origin, vary: "origin" } : {};
        return json({ oldeck: true, pcName: o.pcName, addresses: lanAddresses() }, 200, cors);
      }
      if (path === "/api/move") {
        // the same phone at the PC's new address, with the key it kept: signed in again without a PIN
        if (req.method !== "POST") return json({ error: "method" }, 405);
        if (!/^application\/json\b/i.test(req.headers.get("content-type") ?? "")) return json({ error: "json only" }, 415);
        const body = (await req.json().catch(() => null)) as { key?: unknown } | null;
        const token = await o.pairing.move(body?.key);
        return token ? json({ ok: true }, 200, { "set-cookie": sessionCookie(token) }) : json({ error: "bad-key" }, 401);
      }
      if (path.startsWith("/steam/") || path === "/steam") {
        if (!local || !o.steam) return text("forbidden: open this page on the computer", 403);
        return steamRoute(req, path, o, o.steam);
      }
      if (path.startsWith("/discord/") || path === "/discord") {
        if (!local || !o.discord) return text("forbidden: open this page on the computer", 403);
        return discordRoute(req, path, o, o.discord);
      }
      if (path.startsWith("/spotify/") || path === "/spotify") {
        if (!local || !o.spotify) return text("forbidden: open this page on the computer", 403);
        return spotifyRoute(req, path, o, o.spotify);
      }
      if (path === "/api/claude/hook") {
        // only the hook script on this PC, which read the secret from the data folder
        if (!o.claude || !local || req.method !== "POST" || req.headers.get("x-oldeck-token") !== o.claude.hookToken) return json({ error: "forbidden" }, 403);
        if (Number(req.headers.get("content-length") ?? 0) > MAX_LAYOUT_BYTES) return json({ error: "too-big" }, 413);
        const body = await req.json().catch(() => null);
        // Claude finished: the phones can say so
        if (body?.hook_event_name === "Stop") {
          const sessionId = typeof body.session_id === "string" ? body.session_id.slice(0, 64) : "";
          o.claude.asks.endSession(sessionId); // a prompt answered on the PC stops waiting for the phone
          o.claude.done?.({ sessionId, project: typeof body.cwd === "string" ? basename(body.cwd) : "" });
          return json({});
        }
        // nobody to ask: Claude Code asks on the PC right away
        if (server.subscriberCount("all") === 0) return json({ decision: null });
        server.timeout(req, 0); // the answer can take a while
        return json({ decision: await o.claude.asks.wait(body, req.signal) });
      }
      if (path === "/api/me") return json({ paired: !!device, local, pcName: o.pcName, lang: o.lang });
      if (path === "/api/move-key" && device) {
        if (req.method !== "POST") return json({ error: "method" }, 405);
        const origin = req.headers.get("origin");
        if (origin && !hostAllowed(URL.parse(origin)?.host ?? null)) return json({ error: "bad-origin" }, 403);
        return json({ key: await o.pairing.moveKey(device.id) });
      }
      // the editor runs on the PC itself, which can read the PIN anyway, so loopback needs no pairing there
      if (path === "/edit" && !local) return text("forbidden: open the editor on the computer", 403);
      if (path === "/api/layout" && (device || local)) {
        if (req.method === "GET") return json(o.getLayout());
        if (req.method !== "PUT") return json({ error: "method" }, 405);
        // a page on another site can't send JSON here without a CORS preflight, and the Origin check covers the rest
        const origin = req.headers.get("origin");
        if (origin && !hostAllowed(URL.parse(origin)?.host ?? null)) return json({ error: "bad-origin" }, 403);
        if (!/^application\/json\b/i.test(req.headers.get("content-type") ?? "")) return json({ error: "json only" }, 415);
        if (Number(req.headers.get("content-length") ?? 0) > MAX_LAYOUT_BYTES) return json({ error: "too-big" }, 413);
        const body = await req.json().catch(() => null);
        const errors = await o.saveLayout(body);
        return errors.length ? json({ error: "invalid", errors }, 422) : json({ ok: true });
      }
      if (path.startsWith("/api/") || path === "/ws") {
        if (!device) return json({ error: "not-paired" }, 401);
        // a page on another site must not open the socket, even if a browser sent the cookie along
        const wsOrigin = path === "/ws" ? req.headers.get("origin") : null;
        if (wsOrigin && !hostAllowed(URL.parse(wsOrigin)?.host ?? null)) return text("forbidden: bad origin", 403);
        if (path === "/api/media/art") {
          const art = o.live?.art();
          // the URL carries a version, so a cover can be cached for good
          return art ? new Response(art.bytes, { headers: { "content-type": art.type, "cache-control": "private, max-age=86400" } }) : json({ error: "no-art" }, 404);
        }
        if (path === "/api/icon") {
          // a key that opens an app or a site wears that app's or site's own icon
          const q = new URL(req.url).searchParams;
          const item = findItem(o.getLayout(), q.get("item") ?? "");
          // or a site from your most visited or your open tabs, and only those
          const site = q.get("site");
          const target = item?.action?.type === "open" ? item.action.target : isSiteHost(site) && (await o.live?.knownSite(site)) ? `https://${site}/` : null;
          const icon = target ? await o.icon?.(target) : null;
          return icon ? new Response(icon.bytes, { headers: { "content-type": icon.type, "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff" } }) : json({ error: "no-icon" }, 404);
        }
        const answer = await runQuery(o, path, new URL(req.url).searchParams);
        if (answer) return answer;
        if (path === "/ws") return server.upgrade(req, { data: { deviceId: device.id, local } }) ? undefined : text("websocket expected", 400);
        return json({ error: "not-found" }, 404);
      }
      return serveStatic(o.webDir, path);
    },
    websocket: {
      open(ws) {
        ws.subscribe("all");
        if (!ws.data.local) o.phones?.connected();
        ws.send(JSON.stringify({ type: "settings", settings: o.settings() }));
        if (o.claude) ws.send(JSON.stringify({ type: "asks", asks: o.claude.asks.list() }));
        if (o.power?.shutdownAt) ws.send(JSON.stringify({ type: "shutdown", at: o.power.shutdownAt }));
        if (o.discord) ws.send(JSON.stringify({ type: "discord", discord: o.discord.state() }));
        if (o.discord) ws.send(JSON.stringify({ type: "sounds", sounds: o.discord.sounds() }));
        const state = o.live?.state();
        if (state) ws.send(JSON.stringify({ type: "state", state }));
        o.live?.refresh();
      },
      close(ws) {
        if (!ws.data.local) o.phones?.disconnected();
      },
      async message(ws, raw) {
        let msg: any;
        try {
          msg = JSON.parse(String(raw));
        } catch {
          return;
        }
        const r = await runCommand(o, msg);
        if (r) ws.send(JSON.stringify({ type: "result", reqId: msg?.reqId, ...r }));
      },
    },
  });
}

const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
const seeOther = (to: string) => new Response(null, { status: 303, headers: { location: to } });

/** The PC-only page for the Steam Web API key. */
async function steamRoute(req: Request, path: string, o: AgentOptions, st: Steam): Promise<Response> {
  const page = (extra: { message?: string; error?: string } = {}) => html(steamPage({ steam: st, spanish: o.spanish, ...extra }));
  if (req.method === "POST") {
    // a form on another site can't change the key
    const origin = req.headers.get("origin");
    if (!origin || !hostAllowed(URL.parse(origin)?.host ?? null)) return text("forbidden: bad origin", 403);
    if (path === "/steam/key") {
      const key = String((await req.formData().catch(() => null))?.get("key") ?? "").trim();
      if (!isSteamKey(key)) return page({ error: o.spanish ? "Esa clave no es válida: son 32 letras y números." : "That key is not valid: it is 32 letters and digits." });
      await st.setKey(key.toUpperCase());
      return seeOther("/steam");
    }
    if (path === "/steam/forget") {
      await st.setKey(null);
      return seeOther("/steam");
    }
    return text("not found", 404);
  }
  if (path === "/steam") return page();
  return text("not found", 404);
}

/** The PC-only Discord connection page and its steps. */
async function discordRoute(req: Request, path: string, o: AgentOptions, dc: Discord): Promise<Response> {
  const page = (extra: { message?: string; error?: string } = {}) => html(discordPage({ discord: dc, port: o.port, spanish: o.spanish, ...extra }));
  const s = (es: string, en: string) => (o.spanish ? es : en);
  if (req.method === "POST") {
    // a form on another site can't change the Discord connection
    const origin = req.headers.get("origin");
    if (!origin || !hostAllowed(URL.parse(origin)?.host ?? null)) return text("forbidden: bad origin", 403);
    if (path === "/discord/app") {
      const form = await req.formData().catch(() => null);
      const id = String(form?.get("clientId") ?? "").trim();
      const secret = String(form?.get("clientSecret") ?? "").trim();
      if (!isDiscordId(id) || !isDiscordSecret(secret)) return page({ error: s("Revisa el Client ID (solo números) y el Client Secret.", "Check the Client ID (digits only) and the Client Secret.") });
      await dc.setApp(id, secret);
      return seeOther("/discord");
    }
    if (path === "/discord/connect") {
      try {
        await dc.authorize();
        return page({ message: s("Discord conectado.", "Discord connected.") });
      } catch (e: any) {
        return page({ error: e.message });
      }
    }
    if (path === "/discord/disconnect") {
      await dc.disconnect();
      return seeOther("/discord");
    }
    return text("not found", 404);
  }
  if (path === "/discord") return page();
  return text("not found", 404);
}

/** The PC-only Spotify connection page and its steps. */
async function spotifyRoute(req: Request, path: string, o: AgentOptions, sp: Spotify): Promise<Response> {
  const page = (extra: { message?: string; error?: string } = {}) => html(spotifyPage({ spotify: sp, port: o.port, spanish: o.spanish, ...extra }));
  const s = (es: string, en: string) => (o.spanish ? es : en);
  if (req.method === "POST") {
    // a form on another site can't change the Spotify connection
    const origin = req.headers.get("origin");
    if (!origin || !hostAllowed(URL.parse(origin)?.host ?? null)) return text("forbidden: bad origin", 403);
    if (path === "/spotify/client") {
      const id = String((await req.formData().catch(() => null))?.get("clientId") ?? "").trim();
      if (!isClientId(id)) return page({ error: s("Ese Client ID no es válido: son 32 letras y números.", "That Client ID is not valid: it is 32 letters and digits.") });
      await sp.setClientId(id.toLowerCase());
      return seeOther("/spotify");
    }
    if (path === "/spotify/disconnect") {
      await sp.disconnect();
      return seeOther("/spotify");
    }
    return text("not found", 404);
  }
  if (path === "/spotify") return page();
  if (path === "/spotify/login") return sp.clientId() ? seeOther(sp.loginUrl()) : seeOther("/spotify");
  if (path === "/spotify/callback") {
    const q = new URL(req.url).searchParams;
    if (q.get("error")) return page({ error: s(`Spotify no dio acceso (${q.get("error")}).`, `Spotify did not grant access (${q.get("error")}).`) });
    try {
      await sp.callback(q.get("code"), q.get("state"));
      return page({ message: s("Spotify conectado.", "Spotify connected.") });
    } catch (e: any) {
      return page({ error: e.message });
    }
  }
  return text("not found", 404);
}

async function serveStatic(dir: string, path: string): Promise<Response> {
  const root = normalize(dir);
  let file: string;
  try {
    file = normalize(join(root, decodeURIComponent(path)));
  } catch {
    return text("bad path", 400);
  }
  if (file.startsWith(root + sep) && (await Bun.file(file).exists())) {
    const hashed = path.startsWith("/assets/");
    return new Response(Bun.file(file), { headers: { "cache-control": hashed ? "public, max-age=31536000, immutable" : "no-cache" } });
  }
  const index = Bun.file(join(root, "index.html"));
  if (await index.exists()) return new Response(index, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
  return text("The web app is not built yet. Run: bun run build", 503);
}

async function pairPage(o: AgentOptions): Promise<string> {
  const url = phoneUrl(o.port);
  const qr = await QRCode.toString(`${url}/?pin=${o.pairing.pin}`, { type: "svg", margin: 1, color: { dark: "#000000", light: "#ffffff" } });
  const s = (es: string, en: string) => (o.spanish ? es : en);
  // the page reloads every 5 s, so a phone that just paired shows up here
  const lockMin = Math.ceil(o.pairing.lockedFor() / 60_000);
  const locked = lockMin > 0 ? `<p class="warn">${s(`Alguien probó muchos PIN equivocados. Por seguridad, emparejar está en pausa ${lockMin} min. Los teléfonos ya conectados siguen funcionando.`, `Someone tried many wrong PINs. For safety, pairing is paused for ${lockMin} min. Phones already paired keep working.`)}</p>` : "";
  const last = o.pairing.last;
  const mins = last ? Math.floor((Date.now() - Date.parse(last.createdAt)) / 60_000) : Infinity;
  const ago = mins < 1 ? s("ahora mismo", "just now") : s(`hace ${mins} min`, `${mins} min ago`);
  const done = mins < RECENT_MIN ? `<p class="done"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg> ${esc(last!.name)} ${s("se conectó", "paired")} ${ago}. ${s("Ya puedes usar el panel en el teléfono.", "You can use the panel on the phone now.")}</p>` : "";
  return `<!doctype html><html lang="${o.spanish ? "es" : "en"}"><head><meta charset="utf-8"><meta http-equiv="refresh" content="5">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>oldeck · ${s("Conectar teléfono", "Pair a phone")}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#000;color:#EDEDED;font:16px/1.5 system-ui,sans-serif}
main{display:flex;gap:40px;align-items:center;padding:32px}.qr{width:240px;border-radius:16px;overflow:hidden;background:#fff}
h1{font-size:24px;font-weight:600;margin:0 0 8px}p{margin:0 0 16px;color:#9A9A9A;max-width:32ch}
.warn{color:#FBBF24;font-weight:500}.done{display:flex;align-items:center;gap:6px;color:#34D399;font-weight:500}.here{display:inline-block;margin-top:8px;padding:10px 16px;border-radius:10px;background:#22D3EE;color:#000;font-weight:500;text-decoration:none}.pin{font-size:44px;font-weight:600;letter-spacing:.12em;font-variant-numeric:tabular-nums;color:#EDEDED}code{color:#EDEDED}</style></head>
<body><main><div class="qr">${qr}</div><div>${done}${locked}<h1>${s("Conecta tu teléfono", "Pair your phone")}</h1>
<p>${s("Escanea el código con la cámara del teléfono, o abre", "Scan the code with the phone's camera, or open")} <code>${url}</code> ${s("y escribe este PIN:", "and type this PIN:")}</p>
<div class="pin">${o.pairing.pin}</div><p>${s("El teléfono debe estar en el mismo Wi‑Fi. El PIN cambia después de cada conexión.", "The phone must be on the same Wi‑Fi. The PIN changes after every pairing.")}</p>
<a class="here" href="/?pin=${o.pairing.pin}">${s("Usar el panel en este PC", "Use the panel on this PC")}</a></div></main></body></html>`;
}
