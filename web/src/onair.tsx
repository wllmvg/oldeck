import type { Item } from "./types";
import { Title, type Ctx } from "./widgets";

/** Presses Discord's own mute or deafen shortcut, so Discord shows the icon too. */
function MuteButton({ ctx, big, what = "mute" }: { ctx: Ctx; big?: boolean; what?: "mute" | "deafen" }) {
  const label = what === "mute" ? ctx.t.discordMute : ctx.t.discordDeafen;
  return (
    <button
      className={big ? `btn big ${what === "mute" ? "primary" : ""}` : "ctl mute"}
      aria-label={big ? undefined : label}
      onClick={(e) => {
        e.stopPropagation(); // on the grid, the tap is for the button, not for opening the widget
        ctx.send({ type: "callmute", app: "discord", what });
      }}
    >
      <i className={`ti ti-${what === "mute" ? "microphone-off" : "headphones-off"}`} aria-hidden="true" />
      {big && label}
    </button>
  );
}

function Status({ ctx, big }: { ctx: Ctx; big?: boolean }) {
  const apps = ctx.live?.onAir.mic ?? [];
  const on = apps.length > 0;
  return (
    <>
      <span className={`onair-badge ${on ? "live" : ""} ${big ? "big" : ""}`}>
        <span className="onair-dot" aria-hidden="true" />
        {on ? ctx.t.onAir : ctx.t.offAir}
      </span>
      <div className={`onair-dev ${on ? "live" : ""}`}>
        <i className={`ti ti-${on ? "microphone" : "microphone-off"}`} aria-hidden="true" />
        <span>
          <b>{ctx.t.mic}</b>
          <small>{on ? apps.join(", ") : ctx.t.notInUse}</small>
        </span>
      </div>
    </>
  );
}

export function OnAirGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  return (
    <>
      <span className="onair-top">
        <Title item={item} />
        <span className="onair-btns">
          <MuteButton ctx={ctx} />
          <MuteButton ctx={ctx} what="deafen" />
        </span>
      </span>
      <Status ctx={ctx} />
    </>
  );
}

export function OnAirFull({ ctx }: { ctx: Ctx }) {
  return (
    <div className="onair-full">
      <Status ctx={ctx} big />
      <MuteButton ctx={ctx} big />
      <MuteButton ctx={ctx} big what="deafen" />
      <p className="w-sub hint">{ctx.t.discordMuteNote}</p>
    </div>
  );
}
