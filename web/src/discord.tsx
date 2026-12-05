import type { DiscordMember, DiscordState, Item } from "./types";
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
