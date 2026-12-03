import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Strings } from "../i18n";
import type { Item, Layout } from "../types";
import { box, fits, type Box } from "./ops";
import { catOf } from "../Tile";
import { KeyIcon } from "../KeyIcon";

type Drag = { id: string; mode: "move" | "size"; x: number; y: number; dc: number; dr: number; active: boolean };

/**
 * One page of the layout in edit mode. Drag a tile to move it, drag its corner to resize it,
 * or use the arrow keys (Shift + arrows resizes). Empty cells add a key.
 */
export function EditGrid(props: {
  layout: Layout;
  page: number;
  selected: string | null;
  t: Strings;
  onSelect: (id: string) => void;
  onPlace: (id: string, b: Box) => void;
  onAdd: (col: number, row: number) => void;
  /** something dragged in from outside the grid (the PC's library) was dropped on an empty cell */
  onDrop?: (col: number, row: number) => void;
}) {
  const { layout: l, t } = props;
  const page = l.pages[props.page]!;
  const grid = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const dropped = useRef(false); // the click that ends a drag doesn't select (on the phone it would open the sheet)
  const [ghost, setGhost] = useState<(Box & { ok: boolean }) | null>(null);
  const ghostRef = useRef(ghost);
  ghostRef.current = ghost;

  const cellAt = (x: number, y: number) => {
    const r = grid.current!.getBoundingClientRect();
    return { c: Math.floor(((x - r.left) / r.width) * l.cols) + 1, r: Math.floor(((y - r.top) / r.height) * l.rows) + 1 };
  };
  const down = (e: PointerEvent, it: Item, mode: Drag["mode"]) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.stopPropagation(); // in the phone deck, dragging a tile must not swipe the page
    e.currentTarget.setPointerCapture(e.pointerId);
    const at = cellAt(e.clientX, e.clientY);
    drag.current = { id: it.id, mode, x: e.clientX, y: e.clientY, dc: at.c - it.col, dr: at.r - it.row, active: false };
  };
  const move = (e: PointerEvent, it: Item) => {
    const d = drag.current;
    if (!d) return;
    if (!d.active && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    d.active = true;
    const at = cellAt(e.clientX, e.clientY);
    const b = box(it);
    // kept inside the grid: a ghost outside it would make CSS grid add tracks
    const clamp = (v: number, max: number) => Math.min(Math.max(v, 1), max);
    const next =
      d.mode === "move"
        ? { ...b, col: clamp(at.c - d.dc, l.cols - b.w + 1), row: clamp(at.r - d.dr, l.rows - b.h + 1) }
        : { ...b, w: clamp(at.c - it.col + 1, l.cols - it.col + 1), h: clamp(at.r - it.row + 1, l.rows - it.row + 1) };
    setGhost({ ...next, ok: fits(l, page, next, it.id) });
  };
  const up = () => {
    const d = drag.current;
    const g = ghostRef.current;
    drag.current = null;
    dropped.current = !!d?.active && d.mode === "move"; // a resize ends on the corner, not on the button
    setGhost(null);
    if (d?.active && g?.ok) props.onPlace(d.id, g);
  };
  const keys = (e: KeyboardEvent, it: Item) => {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!delta) return;
    e.preventDefault();
    e.stopPropagation(); // arrows also change the page in the deck
    const b = box(it);
    props.onPlace(it.id, e.shiftKey ? { ...b, w: b.w + delta[0]!, h: b.h + delta[1]! } : { ...b, col: b.col + delta[0]!, row: b.row + delta[1]! });
  };

  const taken = new Set<string>();
  for (const it of page.items) {
    const b = box(it);
    for (let c = b.col; c < b.col + b.w; c++) for (let r = b.row; r < b.row + b.h; r++) taken.add(`${c},${r}`);
  }
  const area = (b: Box) => ({ gridColumn: `${b.col} / span ${b.w}`, gridRow: `${b.row} / span ${b.h}` });

  return (
    <div
      ref={grid}
      className="egrid"
      style={{ gridTemplateColumns: `repeat(${l.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${l.rows}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: l.rows }, (_, r) =>
        Array.from({ length: l.cols }, (_, c) =>
          taken.has(`${c + 1},${r + 1}`) ? null : (
            <button key={`${c},${r}`} className="cell" style={{ gridColumn: c + 1, gridRow: r + 1 }} aria-label={`${t.addAt} ${c + 1}, ${t.row} ${r + 1}`} onClick={() => props.onAdd(c + 1, r + 1)}
              onDragOver={props.onDrop && ((e) => e.preventDefault())}
              onDrop={props.onDrop && ((e) => (e.preventDefault(), props.onDrop!(c + 1, r + 1)))}
            >
              <i className="ti ti-plus" aria-hidden="true" />
            </button>
          ),
        ),
      )}
      {page.items.map((it) => (
        <div key={it.id} className={`eitem is-${it.kind} ${props.selected === it.id ? "sel" : ""}`} style={area(box(it))}>
          <button
            className="eitem-body"
            data-cat={it.kind === "key" ? (it.category ?? "app") : undefined}
            data-wcat={it.kind === "widget" ? catOf(it) : undefined}
            aria-pressed={props.selected === it.id}
            aria-label={`${t.editItem}: ${it.label}`}
            onPointerDown={(e) => down(e, it, "move")}
            onPointerMove={(e) => move(e, it)}
            onPointerUp={up}
            onPointerCancel={up}
            onKeyDown={(e) => keys(e, it)}
            onClick={() => (dropped.current ? (dropped.current = false) : props.onSelect(it.id))}
          >
            {it.kind === "key" ? <KeyIcon name={it.icon} /> : <i className={`ti ti-${it.icon}`} aria-hidden="true" />}
            <span>{it.label}</span>
          </button>
          <span className="resize" aria-hidden="true" onPointerDown={(e) => down(e, it, "size")} onPointerMove={(e) => move(e, it)} onPointerUp={up} onPointerCancel={up} />
        </div>
      ))}
      {ghost && <div className={`ghost ${ghost.ok ? "ok" : "bad"}`} style={area(ghost)} />}
    </div>
  );
}
