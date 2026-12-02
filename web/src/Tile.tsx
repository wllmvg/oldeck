import { useState, type CSSProperties } from "react";
import type { PressResult } from "./agent";
import type { Item } from "./types";
import { Glance, type Ctx } from "./widgets";

type KeyState = "idle" | "run" | "ok" | "err";

export function Tile(props: { item: Item; ctx: Ctx; onPress: (item: Item) => Promise<PressResult>; onOpen: (item: Item) => void }) {
  const { item } = props;
  const style: CSSProperties = { gridColumn: `${item.col} / span ${item.w ?? 1}`, gridRow: `${item.row} / span ${item.h ?? 1}` };
  if (item.kind === "widget")
    return (
      // the whole card opens the plugin; its own controls sit above that button
      <div className="widget" style={style}>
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
        <i className={`ti ti-${item.icon}`} aria-hidden="true" />
      </span>
      <span className="label">{item.label}</span>
    </button>
  );
}
