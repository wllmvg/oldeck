import { useEffect, useRef, useState } from "react";
import type { PressResult } from "./agent";
import type { Strings } from "./i18n";
import { OnAirFull, OnAirGlance } from "./onair";
import { SpeedFull, SpeedGlance, SystemFull, SystemGlance, WeatherFull, WeatherGlance } from "./monitor";
import { ClaudeFull, ClaudeGlance } from "./claude";
import { SpotifyFull, SpotifyGlance } from "./spotify";
import { DiscordFull, DiscordGlance } from "./discord";
import { SteamFull, SteamGlance } from "./steam";
import { StorageFull, StorageGlance } from "./storage";
import { NetworkFull, NetworkGlance } from "./network";
import { LolFull, LolGlance } from "./lol";
import { Mini } from "./mini";
import type { Ask, DiscordState, Item, LiveState, MediaInfo } from "./types";

/** What every widget gets: texts, the PC's live state and a way to ask the PC for something. */
export interface Ctx {
  t: Strings;
  locale: string;
  live: LiveState | null;
  /** Claude Code prompts waiting for an answer */
  asks: Ask[];
  /** the voice call on the PC's Discord; null when not set up */
  discord: DiscordState | null | undefined;
  send: (msg: object) => Promise<PressResult>;
}

function useNow(ms: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export const Title = ({ item }: { item: Item }) => (
  <span className="w-title">
    <i className={`ti ti-${item.icon}`} aria-hidden="true" />
    {item.label}
  </span>
);
const pct = (v: number) => `${Math.round(v * 100)}%`;

const GAUGES = new Set(["cpu", "ram", "gpu", "disk"]);

/** The quick view shown on the grid. */
export function Glance({ item, ctx }: { item: Item; ctx: Ctx }) {
  // one cell has no room for a card: show the one number that matters; gauges look like this at any size
  if (GAUGES.has(item.widget ?? "") || ((item.w ?? 1) === 1 && (item.h ?? 1) === 1)) {
    const m = Mini({ item, ctx });
    if (m) return <div className="mini">{m}</div>;
  }
  if (item.widget === "clock") return <ClockGlance item={item} locale={ctx.locale} />;
  if (item.widget === "system") return <SystemGlance item={item} ctx={ctx} />;
  if (item.widget === "weather") return <WeatherGlance item={item} ctx={ctx} />;
  if (item.widget === "speedtest") return <SpeedGlance item={item} ctx={ctx} />;
  if (item.widget === "onair") return <OnAirGlance item={item} ctx={ctx} />;
  if (item.widget === "claude") return <ClaudeGlance item={item} ctx={ctx} />;
  if (item.widget === "discord") return <DiscordGlance item={item} ctx={ctx} />;
  if (item.widget === "steam") return <SteamGlance item={item} ctx={ctx} />;
  if (item.widget === "storage") return <StorageGlance item={item} ctx={ctx} />;
  if (item.widget === "network") return <NetworkGlance item={item} ctx={ctx} />;
  if (item.widget === "lol") return <LolGlance item={item} ctx={ctx} />;
  if (item.widget === "spotify") return <SpotifyGlance item={item} ctx={ctx} />;
  if (item.widget === "nowplaying") {
    const m = ctx.live?.media;
    return (
      <div className="np">
        <Cover media={m} />
        <div className="np-info">
          <Title item={item} />
          <span className="np-title">{m?.title || ctx.t.nothingPlaying}</span>
          {m?.artist && <span className="w-sub np-artist">{m.artist}</span>}
          <Transport ctx={ctx} small />
        </div>
      </div>
    );
  }
  if (item.widget === "mixer") {
    const one = appSession(ctx, item);
    const master = ctx.live?.master;
    const v = item.app ? one : master && { volume: master.volume, mute: master.mute, pid: "master" as const, name: ctx.t.master };
    return (
      <>
        <Title item={item} />
        <span className="mix-row">
          <span className="w-value">{v ? (v.mute ? "—" : pct(v.volume)) : item.app && ctx.live ? "—" : "…"}</span>
          {v && <MuteButton ctx={ctx} target={v.pid} mute={v.mute} name={v.name} />}
        </span>
      </>
    );
  }
  return <Title item={item} />;
}

function ClockGlance({ item, locale }: { item: Item; locale: string }) {
  const now = useNow(1000);
  return (
    <>
      <Title item={item} />
      <span className="w-value">{now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}</span>
      <span className="w-sub">{now.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })}</span>
    </>
  );
}

