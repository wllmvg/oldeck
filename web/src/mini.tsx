import type { ReactNode } from "react";
import { sky } from "./monitor";
import type { Item } from "./types";
import type { Ctx } from "./widgets";

const R = 42;
const C = 2 * Math.PI * R;
/** the ring is an open arc: three quarters of a circle, gap at the bottom */
const ARC = C * 0.75;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const pct = (v: number) => `${Math.round(clamp(v) * 100)}%`;
const gb = (b: number) => Math.round(b / 1024 ** 3);

/** An arc that fills with a 0..1 value, the number in its middle and the name under it like a key label; it turns red past `warn`. */
export function Ring({ value, label, text, sub, tone, warn = 0.85 }: { value: number | null; label: string; text?: string; sub?: string; tone?: string; warn?: number }) {
  const v = value === null ? 0 : clamp(value);
  return (
    <>
      <span
        className={`ring ${value !== null && v >= warn ? "hot" : ""}`}
        style={tone ? ({ "--tone": tone } as React.CSSProperties) : undefined}
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(v * 100)}
      >
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle className="ring-track" cx="50" cy="50" r={R} style={{ strokeDasharray: `${ARC} ${C}` }} />
          {v > 0 && <circle className="ring-fill" cx="50" cy="50" r={R} style={{ strokeDasharray: `${ARC * v} ${C}` }} />}
        </svg>
        <span className="ring-text">
          <b>{value === null ? "—" : (text ?? pct(v))}</b>
          {sub && <small>{sub}</small>}
        </span>
      </span>
      <span className="label">{label}</span>
    </>
  );
}

/** A big number with what it measures under it, for values that are not a share of something. */
function Stat({ icon, value, label }: { icon?: string; value: ReactNode; label: string }) {
  return (
    <span className="mini-stat">
      {icon && <i className={`ti ti-${icon}`} aria-hidden="true" />}
      <b>{value}</b>
      <small>{label}</small>
    </span>
  );
}

/** the main fixed drive, the one Windows lives on */
function mainDrive(ctx: Ctx) {
  const d = ctx.live?.storage?.drives;
  return d?.find((x) => x.name.toUpperCase() === "C:") ?? d?.find((x) => !x.removable) ?? null;
}

/** The data a widget shows when it only has one cell, or the gauges at any size; null to fall back to its usual card. */
export function Mini({ item, ctx }: { item: Item; ctx: Ctx }): ReactNode {
  const { t, locale, live } = ctx;
  const s = live?.system;
  switch (item.widget) {
    case "cpu":
      return <Ring value={s ? s.cpu : null} label={t.cpu} sub={s?.cpuTemp != null ? `${Math.round(s.cpuTemp)}°` : undefined} tone="var(--ic-media)" />;
    case "ram":
      return <Ring value={s ? s.ram.used / s.ram.total : null} label={t.ram} sub={s ? `${gb(s.ram.used)}/${gb(s.ram.total)} GB` : undefined} tone="var(--ic-ai)" />;
    case "gpu":
      return <Ring value={s?.gpu ? s.gpu.load / 100 : null} label={t.gpu} sub={s?.gpu?.temp != null ? `${Math.round(s.gpu.temp)}°` : undefined} tone="var(--ic-game)" />;
    case "disk": {
      const d = mainDrive(ctx);
      return <Ring value={d ? 1 - d.free / d.total : null} label={t.widgets.disk} sub={d ? `${d.name} ${gb(d.total - d.free)} GB` : undefined} tone="var(--ic-system)" warn={0.9} />;
    }
    case "system":
      return <Ring value={s ? s.cpu : null} label={t.cpu} />;
    case "storage": {
      const d = mainDrive(ctx);
      return <Ring value={d ? 1 - d.free / d.total : null} label={d?.name ?? item.label} warn={0.9} />;
    }
    case "mixer": {
      const m = live?.master;
      return <Ring value={m ? (m.mute ? 0 : m.volume) : null} label={t.widgets.mixer} text={m?.mute ? "—" : undefined} warn={2} />;
    }
    case "clock": {
      const now = new Date();
      return <Stat value={now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })} label={now.toLocaleDateString(locale, { weekday: "short", day: "numeric" })} />;
    }
    case "weather": {
      const w = live?.weather;
      return w ? <Stat icon={sky(w.code, w.day).icon} value={`${Math.round(w.temp)}°`} label={w.place} /> : null;
    }
    case "network": {
      const n = live?.network?.internet.last;
      return <Stat icon="world" value={n === null || n === undefined ? "—" : `${Math.round(n)}`} label="ms" />;
    }
    case "claude": {
      const b = live?.claude?.usage.block;
      if (!b) return null;
      const used = (Date.now() - b.start) / (b.resetAt - b.start);
      return <Ring value={used} label="5 h" warn={2} />;
    }
    case "nowplaying": {
      const art = live?.media?.art;
      return art ? <img className="mini-art" src={art} alt={live?.media?.title ?? ""} /> : null;
    }
    default:
      return null;
  }
}
