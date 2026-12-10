import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Position } from "./opgg";
import { readJson, writeJson } from "./config";

/** shortcut: the default install folder only; read the client's command line if League lives elsewhere. */
const INSTALL = "C:\\Riot Games\\League of Legends";
const GAME = "https://127.0.0.1:2999/liveclientdata/allgamedata";
const DRAGON_RESPAWN = 300;
const BARON_RESPAWN = 360;
const FIRST_DRAGON = 300;
/** the last account seen in the client, so your stats work with it closed */
const ACCOUNT = "lol-account.json";
/** your record per champion and lane from the client's match history, kept for when the client is closed */
const POOL = "lol-history.json";
const HISTORY = "/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=200";
const HISTORY_MS = 30 * 60_000;
/** Summoner's Rift: normal draft, ranked solo/duo, blind, flex, quickplay */
const RIFT_QUEUES = [400, 420, 430, 440, 490];
/** shorter games are remakes */
const REMAKE_SECONDS = 300;

/** the client's own names for roles → OP.GG's */
const ROLE: Record<string, Position> = { top: "top", jungle: "jungle", middle: "mid", bottom: "adc", utility: "support" };

export interface LolPick {
  /** Data Dragon key ("Ahri"); "" while nothing is picked */
  key: string;
  position: Position | null;
  me: boolean;
}
export interface LolSelect {
  /** your champion, picked or hovered */
  champion: string;
  position: Position | null;
  /** seconds left in this step */
  timeLeft: number;
  allies: LolPick[];
  enemies: LolPick[];
}
export interface LolPlayer {
  key: string;
  name: string;
  /** "Name#TAG", to look the player up on OP.GG */
  riotId: string;
  position: Position | null;
  level: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  items: number[];
  dead: boolean;
  /** seconds until back in the game; 0 while alive */
  respawn: number;
  /** what the items they hold cost, a rough measure of strength */
  itemGold: number;
  me: boolean;
}
export interface LolGame {
  /** seconds since the start */
  time: number;
  gold: number;
  allies: LolPlayer[];
  enemies: LolPlayer[];
  /** seconds until the next dragon or baron, when it can be told from the game's events */
  dragon: number | null;
  baron: number | null;
}
export interface LolState {
  /** "loading" is the loading screen: teams are known, the match is not running yet */
  phase: "select" | "loading" | "game";
  select: LolSelect | null;
  game: LolGame | null;
}

const tls = { rejectUnauthorized: false }; // both local APIs use Riot's self-signed certificate

