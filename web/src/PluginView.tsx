import { useEffect, useRef, type ReactNode } from "react";
import { ClaudeMark } from "./claude";

export interface SheetContent {
  title: string;
  icon?: string;
  /** the key category it belongs to, for its colour */
  cat?: string;
  body: ReactNode;
}

/** Full-screen sheet (a plugin, or the key editor on the phone). Rises from the bottom; closes with Back, Escape, Home or a swipe down. */
export function Sheet({ content, back, onClose }: { content: SheetContent | null; back: string; onClose: () => void }) {
  const last = useRef(content);
  if (content) last.current = content; // keeps the content on screen while it slides away
  const shown = content ?? last.current;
  const backBtn = useRef<HTMLButtonElement>(null);
  const startY = useRef<number | null>(null);
  const open = !!content;

  useEffect(() => {
    if (open) backBtn.current?.focus();
  }, [open]);

  return (
    <div
      className={`plugin ${open ? "open" : ""}`}
      data-cat={shown?.cat}
      role="dialog"
      aria-modal="true"
      aria-label={shown?.title}
      inert={!open}
      // dragging a slider or working in a field is not a swipe to close
      onPointerDown={(e) => (startY.current = (e.target as HTMLElement).closest("input, textarea, select") ? null : e.clientY)}
      onPointerUp={(e) => {
        if (startY.current !== null && e.clientY - startY.current > 80) onClose();
        startY.current = null;
      }}
    >
      <header>
        <button ref={backBtn} className="back" onClick={onClose}>
          <i className="ti ti-chevron-left" aria-hidden="true" />
          {back}
        </button>
        {shown && (
          <h1>
            {shown.icon === "claude" ? <ClaudeMark className="cl-mark" /> : shown.icon && <i className={`ti ti-${shown.icon}`} aria-hidden="true" />}
            {shown.title}
          </h1>
        )}
      </header>
      {/* keyed so each opening plays its entrance again */}
      <div className="plugin-body" key={open ? shown?.title : ""}>
        {shown?.body}
      </div>
    </div>
  );
}
