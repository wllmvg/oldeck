import { useEffect, useState } from "react";
import type { Strings } from "./i18n";
import type { Item, LiveState } from "./types";
import type { Ctx } from "./widgets";
import { Ring } from "./mini";

type System = NonNullable<LiveState["system"]>;
type Weather = NonNullable<LiveState["weather"]>;
type Speed = LiveState["speed"];

const num = (locale: string, v: number, digits = 0) => v.toLocaleString(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits });
const pct = (v: number) => `${Math.round(v * 100)}%`;
const gb = (locale: string, bytes: number) => num(locale, bytes / 1024 ** 3, 1);
/** bytes per second → "1,2 MB/s" */
export function rate(locale: string, b: number) {
  if (b >= 1024 ** 2) return `${num(locale, b / 1024 ** 2, 1)} MB/s`;
  if (b >= 1024) return `${num(locale, b / 1024, 0)} KB/s`;
  return `${num(locale, b, 0)} B/s`;
}
const mbps = (locale: string, bits: number) => num(locale, bits / 1e6, bits < 1e7 ? 1 : 0);
function uptime(s: number) {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}
/** The hottest PC reading available, for the weather comparison. */
const pcTemp = (s: System | null | undefined) => s?.cpuTemp ?? s?.gpu?.temp ?? null;

/** WMO code → icon and text key. */
export function sky(code: number, day: boolean): { icon: string; key: keyof Strings["weatherCodes"] } {
  if (code === 0) return { icon: day ? "sun" : "moon", key: "clear" };
  if (code <= 2) return { icon: day ? "cloud-sun" : "cloud-moon", key: "partly" };
  if (code === 3) return { icon: "cloud", key: "cloudy" };
  if (code <= 48) return { icon: "mist", key: "fog" };
  if (code <= 57) return { icon: "cloud-rain", key: "drizzle" };
  if (code <= 67) return { icon: "cloud-rain", key: "rain" };
  if (code <= 77 || code === 85 || code === 86) return { icon: "snowflake", key: "snow" };
  if (code <= 82) return { icon: "cloud-rain", key: "showers" };
  return { icon: "cloud-storm", key: "storm" };
}

const Title = ({ item }: { item: Item }) => (
  <span className="w-title">
    <i className={`ti ti-${item.icon}`} aria-hidden="true" />
    {item.label}
  </span>
);

function Meter({ label, value, text }: { label: string; value: number; text: string }) {
  return (
    <div className="meter">
      <span className="meter-label">{label}</span>
      <span className="meter-bar" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
        <span style={{ width: pct(Math.min(1, value)) }} data-hot={value >= 0.85 ? "" : undefined} />
      </span>
      <span className="meter-text">{text}</span>
    </div>
  );
}

// ---------- status bar ----------

/** one reading of the status bar: icon, name and number over a thin bar that turns red near full */
function Gauge({ icon, label, value, tone, hot = 0.85, extra }: { icon: string; label: string; value: number | null; tone: string; hot?: number; extra?: string }) {
  const v = value === null ? null : Math.max(0, Math.min(1, value));
  return (
    <div className="st-g" style={{ "--tone": v !== null && v >= hot ? "var(--err)" : tone } as React.CSSProperties}>
      <span className="st-h">
        <i className={`ti ti-${icon}`} aria-hidden="true" />
        <span className="st-l">{label}</span>
        <b>{v === null ? "—" : pct(v)}</b>
        {extra && <small>{extra}</small>}
      </span>
      <span className="st-bar" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v === null ? undefined : Math.round(v * 100)}>
        <span style={{ width: v === null ? 0 : pct(v) }} />
      </span>
    </div>
  );
}

