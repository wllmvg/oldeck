import { useEffect, useRef, useState } from "react";
import type { PressResult } from "./agent";
import type { Strings } from "./i18n";
import { OnAirFull, OnAirGlance } from "./onair";
import { SpeedFull, SpeedGlance, StatusGlance, SystemFull, SystemGlance, WeatherFull, WeatherGlance } from "./monitor";
import { ClaudeFull, ClaudeGlance } from "./claude";
import { BrowserGlance, SitesGlance } from "./browser";
import { SpotifyFull, SpotifyGlance } from "./spotify";
import { DiscordFull, DiscordGlance, SoundsFull, SoundsGlance } from "./discord";
import { SteamFull, SteamGlance } from "./steam";
import { StorageFull, StorageGlance } from "./storage";
import { NetworkFull, NetworkGlance } from "./network";
import { LolFull, LolGlance } from "./lol";
import { BranchesGlance, GitGlance, ServersGlance, TasksGlance } from "./dev";
import { Mini } from "./mini";
import type { Ask, DiscordSound, DiscordState, Item, LiveState, MediaInfo } from "./types";

/** What every widget gets: texts, the PC's live state and a way to ask the PC for something. */
export interface Ctx {
  t: Strings;
  locale: string;
  live: LiveState | null;
  /** Claude Code prompts waiting for an answer */
  asks: Ask[];
  /** the voice call on the PC's Discord; null when not set up */
  discord: DiscordState | null | undefined;
  /** the soundboard sounds Discord lets you play */
  sounds?: DiscordSound[];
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
  if (item.widget === "clock") return <ClockGlance item={item} locale={ctx.locale} place={ctx.live?.weather?.place} />;
  if (item.widget === "system") return <SystemGlance item={item} ctx={ctx} />;
  if (item.widget === "status") return <StatusGlance ctx={ctx} />;
  if (item.widget === "weather") return <WeatherGlance item={item} ctx={ctx} />;
  if (item.widget === "speedtest") return <SpeedGlance item={item} ctx={ctx} />;
  if (item.widget === "onair") return <OnAirGlance item={item} ctx={ctx} />;
  if (item.widget === "claude") return <ClaudeGlance item={item} ctx={ctx} />;
  if (item.widget === "browser") return <BrowserGlance item={item} ctx={ctx} />;
  if (item.widget === "sites") return <SitesGlance item={item} ctx={ctx} />;
  if (item.widget === "discord") return <DiscordGlance item={item} ctx={ctx} />;
  if (item.widget === "soundboard") return <SoundsGlance item={item} ctx={ctx} />;
  if (item.widget === "steam") return <SteamGlance item={item} ctx={ctx} />;
  if (item.widget === "storage") return <StorageGlance item={item} ctx={ctx} />;
  if (item.widget === "network") return <NetworkGlance item={item} ctx={ctx} />;
  if (item.widget === "lol") return <LolGlance item={item} ctx={ctx} />;
  if (item.widget === "spotify") return <SpotifyGlance item={item} ctx={ctx} />;
  if (item.widget === "servers") return <ServersGlance item={item} ctx={ctx} />;
  if (item.widget === "tasks") return <TasksGlance item={item} ctx={ctx} />;
  if (item.widget === "git") return <GitGlance item={item} ctx={ctx} />;
  if (item.widget === "branches") return <BranchesGlance item={item} ctx={ctx} />;
  if (item.widget === "nowplaying") {
    const m = ctx.live?.media;
    // the card wears the cover edge to edge, like the player app's own now-playing view
    return (
      <div className={`np-card${(item.h ?? 1) === 1 ? " np-row" : ""}`}>
        {m?.art ? <img className="np-bg" src={m.art} alt="" /> : <span className="np-bg np-blank" />}
        <span className="np-tag">
          <i className={`ti ti-${/spotify/i.test(m?.app ?? "") ? "brand-spotify" : "music"}`} aria-hidden="true" />
          {item.label}
        </span>
        <div className="np-body">
          <b className="np-title">{m?.title || ctx.t.nothingPlaying}</b>
          {m?.artist && <span className="np-artist">{m.artist}</span>}
          <Transport ctx={ctx} small />
        </div>
      </div>
    );
  }
  if (item.widget === "mixer") {
    const live = ctx.live;
    const master = live && { name: ctx.t.master, icon: "volume", tone: "var(--ic-media)", volume: live.master.volume, mute: live.master.mute };
    const apps = (item.app ? appSessions(ctx, item) : (live?.sessions ?? []).filter((s) => !s.system)).map((s) => ({ name: s.name, ...appLook(s.name), volume: s.volume, mute: s.mute }));
    const rows = (item.app ? [...apps, master] : [master, ...apps]).filter((r) => !!r).slice(0, (item.h ?? 1) > 1 ? 4 : 2);
    return (
      <>
        <Title item={item} />
        <div className="mx-rows">
          {!live && <span className="w-sub">…</span>}
          {rows.map((r, i) => (
            <div key={i} className="mx-row" style={{ "--tone": r.tone } as React.CSSProperties}>
              <i className={`ti ti-${r.icon}`} aria-hidden="true" />
              <span className="mx-name">
                {r.name}
                <span className="mx-bar">
                  <span style={{ width: r.mute ? 0 : pct(r.volume) }} />
                </span>
              </span>
              <b>{r.mute ? "—" : pct(r.volume)}</b>
            </div>
          ))}
        </div>
      </>
    );
  }
  return <Title item={item} />;
}

