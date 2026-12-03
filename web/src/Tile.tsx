import { useState, type CSSProperties } from "react";
import type { PressResult } from "./agent";
import type { Item } from "./types";
import { Full, Glance, type Ctx } from "./widgets";
import { KeyIcon } from "./KeyIcon";

type KeyState = "idle" | "run" | "ok" | "err";

/** each widget wears the colour of the key category it belongs with */
const WIDGET_CAT: Record<string, string> = {
  clock: "home", weather: "home",
  system: "system", speedtest: "system", storage: "system", network: "system", cpu: "system", ram: "system", gpu: "system", disk: "system",
  nowplaying: "media", mixer: "media", spotify: "media", onair: "media",
  claude: "ai",
  lol: "game", steam: "game", discord: "game",
};
const INLINE = new Set(["lol"]);
export const catOf = (item: Pick<Item, "category" | "widget">) => item.category ?? WIDGET_CAT[item.widget ?? ""] ?? "app";

export function Tile(props: { item: Item; ctx: Ctx; onPress: (item: Item) => Promise<PressResult>; onOpen: (item: Item) => void; full?: boolean }) {
  const { item } = props;
  const style: CSSProperties = { gridColumn: `${item.col} / span ${item.w ?? 1}`, gridRow: `${item.row} / span ${item.h ?? 1}` };
  // a widget that fills the whole page shows its full view in place, when that view fits without scrolling;
  // one with its own scroll areas (Claude's chat) stays a card, or it would swallow the swipe between pages
  if (item.kind === "widget" && props.full && INLINE.has(item.widget ?? ""))
    return (
      <div className="widget whole" data-cat={catOf(item)} style={style}>
        <Full item={item} ctx={props.ctx} />
      </div>
    );
  if (item.kind === "widget")
    return (
      // the whole card opens the plugin; its own controls sit above that button
      <div className="widget" data-cat={catOf(item)} style={style}>
        <button className="widget-open" aria-label={item.label} onClick={() => props.onOpen(item)} />
        <Glance item={item} ctx={props.ctx} />
      </div>
    );
  return <Key {...props} style={style} />;
}

function Key({ item, style, onPress }: { item: Item; style: CSSProperties; onPress: (item: Item) => Promise<PressResult> }) {
  const [state, setState] = useState<KeyState>("idle");
  const press = async () => {
    if (state === "run") return;
    navigator.vibrate?.(10);
    setState("run");
    const r = await onPress(item);
    setState(r.ok ? "ok" : "err");
    setTimeout(() => setState("idle"), 600);
  };
  return (
    <button className={`key ${state}`} style={style} onClick={press} aria-busy={state === "run"}>
      <span className="face" data-cat={item.category ?? "app"}>
        <KeyIcon name={item.icon} />
      </span>
      <span className="label">{item.label}</span>
    </button>
  );
}
