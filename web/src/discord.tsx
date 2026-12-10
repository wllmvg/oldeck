import { useLayoutEffect, useRef, useState } from "react";
import type { DiscordMember, DiscordSound, DiscordState, Item } from "./types";
import { Title, type Ctx } from "./widgets";

/** Mute and deafen: straight through Discord when linked, its shortcuts otherwise. */
function VoiceButtons({ ctx, d, big }: { ctx: Ctx; d: DiscordState | null | undefined; big?: boolean }) {
  const btn = (what: "mute" | "deafen", on: boolean) => {
    const label = what === "mute" ? ctx.t.discordMute : ctx.t.discordDeafen;
    const icon = what === "mute" ? (on ? "microphone-off" : "microphone") : on ? "headphones-off" : "headphones";
    return (
      <button
        className={big ? `btn big ${on ? "dc-on" : ""}` : `ctl mute ${on ? "on" : ""}`}
        aria-label={big ? undefined : label}
        aria-pressed={d?.connected ? on : undefined}
        onClick={(e) => {
          e.stopPropagation(); // on the grid, the tap is for the button, not for opening the widget
          ctx.send({ type: "callmute", app: "discord", what });
        }}
      >
        <i className={`ti ti-${icon}`} aria-hidden="true" />
        {big && label}
      </button>
    );
  };
  return (
    <span className={big ? "dc-buttons" : "onair-btns"}>
      {btn("mute", !!d?.connected && d.mute)}
      {btn("deafen", !!d?.connected && d.deaf)}
    </span>
  );
}

/** Why there is nobody to show, or null when there is a call. */
function Empty({ ctx, d }: { ctx: Ctx; d: DiscordState | null | undefined }) {
  const { t } = ctx;
  if (d === undefined) return <p className="w-sub">{t.loading}</p>;
  if (d === null)
    return (
      <p className="w-sub">
        {t.dcSetup} <code>localhost:7420/discord</code>
      </p>
    );
  if (!d.connected) return <p className="w-sub">{t.dcClosed}</p>;
  if (!d.channel) return <p className="w-sub">{t.dcNoCall}</p>;
  return null;
}

const Avatar = ({ m, size }: { m: DiscordMember; size: number }) => (
  <img className={`dc-avatar ${m.speaking ? "speaking" : ""}`} src={m.avatar} alt="" width={size} height={size} />
);

export function DiscordGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const d = ctx.discord;
  const empty = Empty({ ctx, d });
  const fit = Math.max(2, (item.w ?? 1) - 1);
  return (
    <>
      <span className="w-title w-cap">
        <span>
          <i className="ti ti-brand-discord" aria-hidden="true" />
          {d?.channel ? d.channel.name : item.label}
        </span>
        {d?.channel?.guild && <span className="w-live">● {d.channel.guild}</span>}
      </span>
      {empty ? (
        <div className="dc-empty">{empty}</div>
      ) : (
        <ul className="dc-members" aria-label={ctx.t.dcInCall} style={{ gridTemplateColumns: `repeat(${Math.min(fit, d!.members.length)}, 1fr)` }}>
          {d!.members.slice(0, fit * 2).map((m) => (
            <li key={m.id}>
              <span className="dc-av">
                <Avatar m={m} size={62} />
                {(m.mute || m.deaf) && <i className={`ti ti-${m.deaf ? "headphones-off" : "microphone-off"}`} aria-hidden="true" />}
              </span>
              {m.name}
            </li>
          ))}
        </ul>
      )}
      <span className="dc-dock">
        <VoiceButtons ctx={ctx} d={d} />
      </span>
    </>
  );
}

