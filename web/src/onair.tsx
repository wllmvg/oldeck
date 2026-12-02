import type { Item } from "./types";
import { Title, type Ctx } from "./widgets";

/** Presses Discord's own mute shortcut, so Discord shows the muted icon too. */
function MuteButton({ ctx, big }: { ctx: Ctx; big?: boolean }) {
  return (
    <button
      className={big ? "btn big primary" : "ctl mute"}
      aria-label={big ? undefined : ctx.t.discordMute}
      onClick={(e) => {
        e.stopPropagation(); // on the grid, the tap is for the button, not for opening the widget
        ctx.send({ type: "callmute", app: "discord" });
      }}
    >
      <i className="ti ti-microphone-off" aria-hidden="true" />
      {big && ctx.t.discordMute}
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
        <MuteButton ctx={ctx} />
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
      <p className="w-sub hint">{ctx.t.discordMuteNote}</p>
    </div>
  );
}