/** Home's top strip: the time, each part's load, the fullest fixed disks and the volume, side by side. */
export function StatusGlance({ ctx }: { ctx: Ctx }) {
  const { t, locale, live } = ctx;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 5000);
    return () => clearInterval(id);
  }, []);
  const s = live?.system;
  const m = live?.master;
  // fullest first: with three or more disks the two that need attention stay, the rest is a count
  const drives = (live?.storage?.drives ?? [])
    .filter((d) => !d.removable && d.total > 0)
    .map((d) => ({ name: d.name, used: 1 - d.free / d.total }))
    .sort((a, b) => b.used - a.used);
  const more = drives.length - 2;
  return (
    <div className="status-bar">
      <span className="st-clock">
        <b>{now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}</b>
        <small>
          {now.toLocaleDateString(locale, { weekday: "long" })}
          <br />
          {now.toLocaleDateString(locale, { day: "numeric", month: "short" })}
        </small>
      </span>
      <Gauge icon="cpu" label={t.cpu} value={s ? s.cpu : null} tone="var(--ic-media)" extra={s?.cpuTemp != null ? `${Math.round(s.cpuTemp)}°` : undefined} />
      {s?.gpu && <Gauge icon="device-desktop-analytics" label={t.gpu} value={s.gpu.load / 100} tone="var(--ic-game)" extra={`${Math.round(s.gpu.temp)}°`} />}
      <Gauge icon="device-sd-card" label={t.ram} value={s ? s.ram.used / s.ram.total : null} tone="var(--ic-ai)" />
      <div className="st-disks">
        <span className="st-h">
          <i className="ti ti-database" aria-hidden="true" />
          <span className="st-l">{t.statusDisks}</span>
          {more > 0 && <small>+{more}</small>}
        </span>
        {drives.length === 0 && <b className="st-none">—</b>}
        {drives.slice(0, 2).map((d) => (
          <span key={d.name} className="st-disk" style={{ "--tone": d.used >= 0.9 ? "var(--err)" : d.used >= 0.75 ? "var(--warn, #fbbf24)" : "var(--ok)" } as React.CSSProperties}>
            <em>{d.name}</em>
            <span className="st-bar" role="meter" aria-label={d.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(d.used * 100)}>
              <span style={{ width: pct(d.used) }} />
            </span>
            <b>{pct(d.used)}</b>
          </span>
        ))}
      </div>
      <Gauge icon={m?.mute ? "volume-off" : "volume"} label={t.widgets.mixer} value={m ? (m.mute ? 0 : m.volume) : null} tone="var(--accent)" hot={2} />
    </div>
  );
}

// ---------- system ----------

