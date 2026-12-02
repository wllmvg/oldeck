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

  async function matchup(champion: string, position: Position, opponent: string): Promise<LolBuild> {
    const j = JSON.parse(await call("lol_get_lane_matchup_guide", { position, my_champion: champion, opponent_champion: opponent }));
    const d = j.data ?? {};
    const vs = (d.counters ?? []).find((c: any) => String(c.champion_name).toLowerCase() === String(j.opponent_champion).toLowerCase());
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

  return {
    champions,
    ddragon,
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
