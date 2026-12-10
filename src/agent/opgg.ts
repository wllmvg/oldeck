/**
 * OP.GG's public MCP endpoint: aggregated ranked stats (builds, runes, counters, matchup tips), no key needed.
 * https://github.com/opgginc/opgg-mcp
 */
const ENDPOINT = "https://mcp-api.op.gg/mcp";
const LANG = { es: "es_ES", en: "en_US" } as const;
const CACHE_MS = 30 * 60_000;

export const POSITIONS = ["top", "jungle", "mid", "adc", "support"] as const;
export type Position = (typeof POSITIONS)[number];
export const isPosition = (v: unknown): v is Position => POSITIONS.includes(v as Position);
/** a champion key as OP.GG and Data Dragon write it: "Ahri", "TwistedFate", "MonkeyKing" */
export const isChampionKey = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z]{2,24}$/.test(v);

export interface Champion {
  id: number;
  key: string;
  name: string;
}
export interface Thing {
  id: number;
  name: string;
}
export interface LolBuild {
  champion: string;
  position: Position;
  /** the rival this build is for, or null for the general build */
  opponent: string | null;
  /** of this champion in this position, or in this matchup */
  winRate: number | null;
  games: number;
  spells: Thing[];
  starter: Thing[];
  core: Thing[];
  boots: Thing[];
  runes: { primary: string; primaryRunes: string[]; secondary: string; secondaryRunes: string[] } | null;
  skills: string[];
  /** champions that beat this one in this position */
  counters: { name: string; winRate: number }[];
  /** OP.GG's matchup tip (only in English) */
  tip: string;
  /** who wins the lane, per OP.GG */
  laneAdvantage: string;
  /** Riot's own tips: playing this champion, and playing against the rival */
  allyTips: string[];
  enemyTips: string[];
}

/**
 * The text format OP.GG's tools answer in: `class Name: field,field` lines, then one value built from
 * `Name(arg, ...)` calls, lists, strings and numbers. Calls become objects with the declared field names.
 */
export function parseOpgg(text: string): any {
  const [decls, body = ""] = text.split(/\n\n/, 2);
  const classes = new Map<string, string[]>();
  for (const line of decls!.split("\n")) {
    const m = line.match(/^class (\w+): (.*)$/);
    if (m) classes.set(m[1]!, m[2]!.split(","));
  }
  const tokens = body.match(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?|\w+|[()[\],]/g) ?? [];
  let i = 0;
  const value = (): any => {
    const t = tokens[i++]!;
    if (t === "[") {
      const list: any[] = [];
      while (tokens[i] !== "]") {
        list.push(value());
        if (tokens[i] === ",") i++;
      }
      i++;
      return list;
    }
    if (t.startsWith('"')) return JSON.parse(t);
    if (/^-?\d/.test(t)) return Number(t);
    if (t === "true" || t === "True") return true;
    if (t === "false" || t === "False") return false;
    if (t === "null" || t === "None") return null;
    if (tokens[i] === "(") {
      i++;
      const fields = classes.get(t) ?? [];
      const obj: any = {};
      let n = 0;
      while (tokens[i] !== ")") {
        obj[fields[n++] ?? `_${n}`] = value();
        if (tokens[i] === ",") i++;
      }
      i++;
      return obj;
    }
    return t;
  };
  return body ? value() : null;
}

const things = (x: any): Thing[] => (x?.ids ?? []).map((id: number, k: number) => ({ id, name: String(x.ids_names?.[k] ?? id) }));
/** the general build lists summoner spells by id only */
const SPELLS: Record<number, [string, string]> = {
  1: ["Limpiar", "Cleanse"], 3: ["Extenuación", "Exhaust"], 4: ["Destello", "Flash"], 6: ["Fantasmal", "Ghost"], 7: ["Curar", "Heal"],
  11: ["Aplastar", "Smite"], 12: ["Teleportar", "Teleport"], 13: ["Claridad", "Clarity"], 14: ["Prender", "Ignite"], 21: ["Barrera", "Barrier"], 32: ["Marca", "Mark"],
};
/** your season with one champion (ranked solo/duo), per game unless the name says otherwise */
export interface MyChampion {
  games: number;
  winRate: number;
  kills: number;
  deaths: number;
  assists: number;
  /** (kills + assists) / deaths, or kills + assists when you never died */
  kda: number;
  csPerMin: number;
  damagePerMin: number;
  controlWards: number;
}
export type Advice = { code: "few" | "comfort" | "struggling" | "deaths" | "cs" | "wards" | "kda"; value?: number };

