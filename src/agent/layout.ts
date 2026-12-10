import { readJson, writeJson } from "./config";
import { MEDIA_COMMANDS, parseCombo, type MediaCommand } from "./keys";

export const CATEGORIES = ["app", "system", "media", "ai", "home", "game"] as const;
export const WIDGETS = ["clock", "nowplaying", "mixer", "system", "weather", "speedtest", "onair", "claude", "spotify", "discord", "steam", "storage", "network", "lol", "cpu", "ram", "gpu", "disk", "browser", "sites", "status", "servers", "tasks", "git", "branches", "soundboard"] as const;
export const MAX_TEXT = 2000;
export const MAX_STEPS = 30;
export const MAX_DELAY_MS = 10_000;
export const MAX_LABEL = 40;
const ICON = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MAX_APPS = 20;
/** a process name as Task Manager's Details tab shows it, without ".exe" */
const APP = /^[\w.\- ]{1,60}$/;

export type Category = (typeof CATEGORIES)[number];
export type WidgetKind = (typeof WIDGETS)[number];
/** `target`: an app, file, URL or URI that Windows `start` understands (notepad, https://…, ms-settings:). */
export type Step =
  | { type: "open"; target: string }
  | { type: "keys"; keys: string }
  | { type: "text"; text: string }
  | { type: "media"; command: MediaCommand }
  /** one app's own volume in Windows' mixer, not the whole PC's */
  | { type: "appvolume"; app: string; change: AppVolumeChange }
  | { type: "delay"; ms: number };
