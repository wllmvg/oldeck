import { useEffect, useRef, useState } from "react";
import type { Strings } from "./i18n";
import type { Item } from "./types";
import { Full } from "./widgets";

/** Full-screen view of a plugin. Rises from the bottom; closes with Back, Escape, Home or a swipe down. */
export function PluginView({ item, t, locale, onClose }: { item: Item | null; t: Strings; locale: string; onClose: () => void }) {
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
      onPointerDown={(e) => (startY.current = e.clientY)}
      onPointerUp={(e) => {
        if (startY.current !== null && e.clientY - startY.current > 80) onClose();
        startY.current = null;
      }}
    >
      <header>
        <button ref={back} className="back" onClick={onClose}>
          <i className="ti ti-chevron-left" aria-hidden="true" />
          {t.back}
        </button>
        {shown && (
          <h1>
            <i className={`ti ti-${shown.icon}`} aria-hidden="true" />
            {shown.label}
          </h1>
        )}
      </header>
      <div className="plugin-body">{shown && <Full item={shown} locale={locale} />}</div>
    </div>
  );
}