/** OP.GG's season totals for one champion → averages. */
export function myChampionFrom(s: any): MyChampion {
  const games = Number(s.play) || 0;
  const per = (v: unknown) => (games ? Math.round(((Number(v) || 0) / games) * 10) / 10 : 0);
  const minutes = (Number(s.game_length_second) || 0) / 60;
  const perMin = (v: number) => (minutes ? Math.round((v / minutes) * 10) / 10 : 0);
  const [k, d, a] = [Number(s.kill) || 0, Number(s.death) || 0, Number(s.assist) || 0];
  return {
    games,
    winRate: games ? Math.round((Number(s.win) / games) * 1000) / 1000 : 0,
    kills: per(k),
    deaths: per(d),
    assists: per(a),
    kda: Math.round(((k + a) / Math.max(d, 1)) * 100) / 100,
    csPerMin: perMin((Number(s.minion_kill) || 0) + (Number(s.neutral_minion_kill) || 0)),
    damagePerMin: Math.round(perMin(Number(s.damage_dealt_to_champions) || 0)),
    controlWards: per(s.vision_wards_bought_in_game),
  };
}

/** Plain rules on your numbers; `average` is the champion's win rate in this role across ranked. */
export function adviceFrom(me: MyChampion | null, position: Position, average: number | null): Advice[] {
  if (!me || me.games < 5) return [{ code: "few", value: me?.games ?? 0 }];
  const out: Advice[] = [];
  if (average !== null && me.games >= 10 && me.winRate >= average + 0.05) out.push({ code: "comfort" });
  if (average !== null && me.games >= 10 && me.winRate <= average - 0.05) out.push({ code: "struggling" });
  if (me.deaths > 6) out.push({ code: "deaths", value: me.deaths });
  const csGoal = position === "jungle" ? 5 : position === "support" ? 0 : 6.5;
  if (me.csPerMin < csGoal) out.push({ code: "cs", value: me.csPerMin });
  if ((position === "jungle" || position === "support") && me.controlWards < 2) out.push({ code: "wards", value: me.controlWards });
  if (me.kda >= 3.5) out.push({ code: "kda", value: me.kda });
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/** OP.GG's lane lists → champion keys per role; a champion counts in a lane once a tenth of its games are there. */
export function rolesFrom(d: any, champions: Champion[]): Record<Position, string[]> {
  const byName = new Map(champions.flatMap((c) => [[norm(c.name), c.key], [norm(c.key), c.key]] as [string, string][]));
  const out = {} as Record<Position, string[]>;
  for (const p of POSITIONS)
    out[p] = [...new Set<string>((d?.data?.positions?.[p] ?? []).filter((c: any) => Number(c.role_rate) >= 0.1).map((c: any) => byName.get(norm(String(c.champion)))).filter(Boolean))];
  return out;
}

/** One lane's meta: each champion's win rate and OP.GG tier (1 is strongest) this patch, by key. */
export function metaFrom(d: any, champions: Champion[], position: Position): Map<string, { winRate: number; tier: number }> {
  const byName = new Map(champions.flatMap((c) => [[norm(c.name), c.key], [norm(c.key), c.key]] as [string, string][]));
  const out = new Map<string, { winRate: number; tier: number }>();
  for (const c of d?.data?.positions?.[position] ?? []) {
    const key = byName.get(norm(String(c.champion)));
    if (key && !out.has(key)) out.set(key, { winRate: Number(c.win_rate) || 0.5, tier: Number(c.tier) || 0 });
  }
  return out;
}

export interface PickOption {
  key: string;
  /** your ranked games and win rate with it this season */
  games: number;
  myWinRate: number;
  /** its win rate and tier in this lane this patch, when OP.GG lists it there */
  laneWinRate: number | null;
  tier: number | null;
  /** its record against the chosen enemy this patch */
  vsWinRate: number | null;
  vsGames: number;
  /** the estimated chance to win: the matchup, then how you do with it */
  score: number;
}

/** games of meta each side of a matchup counts as, so a handful of games can't swing it */
const MATCHUP_PRIOR = 40;
/** the same for your own record on a champion */
const MINE_PRIOR = 15;

/**
 * Your pool ranked for this lane: the champion's win rate against the enemy (pulled towards its lane average when there
 * are few games), plus how much better or worse than even you do with it (pulled towards zero when you have few games).
 */
export function rankPicks(
  pool: { key: string; mine: Pick<MyChampion, "games" | "winRate"> }[],
  meta: Map<string, { winRate: number; tier: number }>,
  versus: Map<string, { win: number; play: number } | null>,
): PickOption[] {
  return pool
    .map(({ key, mine }) => {
      const lane = meta.get(key);
      const base = lane?.winRate ?? 0.5;
      const vs = versus.get(key) ?? null;
      const matchup = vs ? (vs.win + MATCHUP_PRIOR * base) / (vs.play + MATCHUP_PRIOR) : base;
      const you = (mine.winRate - 0.5) * (mine.games / (mine.games + MINE_PRIOR));
      return {
        key,
        games: mine.games,
        myWinRate: mine.winRate,
        laneWinRate: lane?.winRate ?? null,
        tier: lane?.tier ?? null,
        vsWinRate: vs && vs.play ? Math.round((vs.win / vs.play) * 1000) / 1000 : null,
        vsGames: vs?.play ?? 0,
        score: Math.round((matchup + you) * 1000) / 1000,
      };
    })
    .sort((a, b) => b.score - a.score);
}

export type RivalTag = { code: "wards" | "deaths" | "fights" | "new" | "main" | "losing" | "winning"; value: number };

/** Their most played champions, games-weighted, as one player. */
export function overallFrom(list: MyChampion[]): MyChampion | null {
  const games = list.reduce((n, c) => n + c.games, 0);
  if (!games) return null;
  const avg = (f: (c: MyChampion) => number) => Math.round((list.reduce((n, c) => n + f(c) * c.games, 0) / games) * 10) / 10;
  const [kills, deaths, assists] = [avg((c) => c.kills), avg((c) => c.deaths), avg((c) => c.assists)];
  return {
    games,
    winRate: Math.round((list.reduce((n, c) => n + c.winRate * c.games, 0) / games) * 1000) / 1000,
    kills,
    deaths,
    assists,
    kda: Math.round(((kills + assists) / Math.max(deaths, 1)) * 100) / 100,
    csPerMin: avg((c) => c.csPerMin),
    damagePerMin: Math.round(avg((c) => c.damagePerMin)),
    controlWards: avg((c) => c.controlWards),
  };
}

/** What stands out in a rival's season, the way a stats site would put it. */
export function rivalTagsFrom(champion: MyChampion | null, overall: MyChampion | null, position: Position | null): RivalTag[] {
  const out: RivalTag[] = [];
  const games = champion?.games ?? 0;
  if (games < 3) out.push({ code: "new", value: games });
  else if (games >= 30) out.push({ code: "main", value: games });
  if (!overall || overall.games < 10) return out;
  // supports and junglers are expected to buy more control wards
  if (overall.controlWards < (position === "support" || position === "jungle" ? 2 : 1)) out.push({ code: "wards", value: overall.controlWards });
  if (overall.deaths >= 6.5) out.push({ code: "deaths", value: overall.deaths });
  if (overall.kills >= 7) out.push({ code: "fights", value: overall.kills });
  if (overall.games >= 20 && overall.winRate < 0.47) out.push({ code: "losing", value: overall.winRate });
  if (overall.games >= 20 && overall.winRate >= 0.55) out.push({ code: "winning", value: overall.winRate });
  return out;
}

/** the client's platform → OP.GG's region name */
const REGIONS: Record<string, string> = {
  NA1: "NA", EUW1: "EUW", EUN1: "EUNE", KR: "KR", BR1: "BR", LA1: "LAN", LA2: "LAS", OC1: "OCE", TR1: "TR", RU: "RU", JP1: "JP",
  PH2: "PH", SG2: "SG", TH2: "TH", TW2: "TW", VN2: "VN", ME1: "ME",
};
export const opggRegion = (platform: string) => REGIONS[platform.toUpperCase()] ?? null;

const rate = (win: unknown, play: unknown) => (Number(play) > 0 ? Math.round((Number(win) / Number(play)) * 1000) / 1000 : null);

export type Opgg = ReturnType<typeof createOpgg>;

export function createOpgg(spanish: boolean) {
  const lang = spanish ? LANG.es : LANG.en;
  const cache = new Map<string, { at: number; value: Promise<any> }>();
  let rpc = 0;

  async function call(name: string, args: Record<string, unknown>): Promise<string> {
    const r = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++rpc, method: "tools/call", params: { name, arguments: { lang, client_app: "oldeck", ...args } } }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) throw new Error(`OP.GG ${r.status}`);
    const j: any = await r.json();
    const text = j?.result?.content?.[0]?.text;
    if (j?.error || j?.result?.isError || typeof text !== "string") throw new Error(`OP.GG: ${j?.error?.message ?? text ?? "no answer"}`);
    return text;
  }

  /** Same question within half an hour: same answer, one request. */
  function cached<T>(key: string, get: () => Promise<T>): Promise<T> {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    const value = get();
    cache.set(key, { at: Date.now(), value });
    value.catch(() => cache.delete(key)); // a failure is asked again next time
    return value;
  }

  const champions = () =>
    cached("champions", async (): Promise<Champion[]> => {
      const d = parseOpgg(await call("lol_list_champions", {}));
      return (d?.data?.champions ?? [])
        .filter((c: any) => Number(c.champion_id) < 10_000) // skip the "Jade_Aatrox"-style event variants
        .map((c: any) => ({ id: Number(c.champion_id), key: String(c.key), name: String(c.name) })).sort((a: Champion, b: Champion) => a.name.localeCompare(b.name));
    });

  const tips = (keys: string[]) =>
    cached(`tips:${keys.join(",")}`, async () => {
      const d = parseOpgg(await call("lol_list_champion_details", { champions: keys }));
      return new Map<string, { ally: string[]; enemy: string[] }>((d?.data?.champions ?? []).map((c: any) => [String(c.key), { ally: c.ally_tips ?? [], enemy: c.enemy_tips ?? [] }]));
    });

  async function general(champion: string, position: Position): Promise<LolBuild> {
    const d = parseOpgg(await call("lol_get_champion_analysis", { game_mode: "ranked", champion, position })).data ?? {};
    const stats = d.summary?.positions?.[0]?.stats;
    const r = d.runes;
    return {
      champion,
      position,
      opponent: null,
      winRate: stats?.win_rate ?? d.summary?.average_stats?.win_rate ?? null,
      games: stats?.play ?? 0,
      spells: things(d.summoner_spells).map((s) => ({ id: s.id, name: SPELLS[s.id]?.[spanish ? 0 : 1] ?? s.name })),
      starter: things(d.starter_items),
      core: things(d.core_items),
      boots: things(d.boots),
      runes: r ? { primary: r.primary_page_name, primaryRunes: r.primary_rune_names ?? [], secondary: r.secondary_page_name, secondaryRunes: r.secondary_rune_names ?? [] } : null,
      skills: d.skills?.order ?? [],
      counters: (d.weak_counters ?? []).map((c: any) => ({ name: String(c.champion_name), winRate: Number(c.my_win_rate) })),
      tip: "",
      laneAdvantage: "",
      allyTips: [],
      enemyTips: [],
    };
  }

  /** OP.GG's guide for one lane matchup; its counters list holds this champion's record against each opponent */
  const guide = (champion: string, position: Position, opponent: string) =>
    cached(`guide:${champion}:${position}:${opponent}`, async () => JSON.parse(await call("lol_get_lane_matchup_guide", { position, my_champion: champion, opponent_champion: opponent })));
  const versusOf = (j: any) => (j.data?.counters ?? []).find((c: any) => String(c.champion_name).toLowerCase() === String(j.opponent_champion).toLowerCase());

  async function matchup(champion: string, position: Position, opponent: string): Promise<LolBuild> {
    const j = await guide(champion, position, opponent);
    const d = j.data ?? {};
    const vs = versusOf(j);
    const r = d.runes?.[0];
    return {
      champion,
      position,
      opponent,
      winRate: vs ? rate(vs.win, vs.play) : null,
      games: vs?.play ?? 0,
      spells: things(d.summoner_spells?.[0]),
      starter: things(d.starter_items?.[0]),
      core: things(d.core_items?.[0]),
      boots: things(d.boots?.[0]),
      runes: r ? { primary: r.primary_page_name, primaryRunes: r.primary_rune_names ?? [], secondary: r.secondary_page_name, secondaryRunes: r.secondary_rune_names ?? [] } : null,
      skills: d.skills?.[0]?.order ?? [],
      counters: [],
      tip: String(d.opponent_champion_tip ?? ""),
      laneAdvantage: String(d.lane_advantage_champion ?? ""),
      allyTips: [],
      enemyTips: [],
    };
  }

  /** Riot's icon CDN is versioned by patch */
  const ddragon = () =>
    cached("ddragon", async () => {
      const r = await fetch("https://ddragon.leagueoflegends.com/api/versions.json", { signal: AbortSignal.timeout(10_000) });
      if (!r.ok) throw new Error(`Data Dragon ${r.status}`);
      return String(((await r.json()) as string[])[0]);
    });

  /** your most played champions this season, by champion id */
  const profile = (gameName: string, tagLine: string, region: string) =>
    cached(`me:${gameName}#${tagLine}@${region}`, async () => {
      const d = parseOpgg(
        await call("lol_get_summoner_profile", {
          game_name: gameName,
          tag_line: tagLine,
          region,
          desired_output_fields: [
            "data.summoner.most_champions.champion_stats[].{id,play,win,lose,game_length_second,kill,death,assist,minion_kill,neutral_minion_kill,damage_dealt_to_champions,vision_wards_bought_in_game}",
          ],
        }),
      );
      return new Map<number, MyChampion>((d?.data?.summoner?.most_champions?.champion_stats ?? []).map((s: any) => [Number(s.id), myChampionFrom(s)]));
    });

  const lanes = () =>
    cached("lanes", async () =>
      parseOpgg(
        await call("lol_list_lane_meta_champions", { position: "all", desired_output_fields: POSITIONS.map((p) => `data.positions.${p}[].{champion,role_rate,win_rate,tier}`) }),
      ),
    );
  const roles = async () => rolesFrom(await lanes(), await champions());

  return {
    champions,
    roles,
    ddragon,
    profile,
    meta: async (position: Position) => metaFrom(await lanes(), await champions(), position),
    /** a champion's wins and games against one opponent in this lane, this patch; null when OP.GG has none */
    versus: async (champion: string, position: Position, opponent: string): Promise<{ win: number; play: number } | null> => {
      const vs = versusOf(await guide(champion, position, opponent));
      return vs ? { win: Number(vs.win) || 0, play: Number(vs.play) || 0 } : null;
    },
    /** The build for a champion in a position; against a rival when one is given. Riot's tips come along. */
    build: (champion: string, position: Position, opponent: string | null) =>
      cached(`build:${champion}:${position}:${opponent ?? ""}`, async () => {
        const [b, t] = await Promise.all([
          opponent ? matchup(champion, position, opponent) : general(champion, position),
          tips(opponent ? [champion, opponent] : [champion]).catch(() => new Map()),
        ]);
        b.allyTips = t.get(champion)?.ally ?? [];
        b.enemyTips = opponent ? (t.get(opponent)?.enemy ?? []) : [];
        return b;
      }),
  };
}