export const APP_VOLUME_CHANGES = ["up", "down", "mute"] as const;
export type AppVolumeChange = (typeof APP_VOLUME_CHANGES)[number];
export type Action = Exclude<Step, { type: "delay" }> | { type: "macro"; steps: Step[] };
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
  /** volume widget only: one app's own volume (lowercase process name) instead of the whole PC */
  app?: string;
}
export interface Page {
  id: string;
  name: string;
  icon?: string;
  /** process names (lowercase, no .exe) that bring this page up when they are in front on the PC */
  apps?: string[];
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
    if (typeof p?.id !== "string" || typeof p.name !== "string" || p.name.length > MAX_LABEL || !Array.isArray(p.items)) {
      errs.push(`${at}: needs id, name (up to ${MAX_LABEL} characters) and items`);
      return;
    }
    if (p.icon !== undefined && (typeof p.icon !== "string" || !ICON.test(p.icon))) errs.push(`${at}: bad icon name`);
    if (p.apps !== undefined && (!Array.isArray(p.apps) || p.apps.length > MAX_APPS || !p.apps.every((a: unknown) => typeof a === "string" && APP.test(a) && a === a.toLowerCase())))
      errs.push(`${at}: apps must be up to ${MAX_APPS} lowercase process names like "code" or "spotify"`);
    const taken = new Set<string>();
    p.items.forEach((it: any, ii: number) => {
      const w = `${at}.items[${ii}]`;
      if (typeof it?.id !== "string" || ids.has(it.id)) errs.push(`${w}: id missing or repeated`);
      else ids.add(it.id);
      if (it.kind !== "key" && it.kind !== "widget") errs.push(`${w}: kind must be "key" or "widget"`);
      if (typeof it.label !== "string" || it.label.length > MAX_LABEL || typeof it.icon !== "string" || !ICON.test(it.icon))
        errs.push(`${w}: needs a label (up to ${MAX_LABEL} characters) and an icon name like "brand-spotify"`);
      if (it.category !== undefined && !CATEGORIES.includes(it.category)) errs.push(`${w}: unknown category "${it.category}"`);
      if (it.kind === "widget" && !WIDGETS.includes(it.widget)) errs.push(`${w}: unknown widget "${it.widget}"`);
      if (it.app !== undefined && (typeof it.app !== "string" || !APP.test(it.app) || it.app !== it.app.toLowerCase()))
        errs.push(`${w}: app must be a lowercase process name like "spotify"`);
      if (it.action !== undefined) {
        const problem = actionProblem(it.action);
        if (problem) errs.push(`${w}.action: ${problem}`);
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

function stepProblem(s: any): string | null {
  switch (s?.type) {
    case "open":
      // quotes would let a target break out of the quoted `start` argument
      return typeof s.target === "string" && s.target.trim() && !/["\r\n]/.test(s.target) ? null : `"open" needs a "target" with no double quotes`;
    case "keys":
      return typeof s.keys === "string" && parseCombo(s.keys) ? null : `unknown keys "${s.keys}" (use names like ctrl+shift+esc)`;
    case "text":
      return typeof s.text === "string" && s.text.length > 0 && s.text.length <= MAX_TEXT ? null : `"text" needs 1-${MAX_TEXT} characters`;
    case "media":
      return MEDIA_COMMANDS.includes(s.command) ? null : `"media" command must be one of ${MEDIA_COMMANDS.join(", ")}`;
    case "appvolume":
      if (typeof s.app !== "string" || !APP.test(s.app) || s.app !== s.app.toLowerCase()) return `"appvolume" needs an "app": a lowercase process name like "spotify"`;
      return APP_VOLUME_CHANGES.includes(s.change) ? null : `"appvolume" change must be one of ${APP_VOLUME_CHANGES.join(", ")}`;
    case "delay":
      return int(s.ms, 1, MAX_DELAY_MS) ? null : `"delay" needs "ms" between 1 and ${MAX_DELAY_MS}`;
    default:
      return `unknown type "${s?.type}"`;
  }
}

function actionProblem(a: any): string | null {
  if (a?.type === "delay") return `"delay" only works inside a macro`;
  if (a?.type !== "macro") return stepProblem(a);
  if (!Array.isArray(a.steps) || a.steps.length === 0 || a.steps.length > MAX_STEPS) return `"macro" needs 1-${MAX_STEPS} steps`;
  for (const [i, s] of a.steps.entries()) {
    const p = stepProblem(s);
    if (p) return `steps[${i}]: ${p}`;
  }
  return null;
}

export function defaultLayout(spanish: boolean): Layout {
  const s = (es: string, en: string) => (spanish ? es : en);
  const item = (id: string, col: number, row: number, label: string, icon: string, category: Category, action: Action): Item => ({
    id, kind: "key", col, row, label, icon, category, action,
  });
  const open = (id: string, col: number, row: number, label: string, icon: string, category: Category, target: string) =>
    item(id, col, row, label, icon, category, { type: "open", target });
  const keys = (id: string, col: number, row: number, label: string, icon: string, category: Category, combo: string) =>
    item(id, col, row, label, icon, category, { type: "keys", keys: combo });
  const media = (id: string, col: number, row: number, label: string, icon: string, command: MediaCommand) =>
    item(id, col, row, label, icon, "media", { type: "media", command });
  const widget = (id: string, widget: WidgetKind, col: number, row: number, w: number, h: number, label: string, icon: string): Item => ({
    id, kind: "widget", widget, col, row, w, h, label, icon,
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
          widget("clock", "clock", 1, 1, 2, 1, s("Reloj", "Clock"), "clock"),
          widget("nowplaying", "nowplaying", 3, 1, 3, 2, s("Sonando", "Now playing"), "music"),
          widget("mixer", "mixer", 6, 1, 2, 1, s("Volumen", "Volume"), "adjustments-horizontal"),
          open("claude", 8, 1, "Claude", "sparkles", "ai", "https://claude.ai"),
          open("explorer", 1, 2, s("Archivos", "Files"), "folder", "app", "explorer"),
          open("browser", 2, 2, s("Navegador", "Browser"), "world", "app", "https://www.google.com"),
          keys("clip", 6, 2, s("Clip 30 s", "Clip 30 s"), "video", "game", "win+alt+g"),
          keys("snip", 7, 2, s("Recorte", "Snip"), "screenshot", "system", "win+shift+s"),
          open("spotify", 8, 2, "Spotify", "brand-spotify", "app", "spotify:"),
          media("prev", 1, 3, s("Anterior", "Previous"), "player-skip-back", "prev"),
          media("playpause", 2, 3, "Play", "player-play", "playpause"),
          media("next", 3, 3, s("Siguiente", "Next"), "player-skip-forward", "next"),
          media("voldown", 4, 3, s("Vol −", "Vol −"), "volume-2", "volumedown"),
          media("volup", 5, 3, s("Vol +", "Vol +"), "volume", "volumeup"),
          media("mute", 6, 3, s("Silencio", "Mute"), "volume-off", "mute"),
          keys("taskmgr", 7, 3, s("Tareas", "Task Manager"), "activity", "system", "ctrl+shift+esc"),
          open("settings", 8, 3, s("Ajustes", "Settings"), "settings", "system", "ms-settings:"),
        ],
      },
      {
        id: "shortcuts",
        name: s("Atajos", "Shortcuts"),
        icon: "keyboard",
        items: [
          keys("copy", 1, 1, s("Copiar", "Copy"), "copy", "system", "ctrl+c"),
          keys("paste", 2, 1, s("Pegar", "Paste"), "clipboard", "system", "ctrl+v"),
          keys("cut", 3, 1, s("Cortar", "Cut"), "cut", "system", "ctrl+x"),
          keys("undo", 4, 1, s("Deshacer", "Undo"), "arrow-back-up", "system", "ctrl+z"),
          keys("redo", 5, 1, s("Rehacer", "Redo"), "arrow-forward-up", "system", "ctrl+y"),
          keys("selectall", 6, 1, s("Todo", "Select all"), "select-all", "system", "ctrl+a"),
          keys("save", 7, 1, s("Guardar", "Save"), "device-floppy", "system", "ctrl+s"),
          keys("find", 8, 1, s("Buscar", "Find"), "search", "system", "ctrl+f"),
          keys("desktop", 1, 2, s("Escritorio", "Desktop"), "layout-dashboard", "system", "win+d"),
          keys("taskview", 2, 2, s("Ventanas", "Task view"), "layout-grid", "system", "win+tab"),
          keys("winsearch", 3, 2, s("Inicio Win", "Start search"), "brand-windows", "system", "win+s"),
          keys("clipboard", 4, 2, s("Portapapeles", "Clipboard"), "clipboard-list", "system", "win+v"),
          keys("explorerkey", 5, 2, s("Explorador", "Explorer"), "folder", "system", "win+e"),
          keys("closewin", 6, 2, s("Cerrar", "Close"), "x", "system", "alt+f4"),
          keys("newtab", 7, 2, s("Pestaña", "New tab"), "plus", "system", "ctrl+t"),
          keys("reopentab", 8, 2, s("Reabrir", "Reopen tab"), "restore", "system", "ctrl+shift+t"),
          open("gamebar", 1, 3, "Game Bar", "device-gamepad-2", "game", "ms-gamebar:"),
          item("notehello", 2, 3, s("Nota rápida", "Quick note"), "notes", "system", {
            type: "macro",
            steps: [
              { type: "open", target: "notepad" },
              { type: "delay", ms: 1200 },
              { type: "text", text: s("Nota desde oldeck\n", "Note from oldeck\n") },
            ],
          }),
        ],
      },
      {
        id: "monitor",
        name: "Monitor",
        icon: "activity",
        items: [
          widget("system", "system", 1, 1, 4, 3, s("Sistema", "System"), "cpu"),
          widget("weather", "weather", 5, 1, 2, 2, s("Clima", "Weather"), "cloud"),
          widget("speedtest", "speedtest", 7, 1, 2, 1, s("Velocidad", "Speed test"), "gauge"),
          keys("monitor-taskmgr", 7, 2, s("Tareas", "Task Manager"), "activity", "system", "ctrl+shift+esc"),
          open("monitor-settings", 8, 2, s("Energía", "Power"), "battery-charging", "system", "ms-settings:powersleep"),
        ],
      },
      {
        id: "claude",
        name: "Claude",
        icon: "sparkles",
        apps: ["windowsterminal", "claude"],
        items: [
          widget("claude-code", "claude", 1, 1, 4, 3, "Claude Code", "sparkles"),
          open("claude-web", 5, 1, "claude.ai", "world", "ai", "https://claude.ai"),
          open("claude-terminal", 6, 1, "Terminal", "terminal-2", "ai", "wt"),
        ],
      },
      {
        id: "spotify",
        name: "Spotify",
        icon: "brand-spotify",
        apps: ["spotify", "rocketleague"],
        items: [
          widget("sp-player", "spotify", 1, 1, 5, 3, "Spotify", "brand-spotify"),
          { ...widget("sp-mixer", "mixer", 6, 1, 3, 2, s("Volumen de Spotify", "Spotify volume"), "adjustments-horizontal"), app: "spotify" },
          item("sp-voldown", 6, 3, s("Vol −", "Vol −"), "volume-2", "media", { type: "appvolume", app: "spotify", change: "down" }),
          item("sp-volup", 7, 3, s("Vol +", "Vol +"), "volume", "media", { type: "appvolume", app: "spotify", change: "up" }),
          item("sp-mute", 8, 3, s("Silencio", "Mute"), "volume-off", "media", { type: "appvolume", app: "spotify", change: "mute" }),
        ],
      },
      {
        id: "calls",
        name: s("Llamadas", "Calls"),
        icon: "phone-call",
        apps: ["discord"],
        items: [
          widget("discord", "discord", 1, 1, 5, 3, "Discord", "brand-discord"),
          widget("soundboard", "soundboard", 6, 1, 3, 3, s("Sonidos", "Soundboard"), "volume"),
        ],
      },
      {
        id: "lol",
        name: "LoL",
        icon: "sword",
        apps: ["leagueclientux", "league of legends"],
        items: [widget("lol", "lol", 1, 1, 8, 3, "League of Legends", "sword")],
      },
      {
        id: "network",
        name: s("Red", "Network"),
        icon: "network",
        items: [
          widget("network", "network", 1, 1, 5, 3, s("Red", "Network"), "network"),
          widget("net-speed", "speedtest", 6, 1, 3, 3, s("Velocidad", "Speed test"), "gauge"),
        ],
      },
      {
        id: "explorer",
        name: s("Archivos", "Files"),
        icon: "folder",
        apps: ["explorer"],
        items: [
          widget("storage", "storage", 1, 1, 5, 3, s("Almacenamiento", "Storage"), "database"),
          open("ex-downloads", 6, 1, s("Descargas", "Downloads"), "download", "system", "shell:Downloads"),
          open("ex-documents", 7, 1, s("Documentos", "Documents"), "file-text", "system", "shell:Personal"),
          open("ex-desktop", 8, 1, s("Escritorio", "Desktop"), "device-desktop", "system", "shell:Desktop"),
          open("ex-pictures", 6, 2, s("Imágenes", "Pictures"), "photo", "system", "shell:My Pictures"),
          open("ex-pc", 7, 2, s("Este equipo", "This PC"), "device-laptop", "system", "shell:MyComputerFolder"),
          open("ex-bin", 8, 2, s("Papelera", "Recycle Bin"), "trash", "system", "shell:RecycleBinFolder"),
        ],
      },
      {
        id: "steam",
        name: "Steam",
        icon: "brand-steam",
        apps: ["steam", "steamwebhelper"],
        items: [
          widget("steam", "steam", 1, 1, 6, 3, "Steam", "brand-steam"),
          open("st-library", 7, 1, s("Biblioteca", "Library"), "books", "game", "steam://open/games"),
          open("st-downloads", 7, 2, s("Descargas", "Downloads"), "download", "game", "steam://open/downloads"),
          open("st-friends", 7, 3, s("Amigos", "Friends"), "users", "game", "steam://open/friends"),
          open("st-bigpicture", 8, 1, "Big Picture", "device-tv", "game", "steam://open/bigpicture"),
        ],
      },
      {
        id: "web",
        name: "Web",
        icon: "world",
        apps: ["chrome", "msedge", "firefox", "brave", "opera", "vivaldi"],
        items: [
          widget("web-browser", "browser", 1, 1, 4, 3, s("Pestañas", "Tabs"), "world"),
          widget("web-sites", "sites", 5, 1, 4, 2, s("Más visitados", "Most visited"), "star"),
          widget("web-playing", "nowplaying", 5, 3, 4, 1, s("Sonando", "Now playing"), "music"),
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

/** Writes a layout from the editor if it is valid; returns the problems otherwise. */
export async function saveLayout(l: unknown): Promise<string[]> {
  const errors = validateLayout(l);
  if (!errors.length) await writeJson(FILE, l);
  return errors;
}

export const findItem =(l: Layout, id: unknown) => l.pages.flatMap((p) => p.items).find((i) => i.id === id);
