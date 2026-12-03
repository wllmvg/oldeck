import { useEffect, useMemo, useRef, useState } from "react";
import { alertsFrom, type LolAlert } from "./lolAlerts";
import type { Item, LolAdvice, LolBuild, LolChampion, LolGame, LolMine, LolPlayer, LolPosition, LolRivalTag, LolState } from "./types";
import { Title, type Ctx } from "./widgets";

const POSITIONS: LolPosition[] = ["top", "jungle", "mid", "adc", "support"];
const POSITION_ICONS: Record<LolPosition, string> = { top: "sword", jungle: "trees", mid: "target", adc: "bow", support: "shield" };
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
                <i className={`ti ti-${POSITION_ICONS[x]}`} aria-hidden="true" />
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

function Things({ v, items }: { v: string; items: { id: number; name: string }[] }) {
  return (
    <span className="lol-items">
      {items.map((it, i) => (
        <img key={i} src={itemIcon(v, it.id)} alt={it.name} title={it.name} width={32} height={32} />
      ))}
    </span>
  );
}

function BuildView({ ctx, b, v, name }: { ctx: Ctx; b: LolBuild; v: string; name: (k: string) => string }) {
  const { t } = ctx;
  return (
    <div className="lol-build">
      <p className="w-sub">
        {b.winRate !== null && `${Math.round(b.winRate * 1000) / 10}% ${t.lolWins} · `}
        {b.games.toLocaleString(ctx.locale)} {t.lolGames}
        {b.laneAdvantage && ` · ${t.lolAdvantage(name(b.laneAdvantage) || b.laneAdvantage)}`}
      </p>
      {b.runes && (
        <section>
          <h4>{t.lolRunes}</h4>
          <p>
            <b>{b.runes.primary}:</b> {b.runes.primaryRunes.join(", ")}
            <br />
            <b>{b.runes.secondary}:</b> {b.runes.secondaryRunes.join(", ")}
          </p>
        </section>
      )}
      <section className="lol-row">
        <div>
          <h4>{t.lolSpells}</h4>
          <p>{b.spells.map((s) => s.name).join(" + ")}</p>
        </div>
        <div>
          <h4>{t.lolStart}</h4>
          <Things v={v} items={b.starter} />
        </div>
      </section>
      <section className="lol-row">
        <div>
          <h4>{t.lolCore}</h4>
          <Things v={v} items={b.core} />
        </div>
        <div>
          <h4>{t.lolBoots}</h4>
          <Things v={v} items={b.boots} />
        </div>
      </section>
      {b.skills.length > 0 && (
        <section>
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
function TipsView({ ctx, b, name }: { ctx: Ctx; b: LolBuild; name: (k: string) => string }) {
  const { t } = ctx;
  return (
    <div className="lol-build lol-advice">
      {(b.tip || b.enemyTips.length > 0) && (
        <section>
          <h4>{t.lolVs(name(b.opponent ?? ""))}</h4>
          <ul className="lol-tips">
            {b.tip && <li lang="en">{b.tip}</li>}
            {b.enemyTips.slice(0, b.tip ? 1 : 2).map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </section>
      )}
      {b.allyTips.length > 0 && (
        <section>
          <h4>{t.lolPlaying(name(b.champion))}</h4>
          <ul className="lol-tips">
            {b.allyTips.slice(0, 2).map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </section>
      )}
      {b.counters.length > 0 && (
        <section>
          <h4>{t.lolCounters}</h4>
          <p>{b.counters.map((c) => `${name(c.name) || c.name} (${Math.round(c.winRate * 100)}%)`).join(", ")}</p>
        </section>
      )}
      <p className="w-sub lol-source">{t.lolSource}</p>
    </div>
  );
}

type Mine = { riotId: string; stats: LolMine | null; average: number | null; advice: LolAdvice[] };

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
  if (m?.for !== want || (!m.d && !m.error)) return null; // the build below already says "loading"
  if (m.error) return <p className="w-sub lol-mine">{m.error === "no-client" ? t.lolMineNoClient : t.lolMineError}</p>;
  const { stats: s, average, advice, riotId } = m.d!;
  const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
  return (
    <section className="lol-mine">
      <h4>{t.lolMine(name)}</h4>
      <p className="w-sub">{t.lolMineWho(riotId)}</p>
      {s && s.games > 0 && (
        <dl className="lol-mine-stats">
          <dt>{t.lolGames}</dt>
          <dd>{s.games}</dd>
          <dt>{t.lolWinRate}</dt>
          <dd title={average !== null ? t.lolAvg(pct(average)) : undefined}>{pct(s.winRate)}</dd>
          <dt>{t.lolKda}</dt>
          <dd>
            {s.kills}/{s.deaths}/{s.assists} ({s.kda})
          </dd>
          <dt>{t.lolCsMin}</dt>
          <dd>{s.csPerMin}</dd>
          <dt>{t.lolDmgMin}</dt>
          <dd>{s.damagePerMin}</dd>
          <dt>{t.lolWards}</dt>
          <dd>{s.controlWards}</dd>
        </dl>
      )}
      {average !== null && s && s.games > 0 && <p className="w-sub">{t.lolAvg(pct(average))}</p>}
      <ul className="lol-tips">
        {advice.map((a, i) => (
          <li key={i}>{t.lolAdvice[a.code](a.value ?? 0)}</li>
        ))}
      </ul>
    </section>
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
  const [tab, setTab] = useState<"now" | "build" | "tips" | "me">("now");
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
        role={p}
        onClose={() => setPicking(null)}
        onPick={(k) => (picking === "champion" ? setChampion(k) : setRival(k), setPicking(null))}
      />
    );
  const inGame = !!s?.game;
  const shown = !inGame && tab === "now" ? "build" : tab;
  const tabs = (
    <span className="lol-tabs" role="tablist">
      {(inGame ? (["now", "build", "tips", "me"] as const) : (["build", "tips", "me"] as const)).map((x) => (
        <button key={x} role="tab" aria-selected={shown === x} className={shown === x ? "on" : ""} onClick={() => setTab(x)}>
          {t.lolTabs[x]}
        </button>
      ))}
    </span>
  );
  const controls = (
    <div className="lol-controls">
      <button className="lol-chip" onClick={() => setPicking("champion")}>
        <Champ v={v} k={c} size={28} /> {c ? name(c) : t.lolPickChampion}
      </button>
      <span className="lol-roles" role="group" aria-label={t.lolRole}>
        {POSITIONS.map((x) => (
          <button key={x} className={p === x ? "on" : ""} aria-pressed={p === x} aria-label={t.lolPositions[x]} title={t.lolPositions[x]} onClick={() => setPosition(x)}>
            <i className={`ti ti-${POSITION_ICONS[x]}`} aria-hidden="true" />
          </button>
        ))}
      </span>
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
    </div>
  );
  const pane =
    shown === "me" ? (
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
        {build?.for === want && build.b && v && (shown === "build" ? <BuildView ctx={ctx} b={build.b} v={v} name={name} /> : <TipsView ctx={ctx} b={build.b} name={name} />)}
      </div>
    ) : null;
  if (s?.game) {
    const g = s.game;
    const foe = g.enemies.find((x) => x.key === r);
    const alerts = alertsFrom(g, foe, flashAt);
    return (
      <div className="lol-game">
        <header className="lol-head">
          <GameLine ctx={ctx} me={g.allies.find((x) => x.me)} v={v} />
          <Timers ctx={ctx} />
          {tabs}
        </header>
        {shown === "now" ? (
          <div className="lol-coach lol-pane" key="now">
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
  return (
    <div className="lol-full">
      <section className="lol-side">
        {!s && <p className="w-sub">{t.lolIdleLong}</p>}
        {s?.select && (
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
