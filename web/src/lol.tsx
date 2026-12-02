import { useEffect, useMemo, useState } from "react";
import type { Item, LolAdvice, LolBuild, LolChampion, LolMine, LolPlayer, LolPosition, LolState } from "./types";
import { Title, type Ctx } from "./widgets";

const POSITIONS: LolPosition[] = ["top", "jungle", "mid", "adc", "support"];
const POSITION_ICONS: Record<LolPosition, string> = { top: "sword", jungle: "trees", mid: "target", adc: "bow", support: "shield" };
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// the list and the icon version change once a patch: one fetch per page load
let catalog: Promise<{ version: string; champions: LolChampion[] }> | null = null;
function useCatalog() {
  const [c, setC] = useState<{ version: string; champions: LolChampion[] } | null>(null);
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
  if (s?.select) return { champion: s.select.champion, position: s.select.position, rival: null };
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
              <b>{t.lolSelect}</b>
              <small className="w-sub">
                {a.position ? t.lolPositions[a.position] : t.lolNoRole} · {mmss(s.select.timeLeft)}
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

function Picker({ ctx, cat, onPick, onClose }: { ctx: Ctx; cat: { version: string; champions: LolChampion[] }; onPick: (k: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return n ? cat.champions.filter((c) => c.name.toLowerCase().includes(n)) : cat.champions;
  }, [q, cat]);
  return (
    <div className="lol-picker">
      <span className="lol-picker-top">
        <input autoFocus value={q} placeholder={ctx.t.lolSearch} aria-label={ctx.t.lolSearch} onChange={(e) => setQ(e.target.value)} />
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
      {(b.tip || b.enemyTips.length > 0) && (
        <section>
          <h4>{t.lolVs(name(b.opponent ?? ""))}</h4>
          <ul className="lol-tips">
            {b.tip && <li lang="en">{b.tip}</li>}
            {b.enemyTips.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </section>
      )}
      {b.allyTips.length > 0 && (
        <section>
          <h4>{t.lolPlaying(name(b.champion))}</h4>
          <ul className="lol-tips">
            {b.allyTips.map((x, i) => (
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

  if (picking && cat)
    return (
      <Picker
        ctx={ctx}
        cat={cat}
        onClose={() => setPicking(null)}
        onPick={(k) => (picking === "champion" ? setChampion(k) : setRival(k), setPicking(null))}
      />
    );
  return (
    <div className="lol-full">
      <section className="lol-side">
        {!s && <p className="w-sub">{t.lolIdleLong}</p>}
        {s?.select && (
          <>
            <p className="lol-phase">
              {t.lolSelect} · {mmss(s.select.timeLeft)}
            </p>
            <Team v={v} picks={s.select.allies} label={t.lolAllies} />
            <Team v={v} picks={s.select.enemies} label={t.lolEnemies} onPick={setRival} rival={r} />
          </>
        )}
        {s?.game && (
          <>
            <GameLine ctx={ctx} me={s.game.allies.find((x) => x.me)} v={v} />
            <Timers ctx={ctx} />
            <Team v={v} picks={s.game.allies} label={t.lolAllies} />
            <Team v={v} picks={s.game.enemies} label={t.lolEnemies} onPick={setRival} rival={r} />
          </>
        )}
      </section>
      <section className="lol-main">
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
        <div className="lol-build-wrap">
          {!c && <p className="w-sub">{t.lolPickFirst}</p>}
          {c && <MineView ctx={ctx} champion={c} position={p} name={name(c)} />}
          {c && build?.for === want && !build.b && !build.error && <p className="w-sub">{t.loading}</p>}
          {build?.for === want && build.error && <p className="err">{t.lolNoData}</p>}
          {build?.for === want && build.b && v && <BuildView ctx={ctx} b={build.b} v={v} name={name} />}
        </div>
      </section>
    </div>
  );
}
