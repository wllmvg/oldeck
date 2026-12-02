import { readJson, writeJson } from "./config";

export const CATEGORIES = ["app", "system", "media", "ai", "home", "game"] as const;
export const WIDGETS = ["clock"] as const;

export type Category = (typeof CATEGORIES)[number];
export type WidgetKind = (typeof WIDGETS)[number];
export interface Action {
  type: "open";
  /** An app, file, URL or URI that Windows `start` understands (notepad, https://…, ms-settings:). */
  target: string;
}
export interface Item {
  id: string;
  kind: "key" | "widget";
  col: number;
  row: number;
  w?: number;
  h?: number;
  label: string;
  icon: string;
  category?: Category;
  action?: Action;
  widget?: WidgetKind;
}
export interface Page {
  id: string;
  name: string;
  icon?: string;
  items: Item[];
}
export interface Layout {
  version: 1;
  cols: number;
  rows: number;
  pages: Page[];
}

const FILE = "layout.json";
const int = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** layout.json is edited by hand, so every field is checked before the phone or the action runner sees it. */
export function validateLayout(l: any): string[] {
  if (!l || l.version !== 1) return ["version must be 1"];
  const errs: string[] = [];
  if (!int(l.cols, 1, 12) || !int(l.rows, 1, 8)) return ["cols must be 1-12 and rows 1-8"];
  if (!Array.isArray(l.pages) || l.pages.length === 0) return ["pages must be a non-empty list"];
  const ids = new Set<string>();
  l.pages.forEach((p: any, pi: number) => {
    const at = `pages[${pi}]`;
    if (typeof p?.id !== "string" || typeof p.name !== "string" || !Array.isArray(p.items)) {
      errs.push(`${at}: needs id, name and items`);
      return;
    }
    const taken = new Set<string>();
    p.items.forEach((it: any, ii: number) => {
      const w = `${at}.items[${ii}]`;
      if (typeof it?.id !== "string" || ids.has(it.id)) errs.push(`${w}: id missing or repeated`);
      else ids.add(it.id);
      if (it.kind !== "key" && it.kind !== "widget") errs.push(`${w}: kind must be "key" or "widget"`);
      if (typeof it.label !== "string" || typeof it.icon !== "string") errs.push(`${w}: needs label and icon`);
      if (it.category !== undefined && !CATEGORIES.includes(it.category)) errs.push(`${w}: unknown category "${it.category}"`);
      if (it.kind === "widget" && !WIDGETS.includes(it.widget)) errs.push(`${w}: unknown widget "${it.widget}"`);
      if (it.action !== undefined) {
        const t = it.action?.target;
        // quotes would let a target break out of the quoted `start` argument
        if (it.action?.type !== "open" || typeof t !== "string" || !t.trim() || /["\r\n]/.test(t))
          errs.push(`${w}: action must be { "type": "open", "target": "…" } with no double quotes`);
      }
      const iw = it.w ?? 1;
      const ih = it.h ?? 1;
      if (!int(it.col, 1, l.cols) || !int(it.row, 1, l.rows) || !int(iw, 1, l.cols) || !int(ih, 1, l.rows) || it.col + iw - 1 > l.cols || it.row + ih - 1 > l.rows) {
        errs.push(`${w}: does not fit the ${l.cols}x${l.rows} grid`);
        return;
      }
      for (let c = it.col; c < it.col + iw; c++)
        for (let r = it.row; r < it.row + ih; r++) {
          const cell = `${c},${r}`;
          if (taken.has(cell)) errs.push(`${w}: overlaps another item at column ${c}, row ${r}`);
          taken.add(cell);
        }
    });
  });
  return errs;
}

export function defaultLayout(spanish: boolean): Layout {
  const s = (es: string, en: string) => (spanish ? es : en);
  const key = (id: string, col: number, row: number, label: string, icon: string, category: Category, target: string): Item => ({
    id, kind: "key", col, row, label, icon, category, action: { type: "open", target },
  });
  return {
    version: 1,
    cols: 8,
    rows: 3,
    pages: [
      {
        id: "home",
        name: s("Inicio", "Home"),
        icon: "home",
        items: [
          { id: "clock", kind: "widget", widget: "clock", col: 1, row: 1, w: 2, h: 1, label: s("Reloj", "Clock"), icon: "clock" },
          key("explorer", 3, 1, s("Archivos", "Files"), "folder", "app", "explorer"),
          key("browser", 4, 1, s("Navegador", "Browser"), "world", "app", "https://www.google.com"),
          key("claude", 5, 1, "Claude", "sparkles", "ai", "https://claude.ai"),
          key("spotify", 6, 1, "Spotify", "brand-spotify", "media", "spotify:"),
          key("youtube", 7, 1, "YouTube", "brand-youtube", "media", "https://www.youtube.com"),
          key("gamebar", 8, 1, "Game Bar", "device-gamepad-2", "game", "ms-gamebar:"),
          key("notepad", 1, 2, s("Notas", "Notepad"), "notes", "system", "notepad"),
          key("calc", 2, 2, s("Calculadora", "Calculator"), "calculator", "system", "calc"),
          key("settings", 3, 2, s("Ajustes", "Settings"), "settings", "system", "ms-settings:"),
          key("sound", 4, 2, s("Sonido", "Sound"), "volume", "media", "ms-settings:sound"),
          key("display", 5, 2, s("Pantalla", "Display"), "device-desktop", "system", "ms-settings:display"),
          key("taskmgr", 6, 2, s("Tareas", "Task Manager"), "activity", "system", "taskmgr"),
        ],
      },
      {
        id: "web",
        name: "Web",
        icon: "world",
        items: [
          key("github", 1, 1, "GitHub", "brand-github", "app", "https://github.com"),
          key("gmail", 2, 1, "Gmail", "mail", "app", "https://mail.google.com"),
          key("calendar", 3, 1, s("Calendario", "Calendar"), "calendar", "app", "https://calendar.google.com"),
          key("maps", 4, 1, s("Mapas", "Maps"), "map", "app", "https://maps.google.com"),
        ],
      },
    ],
  };
}

/** Loads layout.json, creating it on first run. An invalid file is reported and left untouched; the default is served instead. */
export async function loadLayout(spanish: boolean): Promise<{ layout: Layout; errors: string[] }> {
  const raw = await readJson<unknown>(FILE, null);
  if (raw === null) {
    const layout = defaultLayout(spanish);
    await writeJson(FILE, layout);
    return { layout, errors: [] };
  }
  const errors = validateLayout(raw);
  return errors.length ? { layout: defaultLayout(spanish), errors } : { layout: raw as Layout, errors };
}

export const findItem = (l: Layout, id: unknown) => l.pages.flatMap((p) => p.items).find((i) => i.id === id);
