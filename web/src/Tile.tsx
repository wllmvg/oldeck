import { useState, type CSSProperties } from "react";
import type { PressResult } from "./agent";
import type { Item } from "./types";
import { Full, Glance, type Ctx } from "./widgets";
import { KeyIcon } from "./KeyIcon";

type KeyState = "idle" | "run" | "ok" | "err";

/** each widget wears the colour of the key category it belongs with */
const WIDGET_CAT: Record<string, string> = {
  clock: "home", weather: "home",
  system: "system", speedtest: "system", storage: "system", network: "system", cpu: "system", ram: "system", gpu: "system", disk: "system", status: "system",
  nowplaying: "media", mixer: "media", spotify: "media", onair: "media",
  claude: "ai", browser: "app", servers: "system", tasks: "app", git: "app", branches: "app",
  lol: "game", steam: "game", discord: "game", soundboard: "game",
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

/** A dark logo (GitHub's black cat) disappears on a dark key: such an icon gets a light plate behind it. */
function markDark(img: HTMLImageElement) {
  const c = document.createElement("canvas");
  c.width = c.height = 16;
  const g = c.getContext("2d");
  if (!g) return;
  g.drawImage(img, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data;
  let light = 0;
  let seen = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 128) continue;
    seen++;
    light += (0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!) / 255;
  }
  img.classList.toggle("dark", seen > 0 && light / seen < 0.25);
}

function Key({ item, style, onPress }: { item: Item; style: CSSProperties; onPress: (item: Item) => Promise<PressResult> }) {
  const [state, setState] = useState<KeyState>("idle");
  const [noIcon, setNoIcon] = useState(false);
  // a key that opens an app or a site shows that app's or site's own icon; the agent finds it
  const real = item.action?.type === "open" && !noIcon;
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
        {real ? <img className="kicon real" src={`/api/icon?item=${encodeURIComponent(item.id)}`} alt="" onLoad={(e) => markDark(e.currentTarget)} onError={() => setNoIcon(true)} /> : <KeyIcon name={item.icon} />}
      </span>
      <span className="label">{item.label}</span>
    </button>
  );
}
