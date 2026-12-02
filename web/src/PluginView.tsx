import { useEffect, useRef, useState } from "react";
import type { Item } from "./types";
import { Full, type Ctx } from "./widgets";

/** Full-screen view of a plugin. Rises from the bottom; closes with Back, Escape, Home or a swipe down. */
export function PluginView({ item, ctx, onClose }: { item: Item | null; ctx: Ctx; onClose: () => void }) {
  const [shown, setShown] = useState<Item | null>(item); // keeps the content on screen while it slides away
  const back = useRef<HTMLButtonElement>(null);
  const startY = useRef<number | null>(null);

  useEffect(() => {
    if (item) {
      setShown(item);
      back.current?.focus();
    }
  }, [item]);

  const open = !!item;
  return (
    <div
      className={`plugin ${open ? "open" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={shown?.label}
      inert={!open}
      // a slider dragged a bit downwards is not a swipe to close
      onPointerDown={(e) => (startY.current = (e.target as HTMLElement).closest("input") ? null : e.clientY)}
      onPointerUp={(e) => {
        if (startY.current !== null && e.clientY - startY.current > 80) onClose();
        startY.current = null;
      }}
    >
      <header>
        <button ref={back} className="back" onClick={onClose}>
          <i className="ti ti-chevron-left" aria-hidden="true" />
          {ctx.t.back}
        </button>
        {shown && (
          <h1>
            <i className={`ti ti-${shown.icon}`} aria-hidden="true" />
            {shown.label}
          </h1>
        )}
      </header>
      <div className="plugin-body">{shown && <Full item={shown} ctx={ctx} />}</div>
    </div>
  );
}