export function SystemGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const s = ctx.live?.system;
  const { t, locale } = ctx;
  const cpu = useHistory(s?.cpu);
  if (!s)
    return (
      <>
        <Title item={item} />
        <span className="w-sub">{t.loading}</span>
      </>
    );
  const temp = pcTemp(s);
  // the panel's four numbers: the load of each part and the hottest reading
  const parts: { label: string; value: number; tone: string; text?: string; warn?: number }[] = [
    { label: t.cpu, value: s.cpu, tone: "var(--ic-media)" },
    ...(s.gpu ? [{ label: t.gpu, value: s.gpu.load / 100, tone: "var(--ic-game)" }] : []),
    { label: t.ram, value: s.ram.used / s.ram.total, tone: "var(--ic-ai)" },
    ...(temp !== null ? [{ label: t.temp, value: temp / 100, text: `${num(locale, temp)}°`, tone: "var(--ic-system)", warn: 0.8 }] : []),
  ];
  const head = (right?: React.ReactNode) => (
    <span className="w-title w-cap">
      <span>
        <i className={`ti ti-${item.icon}`} aria-hidden="true" />
        {item.label}
      </span>
      {right}
    </span>
  );
  if ((item.w ?? 1) >= 4)
    return (
      <>
        {head(
          <span>
            {t.uptime} {uptime(s.uptime)}
          </span>,
        )}
        <div className="sys-rings">
          {parts.map((p) => (
            <div key={p.label} className="sys-ring">
              <Ring value={p.value} label={p.label} text={p.text} tone={p.tone} warn={p.warn} />
            </div>
          ))}
        </div>
        <span className="w-title w-cap">
          <span>{t.cpu} · 1 min</span>
          <span>
            ↓ {rate(locale, s.net.down)} · ↑ {rate(locale, s.net.up)}
          </span>
        </span>
        <Spark values={cpu} label={`${t.cpu} ${pct(s.cpu)}`} />
      </>
    );
  return (
    <>
      {head()}
      <div className="sys-minis">
        {parts.map((p) => (
          <div key={p.label} style={{ "--tone": p.tone } as React.CSSProperties}>
            {p.label}
            <b>{p.text ?? pct(p.value)}</b>
            <span className="mx-bar">
              <span style={{ width: pct(Math.min(1, p.value)) }} />
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

const HISTORY = 60;
/** Keeps the last readings of a value while the view is open, for a small chart. */
function useHistory(value: number | undefined) {
  const [list, setList] = useState<number[]>([]);
  useEffect(() => {
    if (value !== undefined) setList((l) => [...l.slice(-(HISTORY - 1)), value]);
  }, [value]);
  return list;
}

function Spark({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(1, ...values);
  const points = values.map((v, i) => `${(i / (HISTORY - 1)) * 100},${30 - (v / max) * 28}`).join(" ");
  return (
    <svg className="spark" viewBox="0 0 100 30" preserveAspectRatio="none" role="img" aria-label={label}>
      {values.length > 1 && <polyline points={points} />}
    </svg>
  );
}

export function SystemFull({ ctx }: { ctx: Ctx }) {
  const s = ctx.live?.system;
  const { t, locale } = ctx;
  const down = useHistory(s?.net.down);
  const up = useHistory(s?.net.up);
  const cpu = useHistory(s?.cpu);
  if (!s) return <p className="center">{t.loading}</p>;
  return (
    <div className="sys-full">
      <section>
        <Meter label={t.cpu} value={s.cpu} text={pct(s.cpu)} />
        <Spark values={cpu} label={`${t.cpu} ${pct(s.cpu)}`} />
        <Meter label={t.ram} value={s.ram.used / s.ram.total} text={`${gb(locale, s.ram.used)} / ${gb(locale, s.ram.total)} GB`} />
        {s.gpu && <Meter label={t.gpu} value={s.gpu.load / 100} text={`${s.gpu.load}%`} />}
        <p className="w-sub">
          {t.uptime} {uptime(s.uptime)}
        </p>
      </section>
      <section>
        <h2>{t.network}</h2>
        <div className="net-row">
          <span>
            <i className="ti ti-arrow-down" aria-hidden="true" /> {t.download}
          </span>
          <b>{rate(locale, s.net.down)}</b>
        </div>
        <Spark values={down} label={`${t.download} ${rate(locale, s.net.down)}`} />
        <div className="net-row">
          <span>
            <i className="ti ti-arrow-up" aria-hidden="true" /> {t.upload}
          </span>
          <b>{rate(locale, s.net.up)}</b>
        </div>
        <Spark values={up} label={`${t.upload} ${rate(locale, s.net.up)}`} />
      </section>
      <section>
        <h2>{t.temps}</h2>
        <div className="temps">
          <span>
            {t.cpu} <b>{s.cpuTemp !== null ? `${num(locale, s.cpuTemp)}°` : "—"}</b>
          </span>
          <span>
            {t.gpu} <b>{s.gpu ? `${s.gpu.temp}°` : "—"}</b>
          </span>
        </div>
        {s.cpuTemp === null && <p className="w-sub hint">{t.cpuTempHint}</p>}
      </section>
    </div>
  );
}

// ---------- weather ----------

export function WeatherGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const w = ctx.live?.weather;
  const { t, locale } = ctx;
  if (!w)
    return (
      <>
        <Title item={item} />
        <span className="w-sub">{t.noWeather}</span>
      </>
    );
  const k = sky(w.code, w.day);
  return (
    <>
      <span className="w-title w-cap">
        <span>
          <i className="ti ti-map-pin" aria-hidden="true" />
          {w.place}
        </span>
      </span>
      <span className="wx-now">
        <i className={`ti ti-${k.icon}`} aria-hidden="true" />
        <span>
          <span className="w-big">{num(locale, w.temp)}°</span>
          <span className="w-sub">
            {t.weatherCodes[k.key]} · {num(locale, w.max)}° / {num(locale, w.min)}°
          </span>
        </span>
      </span>
      {(item.h ?? 1) > 1 && (
        <span className="wx-row">
          <span>
            {t.feels}
            <i className="ti ti-temperature" aria-hidden="true" />
            <b>{num(locale, w.feels)}°</b>
          </span>
          <span>
            {t.humidity}
            <i className="ti ti-droplet" aria-hidden="true" />
            <b>{w.humidity}%</b>
          </span>
          <span>
            {t.wind}
            <i className="ti ti-wind" aria-hidden="true" />
            <b>{num(locale, w.wind)}</b>
          </span>
        </span>
      )}
    </>
  );
}

export function WeatherFull({ ctx }: { ctx: Ctx }) {
  const w = ctx.live?.weather;
  const { t, locale } = ctx;
  if (!w) return <p className="center">{t.noWeather}</p>;
  const k = sky(w.code, w.day);
  const pc = pcTemp(ctx.live?.system);
  const diff = pc === null ? null : Math.round(pc - w.temp);
  return (
    <div className="wx-full">
      <section className="wx-main">
        <i className={`ti ti-${k.icon}`} aria-hidden="true" />
        <span className="wx-temp">{num(locale, w.temp)}°</span>
        <span className="wx-desc">
          {t.weatherCodes[k.key]} · {w.place}
        </span>
        <dl className="wx-facts">
          <div>
            <dt>{t.feels}</dt>
            <dd>{num(locale, w.feels)}°</dd>
          </div>
          <div>
            <dt>{t.today}</dt>
            <dd>
              {num(locale, w.min)}° / {num(locale, w.max)}°
            </dd>
          </div>
          <div>
            <dt>{t.humidity}</dt>
            <dd>{w.humidity}%</dd>
          </div>
          <div>
            <dt>{t.wind}</dt>
            <dd>{num(locale, w.wind)} km/h</dd>
          </div>
        </dl>
      </section>
      <section className="wx-compare">
        <div className="vs">
          <span>
            <small>{t.outside}</small>
            <b>{num(locale, w.temp)}°</b>
          </span>
          <span className="vs-sep" aria-hidden="true">
            vs
          </span>
          <span>
            <small>{ctx.live?.system?.cpuTemp != null ? t.cpu : t.gpu}</small>
            <b>{pc === null ? "—" : `${num(locale, pc)}°`}</b>
          </span>
        </div>
        {diff !== null && <p>{(diff >= 0 ? t.pcWarmer : t.pcCooler).replace("{d}", String(Math.abs(diff)))}</p>}
      </section>
    </div>
  );
}

// ---------- speed test ----------

const running = (s: Speed) => s.phase === "ping" || s.phase === "down" || s.phase === "up";

function SpeedNumbers({ s, locale, t }: { s: Speed; locale: string; t: Strings }) {
  return (
    <dl className="speed-nums">
      <div>
        <dt>
          <i className="ti ti-arrow-down" aria-hidden="true" /> {t.download}
        </dt>
        <dd>{s.down !== undefined ? mbps(locale, s.down) : "—"}</dd>
      </div>
      <div>
        <dt>
          <i className="ti ti-arrow-up" aria-hidden="true" /> {t.upload}
        </dt>
        <dd>{s.up !== undefined ? mbps(locale, s.up) : "—"}</dd>
      </div>
      <div>
        <dt>{t.ping}</dt>
        <dd>{s.ping !== undefined ? `${s.ping}` : "—"}</dd>
      </div>
    </dl>
  );
}

function Status({ s, t }: { s: Speed; t: Strings }) {
  if (running(s)) return <>{t.testing[s.phase as keyof Strings["testing"]]}</>;
  if (s.phase === "error") return <>{`${t.testFailed}: ${s.error ?? ""}`}</>;
  return null;
}

/** "hace 5 min" */
function ago(locale: string, at: number) {
  const m = Math.round((Date.now() - at) / 60_000);
  const f = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  return m < 60 ? f.format(-m, "minute") : m < 1440 ? f.format(-Math.round(m / 60), "hour") : f.format(-Math.round(m / 1440), "day");
}
// shortcut: the dial tops out at a fixed 300 Mbps, make it follow the plan's speed if faster lines look pinned
const DIAL_MAX = 300e6;

export function SpeedGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const s = ctx.live?.speed ?? { phase: "idle" as const };
  const { t, locale } = ctx;
  const busy = running(s);
  const val = (v: number | undefined, f: (v: number) => string) => (v !== undefined ? f(v) : busy ? "…" : "—");
  const run = (
    <button className={(item.h ?? 1) > 1 ? "btn primary sp-run" : "ctl sp-run"} aria-label={t.runTest} disabled={busy} onClick={() => ctx.send({ type: "speedtest" })}>
      <i className={`ti ti-${busy ? "loader-2 spin" : "refresh"}`} aria-hidden="true" />
      {(item.h ?? 1) > 1 && t.runTest}
    </button>
  );
  const status = busy || s.phase === "error" ? <Status s={s} t={t} /> : s.at ? ago(locale, s.at) : t.neverTested;
  const head = (
    <span className="w-title w-cap">
      <span>
        <i className={`ti ti-${item.icon}`} aria-hidden="true" />
        {item.label}
      </span>
      <span aria-live="polite">{status}</span>
    </span>
  );
  if ((item.h ?? 1) > 1) {
    const v = Math.min(1, (s.down ?? 0) / DIAL_MAX);
    return (
      <>
        {head}
        <div className="sp-semi">
          <svg viewBox="0 0 120 66" aria-hidden="true">
            <path d="M 10 60 A 50 50 0 0 1 110 60" pathLength={1} className="sp-track" />
            {v > 0 && <path d="M 10 60 A 50 50 0 0 1 110 60" pathLength={1} className="sp-fill" style={{ strokeDasharray: `${v} 1` }} />}
          </svg>
          <span className="sp-in">
            <span className="w-big">
              {val(s.down, (x) => mbps(locale, x))}
              <small>Mbps</small>
            </span>
            <span className="w-sub">{t.download}</span>
          </span>
        </div>
        <div className="sp-stats">
          <span>
            <small>
              <i className="ti ti-arrow-up" aria-hidden="true" />
              {t.upload}
            </small>
            <b>{val(s.up, (x) => mbps(locale, x))}</b>
          </span>
          <span>
            <small>
              <i className="ti ti-activity" aria-hidden="true" />
              {t.ping}
            </small>
            <b>{val(s.ping, (x) => num(locale, x))}</b>
          </span>
          {run}
        </div>
      </>
    );
  }
  return (
    <>
      {head}
      <div className="sp-stats">
        <span>
          <small>
            <i className="ti ti-arrow-down" aria-hidden="true" />
            Mbps
          </small>
          <b>{val(s.down, (x) => mbps(locale, x))}</b>
        </span>
        <span>
          <small>
            <i className="ti ti-arrow-up" aria-hidden="true" />
            Mbps
          </small>
          <b>{val(s.up, (x) => mbps(locale, x))}</b>
        </span>
        <span>
          <small>
            <i className="ti ti-activity" aria-hidden="true" />
            ms
          </small>
          <b>{val(s.ping, (x) => num(locale, x))}</b>
        </span>
        {run}
      </div>
    </>
  );
}

export function SpeedFull({ ctx }: { ctx: Ctx }) {
  const s = ctx.live?.speed ?? { phase: "idle" as const };
  const { t, locale } = ctx;
  const busy = running(s);
  return (
    <div className="speed-full">
      <SpeedNumbers s={s} locale={locale} t={t} />
      <p className="w-sub">Mbps · ms</p>
      <button className="btn primary big" disabled={busy} onClick={() => ctx.send({ type: "speedtest" })}>
        <i className={`ti ti-${busy ? "loader-2 spin" : "gauge"}`} aria-hidden="true" />
        {busy ? <Status s={s} t={t} /> : s.at ? t.runAgain : t.runTest}
      </button>
      <p className="w-sub" aria-live="polite">
        {s.phase === "error" ? <Status s={s} t={t} /> : s.at ? `${t.lastTest}: ${new Date(s.at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}` : null}
      </p>
      <p className="w-sub hint">{t.speedNote}</p>
    </div>
  );
}
