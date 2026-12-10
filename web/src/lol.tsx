import { useEffect, useMemo, useRef, useState } from "react";
import { alertsFrom, type LolAlert } from "./lolAlerts";
import type { Item, LolAdvice, LolBuild, LolChampion, LolGame, LolMine, LolPickOption, LolPlayer, LolPosition, LolRivalTag, LolState } from "./types";
import { Title, type Ctx } from "./widgets";

const POSITIONS: LolPosition[] = ["top", "jungle", "mid", "adc", "support"];
/** League's own position icons (from the client's assets), in the theme's color; the dimmed part is the lane's other half */
const ROLE_SHAPES: Record<LolPosition, { dim?: string; main: string }> = {
  top: { dim: "M21,14H14v7h7V14Zm5-3V26L11.014,26l-4,4H30V7.016Z", main: "M4 4 4.003 28.045 9 23 9 9 23 9 28.045 4.003 4 4Z" },
  jungle: {
    main: "M25,3c-2.128,3.3-5.147,6.851-6.966,11.469A42.373,42.373,0,0,1,20,20a27.7,27.7,0,0,1,1-3C21,12.023,22.856,8.277,25,3ZM13,20c-1.488-4.487-4.76-6.966-9-9,3.868,3.136,4.422,7.52,5,12l3.743,3.312C14.215,27.917,16.527,30.451,17,31c4.555-9.445-3.366-20.8-8-28C11.67,9.573,13.717,13.342,13,20Zm8,5a15.271,15.271,0,0,1,0,2l4-4c0.578-4.48,1.132-8.864,5-12C24.712,13.537,22.134,18.854,21,25Z",
  },
  mid: { dim: "M30,12.968l-4.008,4L26,26H17l-4,4H30ZM16.979,8L21,4H4V20.977L8,17,8,8h8.981Z", main: "M25 4 4 25 4 30 9 30 30 9 30 4 25 4Z" },
  adc: { dim: "M13,20h7V13H13v7ZM4,4V26.984l3.955-4L8,8,22.986,8l4-4H4Z", main: "M29.997 5.955 25 11 25 25 11 25 5.955 29.997 30 30 29.997 5.955Z" },
  support: {
    main: "M26,13c3.535,0,8-4,8-4H23l-3,3,2,7,5-2-3-4h2ZM22,5L20.827,3H13.062L12,5l5,6Zm-5,9-1-1L13,28l4,3,4-3L18,13ZM11,9H0s4.465,4,8,4h2L7,17l5,2,2-7Z",
  },
};
function RoleIcon({ role }: { role: LolPosition }) {
  const s = ROLE_SHAPES[role];
  return (
    <svg className="lol-role-icon" viewBox="0 0 34 34" aria-hidden="true">
      {s.dim && <path d={s.dim} fill="currentColor" fillRule="evenodd" opacity="0.45" />}
      <path d={s.main} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
/** OP.GG's tiers (0 is "OP") as the letters tier lists use */
const TIERS = ["S+", "S", "A", "B", "C", "D"];
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// the list and the icon version change once a patch: one fetch per page load
type Catalog = { version: string; champions: LolChampion[]; roles?: Record<LolPosition, string[]> | null };
let catalog: Promise<Catalog> | null = null;
function useCatalog() {
  const [c, setC] = useState<Catalog | null>(null);
  useEffect(() => {
    catalog ??= fetch("/api/lol/champions").then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    catalog.then(setC, () => (catalog = null));
  }, []);
  return c;
}
const champIcon = (v: string, key: string) => `https://ddragon.leagueoflegends.com/cdn/${v}/img/champion/${key}.png`;
const itemIcon = (v: string, id: number) => `https://ddragon.leagueoflegends.com/cdn/${v}/img/item/${id}.png`;

// rune name → icon, from Riot's own lists in both languages OP.GG may answer in; one fetch per page load
let runeIcons: Promise<Map<string, string>> | null = null;
function useRuneIcons(v: string) {
  const [m, setM] = useState<Map<string, string> | null>(null);
  useEffect(() => {
    runeIcons ??= Promise.all(
      ["es_ES", "en_US"].map((l) =>
        fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/${l}/runesReforged.json`)
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => []),
      ),
    ).then((langs) => {
      const map = new Map<string, string>();
      const add = (x: { name: string; icon: string }) => map.set(x.name.toLowerCase(), `https://ddragon.leagueoflegends.com/cdn/img/${x.icon}`);
      for (const trees of langs) for (const tree of trees) (add(tree), tree.slots.forEach((s: { runes: { name: string; icon: string }[] }) => s.runes.forEach(add)));
      return map;
    });
    runeIcons.then(setM);
  }, [v]);
  return m;
}

// summoner spell number (4 = Flash) → its icon, from Riot's list; one fetch per page load
let spellIcons: Promise<Map<number, string>> | null = null;
function useSpellIcons(v: string) {
  const [m, setM] = useState<Map<number, string> | null>(null);
  useEffect(() => {
    spellIcons ??= fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/en_US/summoner.json`)
      .then((r) => (r.ok ? r.json() : { data: {} }))
      .catch(() => ({ data: {} }))
      .then((j) => new Map(Object.values<{ id: string; key: string }>(j.data ?? {}).map((s) => [Number(s.key), `https://ddragon.leagueoflegends.com/cdn/${v}/img/spell/${s.id}.png`])));
    spellIcons.then(setM);
  }, [v]);
  return m;
}

function RuneRow({ icons, tree, runes }: { icons: Map<string, string> | null; tree: string; runes: string[] }) {
  const img = (n: string, size: number) => {
    const src = n ? icons?.get(n.toLowerCase()) : undefined;
    return src ? <img src={src} alt="" width={size} height={size} /> : null;
  };
  return (
    <p className="lol-runes">
      <b>
        {img(tree, 18)}
        {tree}
      </b>
      {runes.map((r) => (
        <span key={r} title={r}>
          {img(r, 18)}
          {r}
        </span>
      ))}
    </p>
  );
}

function Champ({ v, k, size = 40, name }: { v: string | undefined; k: string; size?: number; name?: string }) {
  if (!k || !v) return <span className="lol-champ empty" style={{ width: size, height: size }} aria-hidden="true" />;
  return <img className="lol-champ" src={champIcon(v, k)} alt={name ?? k} width={size} height={size} />;
}

/** What the game or the client says right now: your champion, role and lane rival. */
function auto(s: LolState | null | undefined) {
  if (s?.game) {
    const me = s.game.allies.find((p) => p.me);
    const rival = me?.position ? s.game.enemies.find((p) => p.position === me.position) : undefined;
    return { champion: me?.key ?? "", position: me?.position ?? null, rival: rival?.key ?? null };
  }
  if (s?.select) {
    const { champion, position, enemies } = s.select;
    return { champion, position, rival: (position && enemies.find((p) => p.position === position)?.key) || null };
  }
  return { champion: "", position: null, rival: null };
}

export function LolGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const s = ctx.live?.lol;
  const cat = useCatalog();
  const { t } = ctx;
  const a = auto(s);
  return (
    <>
      <Title item={item} />
      <div className="lol-glance">
        {!s && <p className="w-sub">{t.lolIdle}</p>}
        {s?.select && (
          <span className="lol-line">
            <Champ v={cat?.version} k={a.champion} size={48} />
            <span className="lol-text">
              <b>{s.phase === "loading" ? t.lolLoading : t.lolSelect}</b>
              <small className="w-sub">
                {a.position ? t.lolPositions[a.position] : t.lolNoRole}
                {s.phase === "select" && ` · ${mmss(s.select.timeLeft)}`}
              </small>
            </span>
          </span>
        )}
        {s?.game && <GameLine ctx={ctx} me={s.game.allies.find((p) => p.me)} v={cat?.version} />}
        {s?.game && <Timers ctx={ctx} />}
      </div>
    </>
  );
}

function GameLine({ ctx, me, v }: { ctx: Ctx; me: LolPlayer | undefined; v: string | undefined }) {
  const g = ctx.live?.lol?.game;
  if (!g || !me) return null;
  const perMin = g.time > 60 ? (me.cs / (g.time / 60)).toFixed(1) : "0";
  return (
    <span className="lol-line">
      <Champ v={v} k={me.key} size={48} />
      <span className="lol-text">
        <b className="lol-kda">
          {me.kills}/{me.deaths}/{me.assists}
        </b>
        <small className="w-sub">
          {me.cs} CS ({perMin}/min) · {g.gold.toLocaleString(ctx.locale)} {ctx.t.lolGold} · {mmss(g.time)}
        </small>
      </span>
    </span>
  );
}

function Timers({ ctx }: { ctx: Ctx }) {
  const g = ctx.live?.lol?.game;
  if (!g || (g.dragon === null && g.baron === null)) return null;
  return (
    <span className="lol-timers w-sub">
      {g.dragon !== null && (
        <span>
          <i className="ti ti-flame" aria-hidden="true" /> {ctx.t.lolDragon} {mmss(g.dragon)}
        </span>
      )}
      {g.baron !== null && (
        <span>
          <i className="ti ti-skull" aria-hidden="true" /> {ctx.t.lolBaron} {mmss(g.baron)}
        </span>
      )}
    </span>
  );
}

/** A row of champions; tapping an enemy makes it the rival for the build. */
function Team({ v, picks, label, onPick, rival }: { v: string | undefined; picks: { key: string }[]; label: string; onPick?: (k: string) => void; rival?: string | null }) {
  return (
    <div className="lol-team">
      <small className="w-sub">{label}</small>
      <span>
        {picks.map((p, i) =>
          onPick && p.key ? (
            <button key={i} className={`lol-pick ${rival === p.key ? "on" : ""}`} aria-pressed={rival === p.key} onClick={() => onPick(p.key)}>
              <Champ v={v} k={p.key} size={36} />
            </button>
          ) : (
            <Champ key={i} v={v} k={p.key} size={36} />
          ),
        )}
      </span>
    </div>
  );
}

/** Like the client's own picker: a role filter, then a search that looks across every role. */
function Picker({ ctx, cat, only, role, onPick, onClose }: { ctx: Ctx; cat: Catalog; only?: string[]; role?: LolPosition | null; onPick: (k: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const byRole = !only?.length && !!cat.roles;
  const [lane, setLane] = useState<LolPosition | "all">(byRole && role ? role : "all");
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (n) return (only?.length ? cat.champions.filter((c) => only.includes(c.key)) : cat.champions).filter((c) => c.name.toLowerCase().includes(n));
    if (only?.length) return cat.champions.filter((c) => only.includes(c.key));
    const keys = lane !== "all" && cat.roles ? cat.roles[lane] : null;
    return keys ? cat.champions.filter((c) => keys.includes(c.key)) : cat.champions;
  }, [q, cat, only, lane]);
  return (
    <div className="lol-picker">
      <span className="lol-picker-top">
        {byRole && (
          <span className="lol-roles" role="group" aria-label={ctx.t.lolRole}>
            <button className={lane === "all" ? "on" : ""} aria-pressed={lane === "all"} aria-label={ctx.t.lolAllRoles} title={ctx.t.lolAllRoles} onClick={() => setLane("all")}>
              <i className="ti ti-layout-grid" aria-hidden="true" />
            </button>
            {POSITIONS.map((x) => (
              <button key={x} className={lane === x ? "on" : ""} aria-pressed={lane === x} aria-label={ctx.t.lolPositions[x]} title={ctx.t.lolPositions[x]} onClick={() => setLane(x)}>
                <RoleIcon role={x} />
              </button>
            ))}
          </span>
        )}
        <input value={q} placeholder={ctx.t.lolSearch} aria-label={ctx.t.lolSearch} onChange={(e) => setQ(e.target.value)} />
        <button className="ctl" aria-label={ctx.t.lolClose} onClick={onClose}>
          <i className="ti ti-x" aria-hidden="true" />
        </button>
      </span>
      <ul className="lol-grid">
        {list.map((c) => (
          <li key={c.key}>
            <button onClick={() => onPick(c.key)}>
              <Champ v={cat.version} k={c.key} size={44} name={c.name} />
              <small>{c.name}</small>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Item icons; a tap shows the item's name beside them (a phone has no hover for a tooltip). */
function Things({ v, items }: { v: string; items: { id: number; name: string }[] }) {
  const [on, setOn] = useState<number | null>(null);
  return (
    <span className="lol-items">
      {items.map((it, i) => (
        <button key={i} className={on === i ? "on" : ""} aria-pressed={on === i} aria-label={it.name} onClick={() => setOn(on === i ? null : i)}>
          <img src={itemIcon(v, it.id)} alt="" width={32} height={32} />
        </button>
      ))}
      {on !== null && items[on] && (
        <small className="lol-item-name" aria-live="polite">
          {items[on].name}
        </small>
      )}
    </span>
  );
}

function BuildView({ ctx, b, v, name }: { ctx: Ctx; b: LolBuild; v: string; name: (k: string) => string }) {
  const { t } = ctx;
  const runes = useRuneIcons(v);
  const spells = useSpellIcons(v);
  // OP.GG lists champions off their lanes (Irelia jungle) with no items or runes: say so instead of empty tiles
  if (!b.core.length && !b.runes?.primary) return <p className="w-sub">{t.lolNoData}</p>;
  // the panel's tiles: the numbers first, then what to buy and how to level
  return (
    <div className="lol-build lol-tiles">
      <span className="lol-obj">
        <small>{t.lolWinRate}</small>
        <b>{b.winRate !== null ? `${(Math.round(b.winRate * 1000) / 10).toLocaleString(ctx.locale)}%` : "—"}</b>
      </span>
      <span className="lol-obj">
        <small>{t.lolGames}</small>
        <b>{b.games.toLocaleString(ctx.locale)}</b>
      </span>
      <span className="lol-obj">
        <small>{t.lolLane}</small>
        <b className="lol-obj-text">{b.laneAdvantage ? name(b.laneAdvantage) || b.laneAdvantage : "—"}</b>
      </span>
      <span className="lol-obj">
        <small>{t.lolSpells}</small>
        <b className="lol-obj-text lol-spells">
          {b.spells.map((s) => (
            <span key={s.id}>
              {spells?.get(s.id) && <img src={spells.get(s.id)} alt="" width={20} height={20} />}
              {s.name}
            </span>
          ))}
        </b>
      </span>
      {b.runes?.primary && (
        <section className="lol-tile wide">
          <h4>{t.lolRunes}</h4>
          <RuneRow icons={runes} tree={b.runes.primary} runes={b.runes.primaryRunes} />
          <RuneRow icons={runes} tree={b.runes.secondary} runes={b.runes.secondaryRunes} />
        </section>
      )}
      <section className="lol-tile">
        <h4>{t.lolStart}</h4>
        <Things v={v} items={b.starter} />
      </section>
      <section className="lol-tile">
        <h4>{t.lolBoots}</h4>
        <Things v={v} items={b.boots} />
      </section>
      <section className="lol-tile wide">
        <h4>{t.lolCore}</h4>
        <Things v={v} items={b.core} />
      </section>
      {b.skills.length > 0 && (
        <section className="lol-tile wide">
          <h4>{t.lolSkills}</h4>
          <span className="lol-skills">
            {b.skills.map((s, i) => (
              <span key={i} className={`k-${s}`}>
                {s}
              </span>
            ))}
          </span>
        </section>
      )}
    </div>
  );
}

/** Riot's tips for the matchup and your champion, and who it struggles against. */
/** a champion's splash art, for a card to fade into */
const splash = (key: string) => (key ? ({ "--splash": `url(https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${key}_0.jpg)` } as React.CSSProperties) : undefined);

function TipsView({ ctx, b, v, name, keyOf }: { ctx: Ctx; b: LolBuild; v: string | undefined; name: (k: string) => string; keyOf: (n: string) => string }) {
  const { t } = ctx;
  return (
    <div className="lol-build lol-advice">
      {(b.tip || b.enemyTips.length > 0) && (
        <section className="lol-card err lol-splash" style={splash(b.opponent ?? "")}>
          <h4>
            <i className="ti ti-swords" aria-hidden="true" />
            {t.lolVs(name(b.opponent ?? ""))}
          </h4>
          <ul className="lol-tips">
            {b.tip && <li lang="en">{b.tip}</li>}
            {b.enemyTips.slice(0, b.tip ? 1 : 2).map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </section>
      )}
      {b.allyTips.length > 0 && (
        <section className="lol-card ok lol-splash" style={splash(b.champion)}>
          <h4>
            <i className="ti ti-user" aria-hidden="true" />
            {t.lolPlaying(name(b.champion))}
          </h4>
          <ul className="lol-tips">
            {b.allyTips.slice(0, 2).map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </section>
      )}
      {b.counters.length > 0 && (
        <section className="lol-card warn">
          <h4>
            <i className="ti ti-alert-triangle" aria-hidden="true" />
            {t.lolCounters}
          </h4>
          <ul className="lol-counters">
            {b.counters.slice(0, 5).map((c) => (
              <li key={c.name}>
                <Champ v={v} k={keyOf(c.name)} size={28} name={c.name} />
                <span>{c.name}</span>
                <b className={c.winRate < 0.45 ? "err" : c.winRate < 0.49 ? "warn" : ""}>{Math.round(c.winRate * 100)}%</b>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="w-sub lol-source">{t.lolSource}</p>
    </div>
  );
}

type Mine = { source: "history" | "ranked"; riotId: string; stats: LolMine | null; average: number | null; advice: LolAdvice[] };

/** Your own season with this champion, and what to work on. */
function MineView({ ctx, champion, position, name }: { ctx: Ctx; champion: string; position: LolPosition; name: string }) {
  const { t } = ctx;
  const want = `${champion}|${position}`;
  const [m, setM] = useState<{ for: string; d?: Mine; error?: string } | null>(null);
  useEffect(() => {
    let live = true;
    setM({ for: want });
    fetch(`/api/lol/me?${new URLSearchParams({ champion, position })}`)
      .then(async (res) => (res.ok ? res.json() : Promise.reject(new Error((await res.json().catch(() => ({})))?.error ?? String(res.status)))))
      .then((d) => live && setM({ for: want, d }), (e) => live && setM({ for: want, error: e.message }));
    return () => void (live = false);
  }, [want]);
  if (m?.for !== want || (!m.d && !m.error)) return <p className="w-sub">{t.loading}</p>;
  if (m.error) return <p className="w-sub lol-mine">{m.error === "no-client" ? t.lolMineNoClient : t.lolMineError}</p>;
  const { stats: s, average, advice, riotId, source } = m.d!;
  const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
  const has = !!s && s.games > 0;
  // the same lines the advice draws: green is fine, amber is worth work, red costs games
  const csGoal = position === "jungle" ? 5 : position === "support" ? null : 6.5;
  const tiles: { label: string; value: React.ReactNode; tone: string }[] = has
    ? [
        { label: t.lolGames, value: s.games, tone: "" },
        { label: t.lolKda, value: <>{s.kills}/{s.deaths}/{s.assists} <small>({s.kda})</small></>, tone: s.kda >= 3.5 ? "ok" : s.deaths > 6 || s.kda < 2 ? "err" : "" },
        { label: t.lolCsMin, value: s.csPerMin, tone: csGoal === null ? "" : s.csPerMin >= csGoal ? "ok" : "warn" },
        { label: t.lolDmgMin, value: s.damagePerMin, tone: "" },
        { label: t.lolWards, value: s.controlWards, tone: position === "jungle" || position === "support" ? (s.controlWards >= 2 ? "ok" : "warn") : "" },
      ]
    : [];
  const ahead = has && average !== null ? s.winRate - average : null;
  return (
    <section className="lol-you">
      <div className="lol-you-hero" style={{ "--splash": `url(https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champion}_0.jpg)` } as React.CSSProperties}>
        <span className="lol-you-name">
          <b>{name}</b>
          <small>
            <RoleIcon role={position} /> {source === "history" ? t.lolMineHistory(t.lolPositions[position]) : t.lolMineWho(riotId)}
          </small>
        </span>
        {has && (
          <span className={`lol-ring ${ahead === null ? "" : ahead >= 0 ? "ok" : "err"}`} style={{ "--p": s.winRate, "--avg": average ?? 0 } as React.CSSProperties}>
            <svg viewBox="0 0 80 80" aria-hidden="true">
              <circle cx="40" cy="40" r="34" pathLength="1" />
              <circle cx="40" cy="40" r="34" pathLength="1" className="fill" />
              {average !== null && <circle cx="40" cy="40" r="34" pathLength="1" className="avg" />}
            </svg>
            <b>{pct(s.winRate)}</b>
            <small>{t.lolWinRate}</small>
          </span>
        )}
        {ahead !== null && (
          <span className={`lol-you-vs ${ahead >= 0 ? "ok" : "err"}`}>
            {ahead >= 0 ? "+" : "−"}
            {Math.abs(Math.round(ahead * 1000) / 10)} · {t.lolAvg(pct(average!))}
          </span>
        )}
      </div>
      <div className="lol-you-body">
        {has && (
          <ul className="lol-you-stats">
            {tiles.map((x, i) => (
              <li key={x.label} className={x.tone} style={{ "--i": i } as React.CSSProperties}>
                <small>{x.label}</small>
                <b>{x.value}</b>
              </li>
            ))}
          </ul>
        )}
        <ul className="lol-you-advice">
          {advice.map((a, i) => (
            <li key={i} className={ADVICE_LOOK[a.code][1]} style={{ "--i": i + tiles.length } as React.CSSProperties}>
              <i className={`ti ti-${ADVICE_LOOK[a.code][0]}`} aria-hidden="true" />
              <span>{t.lolAdvice[a.code](a.value ?? 0)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** each piece of advice: its icon and whether it is good news, worth work, or costing games */
const ADVICE_LOOK: Record<LolAdvice["code"], [string, string]> = {
  few: ["info-circle", ""],
  comfort: ["trophy", "ok"],
  struggling: ["trending-down", "err"],
  deaths: ["skull", "err"],
  cs: ["coins", "warn"],
  wards: ["eye", "warn"],
  kda: ["flame", "ok"],
};

/** Your pool for this lane, best first against the enemy you chose: OP.GG's matchup this patch plus your own record. */
function PickView(props: { ctx: Ctx; v: string | undefined; position: LolPosition; enemy: string | null; name: (k: string) => string; head: React.ReactNode; onChoose: (k: string) => void }) {
  const { ctx, v, position, enemy, name } = props;
  const { t } = ctx;
  const want = `${position}|${enemy ?? ""}`;
  const [d, setD] = useState<{ for: string; picks?: LolPickOption[]; source?: "history" | "ranked"; error?: string } | null>(null);
  useEffect(() => {
    let live = true;
    setD({ for: want });
    fetch(`/api/lol/pick?${new URLSearchParams({ position, ...(enemy ? { enemy } : {}) })}`)
      .then(async (res) => (res.ok ? res.json() : Promise.reject(new Error((await res.json().catch(() => ({})))?.error ?? String(res.status)))))
      .then((r) => live && setD({ for: want, picks: r.picks, source: r.source }), (e) => live && setD({ for: want, error: e.message }));
    return () => void (live = false);
  }, [want]);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const ready = d?.for === want ? d : null;
  return (
    <div className="lol-pane lol-pickpane" key="pick">
      {props.head}
      <p className="lol-pick-title">{enemy ? t.lolPickVs(name(enemy), t.lolPositions[position]) : t.lolPickPool(t.lolPositions[position])}</p>
      {!ready?.picks && !ready?.error && <p className="w-sub">{enemy ? t.lolPickLoading : t.loading}</p>}
      {ready?.error && <p className="w-sub">{ready.error === "no-client" ? t.lolPickNoClient : ready.error === "not-found" ? t.lolPickOld : t.lolPickError}</p>}
      {ready?.picks?.length === 0 && <p className="w-sub">{t.lolPickEmpty(t.lolPositions[position])}</p>}
      {!!ready?.picks?.length && (
        <ol className="lol-picks">
          {ready.picks.map((p, i) => (
            <li key={p.key} style={{ "--i": i } as React.CSSProperties}>
              <button className={`lol-option${i === 0 ? " best" : ""}`} onClick={() => props.onChoose(p.key)} aria-label={`${name(p.key)}: ${t.lolPickChance(pct(p.score))}`}>
                <Champ v={v} k={p.key} size={44} />
                <span className="lol-option-text">
                  <b>
                    {p.tier !== null && (
                      <span className={`lol-tier t${p.tier}`} title={t.lolTierTitle(p.tier)}>
                        {TIERS[p.tier] ?? p.tier}
                      </span>
                    )}
                    {name(p.key)}
                    {i === 0 && <small className="lol-best">{t.lolPickBest}</small>}
                  </b>
                  <small className="w-sub">
                    {enemy ? (p.vsWinRate !== null ? `${t.lolVsShort} ${name(enemy)} ${pct(p.vsWinRate)} · ${p.vsGames} ${t.lolGames}` : t.lolPickNoVs) : p.laneWinRate !== null ? t.lolPickPatch(pct(p.laneWinRate)) : ""}
                  </small>
                  <small className="w-sub">{t.lolPickYou(pct(p.myWinRate), p.games)}</small>
                </span>
                <span className={`lol-score ${p.score >= 0.52 ? "good" : p.score < 0.48 ? "bad" : ""}`} title={t.lolPickChance(pct(p.score))}>
                  {pct(p.score)}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
      <p className="w-sub lol-source">{ready?.source === "ranked" ? t.lolPickSource : t.lolPickSourceHistory}</p>
    </div>
  );
}

export function LolFull({ ctx }: { ctx: Ctx }) {
  const s = ctx.live?.lol;
  const cat = useCatalog();
  const { t } = ctx;
  const a = auto(s);
  // your own choices win over what the game says, until the game changes its mind
  const [champion, setChampion] = useState<string | null>(null);
  const [position, setPosition] = useState<LolPosition | null>(null);
  const [rival, setRival] = useState<string | null>(null);
  const [picking, setPicking] = useState<"champion" | "rival" | null>(null);
  const [tab, setTab] = useState<"now" | "pick" | "build" | "tips" | "me">("now");
  useEffect(() => setPosition(null), [a.position]); // a role swap in champion select resets your pick
  useEffect(() => setChampion(null), [a.champion]);
  useEffect(() => setRival(null), [a.rival]);
  const c = champion ?? a.champion;
  const p = position ?? a.position ?? "mid";
  const r = rival ?? a.rival;
  const [build, setBuild] = useState<{ for: string; b?: LolBuild; error?: string } | null>(null);
  const want = c ? `${c}|${p}|${r ?? ""}` : "";
  useEffect(() => {
    if (!want) return;
    let live = true;
    setBuild({ for: want });
    const q = new URLSearchParams({ champion: c, position: p, ...(r ? { opponent: r } : {}) });
    fetch(`/api/lol/build?${q}`)
      .then(async (res) => (res.ok ? res.json() : Promise.reject(new Error((await res.json().catch(() => ({})))?.error ?? String(res.status)))))
      .then((b) => live && setBuild({ for: want, b }), (e) => live && setBuild({ for: want, error: e.message }));
    return () => void (live = false);
  }, [want]);
  const name = (k: string) => cat?.champions.find((x) => x.key === k)?.name ?? k;
  const keyOf = (n: string) => cat?.champions.find((x) => x.name.toLowerCase() === n.toLowerCase() || x.key.toLowerCase() === n.toLowerCase())?.key ?? "";
  const v = cat?.version;

  const matchEnemies = (s?.game?.enemies ?? s?.select?.enemies ?? []).map((x) => x.key).filter(Boolean);
  const [flashAt, setFlashAt] = useState<Record<string, number>>({});
  useEffect(() => setFlashAt({}), [s?.game?.enemies.map((x) => x.key).join()]); // a new match forgets the old Flashes
  if (picking && cat)
    return (
      <Picker
        ctx={ctx}
        cat={cat}
        only={picking === "rival" ? matchEnemies : undefined}
        role={picking === "rival" ? null : p} // a rival can come from any lane: all of them first, a role button narrows it
        onClose={() => setPicking(null)}
        onPick={(k) => (picking === "champion" ? setChampion(k) : setRival(k), setPicking(null))}
      />
    );
  const inGame = !!s?.game;
  // outside a match the page opens on choosing your champion; in one, on what is happening now
  const shown = !inGame && tab === "now" ? "pick" : inGame && tab === "pick" ? "now" : tab;
  const tabs = (
    <span className="lol-tabs" role="tablist">
      {(inGame ? (["now", "build", "tips", "me"] as const) : (["pick", "build", "tips", "me"] as const)).map((x) => (
        <button key={x} role="tab" aria-selected={shown === x} className={shown === x ? "on" : ""} onClick={() => setTab(x)}>
          {t.lolTabs[x]}
        </button>
      ))}
    </span>
  );
  const roleGroup = (
    <span className="lol-roles" role="group" aria-label={t.lolRole}>
        {POSITIONS.map((x) => (
          <button key={x} className={p === x ? "on" : ""} aria-pressed={p === x} aria-label={t.lolPositions[x]} title={t.lolPositions[x]} onClick={() => setPosition(x)}>
            <RoleIcon role={x} />
          </button>
        ))}
    </span>
  );
  const rivalChip = (
      <span className="lol-chip">
        <button className="lol-chip-main" onClick={() => setPicking("rival")}>
          {r ? <Champ v={v} k={r} size={28} /> : <i className="ti ti-swords" aria-hidden="true" />} {r ? `${t.lolVsShort} ${name(r)}` : t.lolPickRival}
        </button>
        {r && (
          <button className="ctl" aria-label={t.lolClearRival} onClick={() => setRival("")}>
            <i className="ti ti-x" aria-hidden="true" />
          </button>
        )}
      </span>
  );
  const controls = (
    <div className="lol-controls">
      <button className="lol-chip" onClick={() => setPicking("champion")}>
        <Champ v={v} k={c} size={28} /> {c ? name(c) : t.lolPickChampion}
      </button>
      {roleGroup}
      {rivalChip}
    </div>
  );
  const pane =
    shown === "pick" ? (
      <PickView
        ctx={ctx}
        v={v}
        position={p}
        enemy={r || null}
        name={name}
        // with no match the controls share the tabs' row, so the cards get the height
        head={
          s && (
            <div className="lol-controls">
              {roleGroup}
              {rivalChip}
            </div>
          )
        }
        onChoose={(k) => (setChampion(k), setTab("me"))}
      />
    ) : shown === "me" ? (
      <div className="lol-pane" key="me">
        {c ? <MineView ctx={ctx} champion={c} position={p} name={name(c)} /> : <p className="w-sub">{t.lolPickFirst}</p>}
      </div>
    ) : shown === "build" || shown === "tips" ? (
      <div className="lol-pane" key={shown}>
        {/* in a match the game already knows your champion; the rival is switched from "now" */}
        {!inGame && controls}
        {!c && <p className="w-sub">{t.lolPickFirst}</p>}
        {c && build?.for === want && !build.b && !build.error && <p className="w-sub">{t.loading}</p>}
        {build?.for === want && build.error && <p className="err">{t.lolNoData}</p>}
        {build?.for === want && build.b && v && (shown === "build" ? <BuildView ctx={ctx} b={build.b} v={v} name={name} /> : <TipsView ctx={ctx} b={build.b} v={v} name={name} keyOf={keyOf} />)}
      </div>
    ) : null;
  if (s?.game) {
    const g = s.game;
    const foe = g.enemies.find((x) => x.key === r);
    const alerts = alertsFrom(g, foe, flashAt);
    const me = g.allies.find((x) => x.me);
    const sum = (ps: LolPlayer[], f: (p: LolPlayer) => number) => ps.reduce((a, x) => a + f(x), 0);
    const goldDiff = sum(g.allies, (x) => x.itemGold) - sum(g.enemies, (x) => x.itemGold);
    const k = (n: number) => n.toLocaleString(ctx.locale, { notation: "compact", maximumFractionDigits: 1 });
    return (
      <div className="lol-game">
        <header className="w-title w-cap lol-cap">
          <span>
            <i className="ti ti-sword" aria-hidden="true" />
            {t.lolMatch} · {mmss(g.time)}
            <span className={goldDiff >= 0 ? "w-live" : "w-bad"}>
              {" "}
              · {goldDiff >= 0 ? "+" : "−"}
              {k(Math.abs(goldDiff))} {t.lolItemGold.toLowerCase()}
            </span>
          </span>
          {tabs}
        </header>
        {shown === "now" ? (
          <div className="lol-grid3 lol-pane" key="now">
            <section className="lol-me">
              {me && (
                <span className="lol-champ-row">
                  <Champ v={v} k={me.key} size={74} name={name(me.key)} />
                  <span>
                    <b>{name(me.key)}</b>
                    <small className="w-sub">
                      {me.position ? t.lolPositions[me.position] : t.lolNoRole} · {t.lolLevel(me.level)}
                    </small>
                    <span className="lol-kda-big">
                      {me.kills} / {me.deaths} / {me.assists}
                    </span>
                  </span>
                </span>
              )}
              {me && (
                <span className="lol-stats">
                  <span>
                    <small>{t.lolMinions}</small>
                    <b>{me.cs}</b>
                  </span>
                  <span>
                    <small>{t.lolGold}</small>
                    <b>{k(g.gold)}</b>
                  </span>
                  <span>
                    <small>{t.lolCsMin}</small>
                    <b>{g.time > 60 ? (me.cs / (g.time / 60)).toFixed(1) : "0"}</b>
                  </span>
                </span>
              )}
            </section>
            <section className="lol-objs">
              <span className="lol-obj">
                <small>
                  <i className="ti ti-flame" aria-hidden="true" />
                  {t.lolObj.dragon}
                </small>
                <b>{g.dragon !== null ? mmss(g.dragon) : "—"}</b>
              </span>
              <span className="lol-obj">
                <small>
                  <i className="ti ti-skull" aria-hidden="true" />
                  {t.lolObj.baron}
                </small>
                <b>{g.baron !== null ? mmss(g.baron) : "—"}</b>
              </span>
              <span className="lol-obj">
                <small>
                  <i className="ti ti-swords" aria-hidden="true" />
                  {t.lolKills}
                </small>
                <b>
                  {sum(g.allies, (x) => x.kills)} – {sum(g.enemies, (x) => x.kills)}
                </b>
              </span>
              <span className="lol-obj">
                <small>
                  <i className="ti ti-coins" aria-hidden="true" />
                  {t.lolItemGold}
                </small>
                <b className={goldDiff >= 0 ? "w-live" : "w-bad"}>
                  {goldDiff >= 0 ? "+" : "−"}
                  {k(Math.abs(goldDiff))}
                </b>
              </span>
            </section>
            <section className="lol-now">
              {alerts.length === 0 && <p className="w-sub">{t.lolNowEmpty}</p>}
              {/* the three most urgent fit without scrolling; the list is already ordered */}
              {alerts.slice(0, 3).map((a) => (
                <AlertRow key={a.id} ctx={ctx} a={a} name={name} hot={a.popup} />
              ))}
            </section>
            <RivalCard
              ctx={ctx}
              v={v}
              g={g}
              foe={foe}
              name={name}
              onPick={setRival}
              flashed={foe ? flashAt[foe.key] !== undefined && flashAt[foe.key]! + 300 > g.time : false}
              onFlash={() => foe && setFlashAt((f) => ({ ...f, [foe.key]: f[foe.key] !== undefined && f[foe.key]! + 300 > g.time ? -1000 : g.time }))}
            />
          </div>
        ) : (
          pane
        )}
      </div>
    );
  }
  if (!s)
    return (
      <div className="lol-full idle">
        <section className="lol-main">
          <span className="lol-head">
            {shown === "pick" ? (
              <span className="lol-controls">
                {roleGroup}
                {rivalChip}
              </span>
            ) : (
              <span className="w-sub lol-idle">
                <i className="ti ti-moon" aria-hidden="true" /> {t.lolIdle}
              </span>
            )}
            {tabs}
          </span>
          {pane}
        </section>
      </div>
    );
  return (
    <div className="lol-full">
      <section className="lol-side">
        {s.select && (
          <>
            <p className="lol-phase">
              {s.phase === "loading" ? t.lolLoading : `${t.lolSelect} · ${mmss(s.select.timeLeft)}`}
            </p>
            <Team v={v} picks={s.select.allies} label={t.lolAllies} />
            <Team v={v} picks={s.select.enemies} label={t.lolEnemies} onPick={setRival} rival={r} />
          </>
        )}
      </section>
      <section className="lol-main">
        {tabs}
        {pane}
      </section>
    </div>
  );
}

const ALERT_ICONS: Record<LolAlert["code"], string> = { dragon: "flame", baron: "skull", rivalDead: "skull", junglerDead: "trees", flash: "bolt", ahead: "swords", behind: "alert-triangle" };
const ALERT_TONE: Record<LolAlert["code"], string> = { dragon: "hot", baron: "hot", rivalDead: "ok", junglerDead: "ok", flash: "warn", ahead: "ok", behind: "err" };

function alertText(ctx: Ctx, a: LolAlert, name: (k: string) => string) {
  return ctx.t.lolAlert[a.code]({ champ: name(a.champ ?? ""), time: mmss(a.seconds ?? 0), gold: a.gold ?? 0, levels: a.levels ?? 0 });
}

function AlertRow({ ctx, a, name, hot }: { ctx: Ctx; a: LolAlert; name: (k: string) => string; hot: boolean }) {
  const [title, sub] = alertText(ctx, a, name);
  return (
    <div className={`lol-alert ${ALERT_TONE[a.code]} ${hot ? "urgent" : ""}`}>
      <i className={`ti ti-${ALERT_ICONS[a.code]}`} aria-hidden="true" />
      <span>
        <b>{title}</b>
        <small className="w-sub">{sub}</small>
      </span>
    </div>
  );
}

type Rival = { riotId: string; stats: LolMine | null; overall: LolMine | null; tags: LolRivalTag[] };
// weaknesses you can punish read green, threats red
const TAG_TONE: Record<LolRivalTag["code"], string> = { wards: "ok", deaths: "ok", new: "ok", losing: "ok", fights: "err", main: "err", winning: "err" };

/** Your lane rival as OP.GG knows them, plus a Flash you can mark. */
function RivalCard(props: { ctx: Ctx; v: string | undefined; g: LolGame; foe: LolPlayer | undefined; name: (k: string) => string; onPick: (k: string) => void; flashed: boolean; onFlash: () => void }) {
  const { ctx, v, g, foe, name } = props;
  const { t } = ctx;
  const want = foe?.riotId.includes("#") ? `${foe.riotId}|${foe.key}` : "";
  const [d, setD] = useState<{ for: string; r?: Rival; error?: string } | null>(null);
  useEffect(() => {
    if (!want || !foe) return;
    let live = true;
    setD({ for: want });
    fetch(`/api/lol/rival?${new URLSearchParams({ riotId: foe.riotId, champion: foe.key, ...(foe.position ? { position: foe.position } : {}) })}`)
      .then(async (res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((r) => live && setD({ for: want, r }), (e) => live && setD({ for: want, error: e.message }));
    return () => void (live = false);
  }, [want]);
  const r = d?.for === want ? d.r : undefined;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return (
    <section className="lol-rival">
      {!foe && <p className="w-sub">{t.lolRivalNone}</p>}
      {foe && (
        <>
          <span className="lol-line">
            <Champ v={v} k={foe.key} size={44} />
            <span className="lol-text">
              <b>{t.lolRivalTitle(name(foe.key))}</b>
              <small className="w-sub">{foe.riotId}</small>
              {r?.stats && <small className="w-sub">{t.lolRivalGames(r.stats.games, pct(r.stats.winRate))}</small>}
            </span>
          </span>
          {d?.for === want && !d.r && !d.error && <p className="w-sub">{t.lolRivalLoading}</p>}
          {d?.for === want && d.error && <p className="w-sub">{t.lolRivalError}</p>}
          {r && r.tags.length > 0 && (
            <span className="lol-tags">
              {r.tags.map((x) => (
                <span key={x.code} className={`lol-tag ${TAG_TONE[x.code]}`}>
                  {t.lolRivalTags[x.code](x.value)}
                </span>
              ))}
            </span>
          )}
          <button className={`lol-flash ${props.flashed ? "on" : ""}`} aria-pressed={props.flashed} onClick={props.onFlash}>
            <i className="ti ti-bolt" aria-hidden="true" /> {props.flashed ? t.lolFlashUndo : t.lolFlashUsed}
          </button>
        </>
      )}
      <div className="lol-team">
        <small className="w-sub">{t.lolEnemiesSwitch}</small>
        <span>
          {g.enemies.map((p) => (
            <button key={p.key} className={`lol-pick ${foe?.key === p.key ? "on" : ""}`} aria-pressed={foe?.key === p.key} onClick={() => props.onPick(p.key)}>
              <Champ v={v} k={p.key} size={32} name={name(p.key)} />
            </button>
          ))}
        </span>
      </div>
    </section>
  );
}

/** Timing alerts jump over whatever page is open, so you notice them mid-fight. */
export function LolPopup({ ctx }: { ctx: Ctx }) {
  const s = ctx.live?.lol;
  const cat = useCatalog();
  const seen = useRef(new Set<string>());
  const [shown, setShown] = useState<string | null>(null);
  const g = s?.game;
  const a = auto(s);
  const alerts = g ? alertsFrom(g, g.enemies.find((x) => x.key === a.rival)) : [];
  const ids = alerts.filter((x) => x.popup).map((x) => x.id).join();
  useEffect(() => {
    if (shown) return;
    const next = alerts.find((x) => x.popup && !seen.current.has(x.id));
    if (!next) return;
    seen.current.add(next.id);
    setShown(next.id);
    navigator.vibrate?.([200, 100, 200]);
  }, [ids, shown]);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(null), 7000);
    return () => clearTimeout(timer);
  }, [shown]);
  const now = alerts.find((x) => x.id === shown);
  if (!now) return null; // gone already, like a rival who respawned
  const name = (k: string) => cat?.champions.find((x) => x.key === k)?.name ?? k;
  const [title, sub] = alertText(ctx, now, name);
  return (
    <button className={`lol-popup ${ALERT_TONE[now.code]}`} role="alert" aria-label={`${title}. ${ctx.t.lolPopupClose}`} onClick={() => setShown(null)}>
      {now.champ ? <Champ v={cat?.version} k={now.champ} size={64} /> : <i className={`ti ti-${ALERT_ICONS[now.code]}`} aria-hidden="true" />}
      <span>
        <b>{title}</b>
        <small>{sub}</small>
      </span>
    </button>
  );
}
