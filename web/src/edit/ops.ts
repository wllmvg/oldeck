// Pure edits on a layout. Every function returns a new layout (or null when the change doesn't fit), so React state stays immutable.
import type { Item, Layout, Page } from "../types";

export interface Box {
  col: number;
  row: number;
  w: number;
  h: number;
}
export const box = (it: Item): Box => ({ col: it.col, row: it.row, w: it.w ?? 1, h: it.h ?? 1 });

const overlaps = (a: Box, b: Box) => a.col < b.col + b.w && b.col < a.col + a.w && a.row < b.row + b.h && b.row < a.row + a.h;

/** True when `b` is inside the grid and touches no other item of the page. */
export function fits(l: Layout, page: Page, b: Box, ignoreId?: string): boolean {
  if (b.col < 1 || b.row < 1 || b.w < 1 || b.h < 1 || b.col + b.w - 1 > l.cols || b.row + b.h - 1 > l.rows) return false;
  return !page.items.some((it) => it.id !== ignoreId && overlaps(box(it), b));
}

const withPage = (l: Layout, p: number, change: (page: Page) => Page): Layout => ({
  ...l,
  pages: l.pages.map((page, i) => (i === p ? change(page) : page)),
});

export function updateItem(l: Layout, p: number, id: string, patch: Partial<Item>): Layout {
  return withPage(l, p, (page) => ({ ...page, items: page.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) }));
}

/** Moves and/or resizes an item; null when the new box doesn't fit. */
export function place(l: Layout, p: number, id: string, b: Box): Layout | null {
  const { col, row, w, h } = b; // only the box: callers may pass extra fields
  return fits(l, l.pages[p]!, b, id) ? updateItem(l, p, id, { col, row, w: w > 1 ? w : undefined, h: h > 1 ? h : undefined }) : null;
}

export function removeItem(l: Layout, p: number, id: string): Layout {
  return withPage(l, p, (page) => ({ ...page, items: page.items.filter((it) => it.id !== id) }));
}

const allIds = (l: Layout) => new Set(l.pages.flatMap((p) => [p.id, ...p.items.map((it) => it.id)]));
export function newId(l: Layout, base: string): string {
  const taken = allIds(l);
  for (let n = 1; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** Adds an empty key at a free cell; returns the new layout and the key's id. */
export function addKey(l: Layout, p: number, col: number, row: number, label: string): { layout: Layout; id: string } | null {
  if (!fits(l, l.pages[p]!, { col, row, w: 1, h: 1 })) return null;
  const id = newId(l, "key");
  const key: Item = { id, kind: "key", col, row, label, icon: "square", category: "app" };
  return { layout: withPage(l, p, (page) => ({ ...page, items: [...page.items, key] })), id };
}

export function addPage(l: Layout, name: string): Layout {
  return { ...l, pages: [...l.pages, { id: newId(l, "page"), name, items: [] }] };
}
export function removePage(l: Layout, p: number): Layout {
  return l.pages.length > 1 ? { ...l, pages: l.pages.filter((_, i) => i !== p) } : l;
}
export function movePage(l: Layout, p: number, by: -1 | 1): Layout {
  const to = p + by;
  if (to < 0 || to >= l.pages.length) return l;
  const pages = [...l.pages];
  [pages[p], pages[to]] = [pages[to]!, pages[p]!];
  return { ...l, pages };
}

/** The smallest grid that still holds every item on every page. */
export function minGrid(l: Layout): { cols: number; rows: number } {
  const all = l.pages.flatMap((p) => p.items.map(box));
  return {
    cols: Math.max(1, ...all.map((b) => b.col + b.w - 1)),
    rows: Math.max(1, ...all.map((b) => b.row + b.h - 1)),
  };
}

/** Adds a ready-made item (from the library or a template) at a free box; null when it doesn't fit there. */
export function addItem(l: Layout, p: number, it: Omit<Item, "id">, col: number, row: number): { layout: Layout; id: string } | null {
  const b = { col, row, w: it.w ?? 1, h: it.h ?? 1 };
  if (!fits(l, l.pages[p]!, b)) return null;
  const id = newId(l, it.kind === "widget" ? (it.widget ?? "widget") : "key");
  return { layout: withPage(l, p, (page) => ({ ...page, items: [...page.items, { ...it, id, col, row }] })), id };
}

/** The first free top-left cell (reading order) where a w × h box fits, or null. */
export function firstFree(l: Layout, p: number, w: number, h: number): { col: number; row: number } | null {
  for (let row = 1; row <= l.rows; row++) for (let col = 1; col <= l.cols; col++) if (fits(l, l.pages[p]!, { col, row, w, h })) return { col, row };
  return null;
}

/** A new page built from a template; items that don't fit this grid are left out. */
export function addTemplatePage(l: Layout, name: string, icon: string, items: Omit<Item, "id">[]): Layout {
  let next: Layout = { ...l, pages: [...l.pages, { id: newId(l, "page"), name, icon, items: [] }] };
  const p = next.pages.length - 1;
  for (const it of items) next = addItem(next, p, it, it.col, it.row)?.layout ?? next;
  return next;
}