/** icon and colour for an app in the volume list, by its process name */
function appLook(name: string): { icon: string; tone: string } {
  const n = name.toLowerCase();
  if (n.includes("spotify")) return { icon: "brand-spotify", tone: "#1ed760" };
  if (n.includes("discord")) return { icon: "brand-discord", tone: "#8b95ff" };
  if (n.includes("chrome")) return { icon: "brand-chrome", tone: "var(--ic-system)" };
  if (n.includes("firefox")) return { icon: "brand-firefox", tone: "var(--ic-ai)" };
  if (n.includes("edge")) return { icon: "brand-edge", tone: "var(--ic-system)" };
  if (n.includes("steam")) return { icon: "brand-steam", tone: "var(--ic-game)" };
  return { icon: "app-window", tone: "var(--accent)" };
}

function ClockGlance({ item, locale, place }: { item: Item; locale: string; place?: string }) {
  const now = useNow(1000);
  const time = now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return (
    <>
      <span className="w-title w-cap">
        <span>{place ?? item.label}</span>
        <span>{now.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })}</span>
      </span>
      <span className="flap" role="timer" aria-label={time}>
        {[...time].map((c, i) => (c === ":" ? <em key={i}>:</em> : <span key={i}>{c}</span>))}
      </span>
    </>
  );
}

/** The full plugin view, opened by tapping the widget. */
export function Full({ item, ctx }: { item: Item; ctx: Ctx }) {
  if (item.widget === "clock") return <ClockFull locale={ctx.locale} />;
  if (item.widget === "system" || item.widget === "cpu" || item.widget === "ram" || item.widget === "gpu" || item.widget === "status") return <SystemFull ctx={ctx} />;
  if (item.widget === "weather") return <WeatherFull ctx={ctx} />;
  if (item.widget === "speedtest") return <SpeedFull ctx={ctx} />;
  if (item.widget === "onair") return <OnAirFull ctx={ctx} />;
  if (item.widget === "claude") return <ClaudeFull ctx={ctx} />;
  if (item.widget === "browser") return <BrowserGlance item={item} ctx={ctx} />;
  if (item.widget === "sites") return <SitesGlance item={item} ctx={ctx} />;
  if (item.widget === "discord") return <DiscordFull ctx={ctx} />;
  if (item.widget === "soundboard") return <SoundsFull ctx={ctx} />;
  if (item.widget === "steam") return <SteamFull ctx={ctx} />;
  if (item.widget === "storage" || item.widget === "disk") return <StorageFull ctx={ctx} />;
  if (item.widget === "network") return <NetworkFull ctx={ctx} />;
  if (item.widget === "lol") return <LolFull ctx={ctx} />;
  if (item.widget === "spotify") return <SpotifyFull ctx={ctx} />;
  // the VS Code page's widgets: the same view, with room
  if (item.widget === "servers") return <div className="dev-full"><ServersGlance item={item} ctx={ctx} /></div>;
  if (item.widget === "tasks") return <div className="dev-full"><TasksGlance item={item} ctx={ctx} /></div>;
  if (item.widget === "git" || item.widget === "branches")
    return (
      <div className="dev-full">
        <GitGlance item={item} ctx={ctx} />
        <BranchesGlance item={item} ctx={ctx} />
      </div>
    );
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