/** The live game's data → what the panel shows. */
export function gameFrom(d: any, goldOf: (id: number) => number = () => 0): LolGame {
  const meName = String(d.activePlayer?.riotId ?? d.activePlayer?.summonerName ?? "");
  const players: any[] = d.allPlayers ?? [];
  const mine = players.find((p) => (p.riotId ?? p.summonerName) === meName);
  const myTeam = mine?.team ?? "ORDER";
  const time = Math.floor(Number(d.gameData?.gameTime) || 0);
  const player = (p: any): LolPlayer => ({
    key: String(p.rawChampionName ?? "").replace(/^game_character_displayname_/, "") || String(p.championName ?? ""),
    name: String(p.riotId ?? p.summonerName ?? "").replace(/#.*$/, ""),
    riotId: String(p.riotId ?? ""),
    position: ROLE[String(p.position ?? "").toLowerCase()] ?? null,
    level: Number(p.level) || 0,
    kills: Number(p.scores?.kills) || 0,
    deaths: Number(p.scores?.deaths) || 0,
    assists: Number(p.scores?.assists) || 0,
    cs: Number(p.scores?.creepScore) || 0,
    items: (p.items ?? []).sort((a: any, b: any) => a.slot - b.slot).map((i: any) => Number(i.itemID)),
    dead: !!p.isDead,
    respawn: p.isDead ? Math.ceil(Number(p.respawnTimer) || 0) : 0,
    itemGold: (p.items ?? []).reduce((sum: number, i: any) => sum + goldOf(Number(i.itemID)) * (Number(i.count) || 1), 0),
    me: p === mine,
  });
  const events: any[] = d.events?.Events ?? [];
  const last = (name: string) => events.filter((e) => e.EventName === name).at(-1)?.EventTime as number | undefined;
  const dragonKill = last("DragonKill");
  const baronKill = last("BaronKill");
  const dragonAt = dragonKill !== undefined ? dragonKill + DRAGON_RESPAWN : FIRST_DRAGON;
  return {
    time,
    gold: Math.floor(Number(d.activePlayer?.currentGold) || 0),
    allies: players.filter((p) => p.team === myTeam).map(player),
    enemies: players.filter((p) => p.team !== myTeam).map(player),
    dragon: dragonAt > time ? Math.round(dragonAt - time) : null,
    baron: baronKill !== undefined && baronKill + BARON_RESPAWN > time ? Math.round(baronKill + BARON_RESPAWN - time) : null,
  };
}

/** The client's champion-select session → what the panel shows; `keyOf` turns champion ids into keys. */
export function selectFrom(s: any, keyOf: (id: number) => string): LolSelect {
  const pick = (p: any, me: boolean): LolPick => ({
    key: keyOf(Number(p.championId) || Number(p.championPickIntent) || 0),
    position: ROLE[String(p.assignedPosition ?? "").toLowerCase()] ?? null,
    me,
  });
  const allies = (s.myTeam ?? []).map((p: any) => pick(p, p.cellId === s.localPlayerCellId));
  const me = allies.find((p: LolPick) => p.me);
  return {
    champion: me?.key ?? "",
    position: me?.position ?? null,
    timeLeft: Math.max(0, Math.round((Number(s.timer?.adjustedTimeLeftInPhase) || 0) / 1000)),
    allies,
    enemies: (s.theirTeam ?? []).map((p: any) => pick(p, false)),
  };
}

/** The client's game session during the loading screen → the same shape as champion select. */
export function loadingFrom(g: any, myPuuid: string, keyOf: (id: number) => string): LolSelect {
  const one: any[] = g.gameData?.teamOne ?? [];
  const two: any[] = g.gameData?.teamTwo ?? [];
  const mineFirst = one.some((p) => p.puuid === myPuuid);
  const pick = (p: any): LolPick => ({
    key: keyOf(Number(p.championId) || 0),
    position: ROLE[String(p.selectedPosition ?? "").toLowerCase()] ?? null,
    me: !!myPuuid && p.puuid === myPuuid,
  });
  const allies = (mineFirst ? one : two).map(pick);
  const me = allies.find((p) => p.me);
  return { champion: me?.key ?? "", position: me?.position ?? null, timeLeft: 0, allies, enemies: (mineFirst ? two : one).map(pick) };
}

/** your totals with a champion in a lane, named like OP.GG's season totals so `myChampionFrom` reads both */
export interface LaneTotals {
  play: number;
  win: number;
  kill: number;
  death: number;
  assist: number;
  game_length_second: number;
  minion_kill: number;
  neutral_minion_kill: number;
  damage_dealt_to_champions: number;
  vision_wards_bought_in_game: number;
}
/** your totals with each champion (by id) in each lane */
export type LolPool = Record<string, Partial<Record<Position, LaneTotals>>>;

/** The client's match history (only your own player in each game) → your record per champion and lane on the Rift. */
export function poolFrom(games: any[]): LolPool {
  const out: LolPool = {};
  for (const g of games) {
    const p = g.participants?.[0];
    if (!RIFT_QUEUES.includes(g.queueId) || !p || (Number(g.gameDuration) || 0) < REMAKE_SECONDS) continue;
    const lane = String(p.timeline?.lane ?? "");
    const role = String(p.timeline?.role ?? "");
    const position: Position | null =
      role === "SUPPORT" ? "support" : lane === "MIDDLE" ? "mid" : lane === "TOP" ? "top" : lane === "JUNGLE" ? "jungle" : lane === "BOTTOM" ? "adc" : null;
    if (!position) continue;
    const t = ((out[String(p.championId)] ??= {})[position] ??= {
      play: 0, win: 0, kill: 0, death: 0, assist: 0, game_length_second: 0, minion_kill: 0, neutral_minion_kill: 0, damage_dealt_to_champions: 0, vision_wards_bought_in_game: 0,
    });
    const s = p.stats ?? {};
    const n = (v: unknown) => Number(v) || 0;
    t.play++;
    if (s.win) t.win++;
    t.kill += n(s.kills);
    t.death += n(s.deaths);
    t.assist += n(s.assists);
    t.game_length_second += n(g.gameDuration);
    t.minion_kill += n(s.totalMinionsKilled);
    t.neutral_minion_kill += n(s.neutralMinionsKilled);
    t.damage_dealt_to_champions += n(s.totalDamageDealtToChampions);
    t.vision_wards_bought_in_game += n(s.visionWardsBoughtInGame);
  }
  return out;
}

export type Lol = ReturnType<typeof createLol>;

/** League on this PC: champion select from the client's local API, the match from the game's Live Client Data API. */
export function createLol(keyOf: () => Promise<(id: number) => string>, goldOf: () => Promise<(id: number) => number> = async () => () => 0) {
  async function client(): Promise<{ port: string; auth: string } | null> {
    const lock = await readFile(join(INSTALL, "lockfile"), "utf8").catch(() => "");
    const [, , port, password] = lock.split(":");
    return port && password ? { port, auth: `Basic ${btoa(`riot:${password}`)}` } : null;
  }

  async function get(path: string): Promise<Response | null> {
    const c = await client();
    if (!c) return null;
    return fetch(`https://127.0.0.1:${c.port}${path}`, { headers: { authorization: c.auth }, tls, signal: AbortSignal.timeout(1500) } as RequestInit).catch(() => null);
  }

  async function select(): Promise<LolSelect | null> {
    const r = await get("/lol-champ-select/v1/session");
    if (!r?.ok) return null; // not in champion select
    return selectFrom(await r.json(), await keyOf().catch(() => () => ""));
  }

  async function game(): Promise<LolGame | null> {
    const r = await fetch(GAME, { tls, signal: AbortSignal.timeout(1500) } as RequestInit).catch(() => null);
    if (!r?.ok) return null; // no match running, or still loading
    return gameFrom(await r.json(), await goldOf().catch(() => () => 0));
  }

  async function loading(): Promise<LolSelect | null> {
    const r = await get("/lol-gameflow/v1/session");
    const g: any = r?.ok ? await r.json() : null;
    // the session keeps the last match's teams after it ends, so only trust it while a match is starting
    if (!g || !["GameStart", "InProgress", "Reconnect"].includes(g.phase)) return null;
    const me = await get("/lol-summoner/v1/current-summoner");
    const puuid = me?.ok ? String((await me.json()).puuid ?? "") : "";
    return loadingFrom(g, puuid, await keyOf().catch(() => () => ""));
  }

  type Account = { gameName: string; tagLine: string; platform: string };
  let saved: Account | null = null;

  async function me(): Promise<Account | null> {
    const r = await get("/lol-summoner/v1/current-summoner");
    const s: any = r?.ok ? await r.json() : null;
    if (!s?.gameName || !s?.tagLine) return null;
    const settings = await readFile(join(INSTALL, "Config", "LeagueClientSettings.yaml"), "utf8").catch(() => "");
    const platform = settings.match(/^\s*region:\s*"?(\w+)"?/m)?.[1] ?? "";
    const found = { gameName: String(s.gameName), tagLine: String(s.tagLine), platform };
    if (JSON.stringify(found) !== JSON.stringify(saved)) await writeJson(ACCOUNT, (saved = found)).catch(() => {});
    return found;
  }

  let pool: { at: number; value: Promise<LolPool | null> } | null = null;
  function history(): Promise<LolPool | null> {
    if (pool && Date.now() < pool.at) return pool.value;
    const entry = { at: Date.now() + HISTORY_MS, value: Promise.resolve<LolPool | null>(null) };
    entry.value = (async () => {
      const c = await client();
      const r = c
        ? await fetch(`https://127.0.0.1:${c.port}${HISTORY}`, { headers: { authorization: c.auth }, tls, signal: AbortSignal.timeout(90_000) } as RequestInit).catch(() => null)
        : null;
      if (r?.ok) {
        const found = poolFrom(((await r.json()) as any)?.games?.games ?? []);
        await writeJson(POOL, found).catch(() => {});
        return found;
      }
      entry.at = Date.now() + 60_000; // client closed: the saved one for now, and look again in a minute
      return readJson<LolPool | null>(POOL, null).catch(() => null);
    })();
    pool = entry;
    return entry.value;
  }

  return {
    /** who is signed in to the client, and on which server; null while the client is closed */
    me,
    /** the signed-in account, or the last one seen while the client is closed */
    account: async (): Promise<Account | null> => (await me()) ?? (saved ??= await readJson<Account | null>(ACCOUNT, null).catch(() => null)),
    /**
     * Your record per champion and lane from your last 200 games. The client takes up to a minute to load them the first
     * time, so this starts as soon as the client is seen; with the client closed, the last saved one.
     */
    history,
    async state(): Promise<LolState | null> {
      void history(); // cached; starts the slow first download as soon as the client is open
      const g = await game();
      if (g) return { phase: "game", select: null, game: g };
      const s = await select();
      if (s) return { phase: "select", select: s, game: null };
      const l = await loading();
      return l ? { phase: "loading", select: l, game: null } : null;
    },
  };
}