/** The full plugin view, opened by tapping the widget. */
export function Full({ item, ctx }: { item: Item; ctx: Ctx }) {
  if (item.widget === "clock") return <ClockFull locale={ctx.locale} />;
  if (item.widget === "system" || item.widget === "cpu" || item.widget === "ram" || item.widget === "gpu") return <SystemFull ctx={ctx} />;
  if (item.widget === "weather") return <WeatherFull ctx={ctx} />;
  if (item.widget === "speedtest") return <SpeedFull ctx={ctx} />;
  if (item.widget === "onair") return <OnAirFull ctx={ctx} />;
  if (item.widget === "claude") return <ClaudeFull ctx={ctx} />;
  if (item.widget === "discord") return <DiscordFull ctx={ctx} />;
  if (item.widget === "steam") return <SteamFull ctx={ctx} />;
  if (item.widget === "storage" || item.widget === "disk") return <StorageFull ctx={ctx} />;
  if (item.widget === "network") return <NetworkFull ctx={ctx} />;
  if (item.widget === "lol") return <LolFull ctx={ctx} />;
  if (item.widget === "spotify") return <SpotifyFull ctx={ctx} />;
  if (item.widget === "nowplaying") {
    const m = ctx.live?.media;
    return (
      <div className="np-full">
        <Cover media={m} />
        <div className="np-full-info">
          <span className="np-full-title">{m?.title || ctx.t.nothingPlaying}</span>
          {m && <span className="np-full-sub">{[m.artist, m.album].filter(Boolean).join(" · ")}</span>}
          {m?.app && <span className="w-sub">{m.app}</span>}
          <Transport ctx={ctx} />
          {ctx.live && <Volume ctx={ctx} target="master" name={ctx.t.master} volume={ctx.live.master.volume} mute={ctx.live.master.mute} />}
        </div>
      </div>
    );
  }
  if (item.widget === "mixer") {
    const live = ctx.live;
    if (!live) return <p className="center">{ctx.t.loading}</p>;
    return (
      <div className="mixer">
        {item.app ? (
          appSessions(ctx, item).length === 0 && <p className="w-sub">{ctx.t.appSilent(item.app)}</p>
        ) : (
          <Volume ctx={ctx} target="master" name={ctx.t.master} volume={live.master.volume} mute={live.master.mute} />
        )}
        {!item.app && live.sessions.length === 0 && <p className="w-sub">{ctx.t.noAudio}</p>}
        {(item.app ? appSessions(ctx, item) : live.sessions).map((s) => (
          <Volume key={s.pid} ctx={ctx} target={s.pid} name={s.system ? ctx.t.systemSounds : s.name} volume={s.volume} mute={s.mute} />
        ))}
      </div>
    );
  }
  return null;
}

function ClockFull({ locale }: { locale: string }) {
  const now = useNow(1000);
  return (
    <div className="clock-full">
      <span className="clock-time">{now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
      <span className="clock-date">{now.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
    </div>
  );
}

function Cover({ media }: { media: MediaInfo | null | undefined }) {
  return <span className="cover">{media?.art ? <img src={media.art} alt="" /> : <i className="ti ti-music" aria-hidden="true" />}</span>;
}

function Transport({ ctx, small }: { ctx: Ctx; small?: boolean }) {
  const playing = ctx.live?.media?.playing;
  const btn = (command: string, icon: string, label: string) => (
    <button className="ctl" aria-label={label} onClick={() => ctx.send({ type: "media", command })}>
      <i className={`ti ti-${icon}`} aria-hidden="true" />
    </button>
  );
  return (
    <span className={`transport ${small ? "small" : ""}`}>
      {btn("prev", "player-skip-back", ctx.t.prev)}
      {btn("playpause", playing ? "player-pause" : "player-play", playing ? ctx.t.pause : ctx.t.play)}
      {btn("next", "player-skip-forward", ctx.t.next)}
    </span>
  );
}

function MuteButton({ ctx, target, mute, name }: { ctx: Ctx; target: "master" | number; mute: boolean; name: string }) {
  return (
    <button
      className={`ctl mute ${mute ? "on" : ""}`}
      aria-pressed={mute}
      aria-label={`${ctx.t.mute} ${name}`}
      onClick={() => ctx.send({ type: "volume", target, mute: !mute })}
    >
      <i className={`ti ti-${mute ? "volume-off" : "volume"}`} aria-hidden="true" />
    </button>
  );
}

const SEND_EVERY_MS = 80;

/** A volume slider that follows the finger locally and sends at most one change every 80 ms. */
/** The audio sessions of the app a volume widget is tied to; Windows names them after the process. */
const appSessions = (ctx: Ctx, item: Item) => (ctx.live?.sessions ?? []).filter((s) => !!item.app && s.name.toLowerCase() === item.app);
function appSession(ctx: Ctx, item: Item) {
  const s = appSessions(ctx, item)[0];
  return s && { volume: s.volume, mute: s.mute, pid: s.pid, name: s.name };
}

function Volume({ ctx, target, name, volume, mute }: { ctx: Ctx; target: "master" | number; name: string; volume: number; mute: boolean }) {
  const [local, setLocal] = useState<number | null>(null);
  const last = useRef(0);
  const trailing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const release = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => (clearTimeout(trailing.current), clearTimeout(release.current)), []);

  const change = (v: number) => {
    setLocal(v);
    const push = () => {
      last.current = performance.now();
      ctx.send({ type: "volume", target, volume: v });
    };
    clearTimeout(trailing.current);
    if (performance.now() - last.current >= SEND_EVERY_MS) push();
    else trailing.current = setTimeout(push, SEND_EVERY_MS);
    // once the finger rests, the PC's value takes over again
    clearTimeout(release.current);
    release.current = setTimeout(() => setLocal(null), 1500);
  };
  const v = local ?? volume;
  return (
    <div className="vol">
      <span className="vol-name">{name}</span>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(v * 100)}
        aria-label={`${ctx.t.volume} ${name}`}
        style={{ "--fill": `${v * 100}%` } as React.CSSProperties}
        onChange={(e) => change(Number(e.target.value) / 100)}
      />
      <span className="vol-pct">{mute ? "—" : pct(v)}</span>
      <MuteButton ctx={ctx} target={target} mute={mute} name={name} />
    </div>
  );
}