export function DiscordFull({ ctx }: { ctx: Ctx }) {
  const d = ctx.discord;
  const empty = Empty({ ctx, d });
  return (
    <div className="dc-full">
      <section className="dc-side">
        {d?.channel && (
          <div className="dc-head">
            <b>{d.channel.name}</b>
            {d.channel.guild && <span className="w-sub">{d.channel.guild}</span>}
          </div>
        )}
        <VoiceButtons ctx={ctx} d={d} big />
        {d && !d.canControl && <p className="w-sub hint">{ctx.t.discordMuteNote}</p>}
      </section>
      <section className="dc-list-wrap">
        {empty ?? (
          <ul className="dc-list" aria-label={ctx.t.dcInCall}>
            {d!.members.map((m) => (
              <li key={m.id} className={m.speaking ? "speaking" : ""}>
                <Avatar m={m} size={40} />
                <span className="dc-name">{m.name}</span>
                {m.mute && <i className="ti ti-microphone-off" aria-label={ctx.t.dcMuted} />}
                {m.deaf && <i className="ti ti-headphones-off" aria-label={ctx.t.dcDeafened} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** The call's server first, then Discord's own sounds, then the rest. */
function bySource(sounds: DiscordSound[], guild: string) {
  const rank = (s: DiscordSound) => (s.guild === guild ? 0 : s.guild === "0" ? 1 : 2);
  return [...sounds].sort((a, b) => rank(a) - rank(b));
}

/** A button per sound; it glows for a moment after it plays. */
function SoundButtons({ sounds, ctx, fit }: { sounds: DiscordSound[]; ctx: Ctx; fit?: boolean }) {
  const [played, setPlayed] = useState("");
  const list = useRef<HTMLUListElement>(null);
  // on the card, a button that would be cut in half is left out (the full view has them all)
  useLayoutEffect(() => {
    const ul = list.current;
    if (!fit || !ul) return;
    const run = () => {
      const items = [...ul.children] as HTMLElement[];
      for (const li of items) li.hidden = false;
      let over = false;
      for (const li of items) li.hidden = over ||= li.offsetTop + li.offsetHeight > ul.clientHeight + 1;
    };
    run();
    const ro = new ResizeObserver(run);
    ro.observe(ul);
    return () => ro.disconnect();
  }, [fit, sounds]);
  const play = async (s: DiscordSound) => {
    const r = await ctx.send({ type: "discord.sound", guild: s.guild, sound: s.id });
    if (!r.ok) return;
    setPlayed(s.id);
    setTimeout(() => setPlayed((p) => (p === s.id ? "" : p)), 900);
  };
  return (
    <ul className="sb-grid" ref={list}>
      {sounds.map((s) => (
        <li key={s.id}>
          <button
            className={`sb-btn ${played === s.id ? "played" : ""}`}
            onClick={(e) => {
              e.stopPropagation(); // on the grid, the tap plays the sound instead of opening the widget
              void play(s);
            }}
          >
            <i className="ti ti-player-play" aria-hidden="true" />
            <span>{s.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function SoundsGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const d = ctx.discord;
  const sounds = ctx.sounds ?? [];
  const guild = d?.channel?.guildId ?? "";
  // the card holds the ones you can play without Nitro: your call's server and Discord's own
  const near = bySource(sounds, guild).filter((s) => s.guild === guild || s.guild === "0");
  const empty = Empty({ ctx, d });
  return (
    <>
      <Title item={item} />
      {sounds.length === 0 ? (
        <div className="dc-empty">{empty ?? <p className="w-sub">{ctx.t.sbNone}</p>}</div>
      ) : (
        <>
          <SoundButtons sounds={near.length ? near : sounds} ctx={ctx} fit />
          {!d?.channel && <p className="w-sub sb-hint">{ctx.t.sbCall}</p>}
        </>
      )}
    </>
  );
}

export function SoundsFull({ ctx }: { ctx: Ctx }) {
  const d = ctx.discord;
  const sounds = ctx.sounds ?? [];
  const guild = d?.channel?.guildId ?? "";
  if (sounds.length === 0) return <div className="center">{Empty({ ctx, d }) ?? <p className="w-sub">{ctx.t.sbNone}</p>}</div>;
  const groups = new Map<string, DiscordSound[]>();
  for (const s of bySource(sounds, guild)) {
    const name = s.guild === "0" ? ctx.t.sbDiscord : s.server || ctx.t.sbOthers;
    groups.set(name, [...(groups.get(name) ?? []), s]);
  }
  return (
    <div className="sb-full">
      {!d?.channel && <p className="w-sub sb-hint">{ctx.t.sbCall}</p>}
      {[...groups].map(([name, list]) => (
        <section key={name}>
          <h2>{name}</h2>
          <SoundButtons sounds={list} ctx={ctx} />
        </section>
      ))}
    </div>
  );
}
