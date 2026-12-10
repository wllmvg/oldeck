import type { Action, Category, Item, WidgetKind } from "./types";

export type TemplateItem = Omit<Item, "id">;
export interface Template {
  id: string;
  name: string;
  icon: string;
  items: TemplateItem[];
}

/** Ready-made pages for the PC's template gallery; every one fits a 5 × 3 grid. */
export function templates(spanish: boolean): Template[] {
  const s = (es: string, en: string) => (spanish ? es : en);
  const key = (col: number, row: number, label: string, icon: string, category: Category, action: Action): TemplateItem => ({
    kind: "key", col, row, label, icon, category, action,
  });
  const open = (col: number, row: number, label: string, icon: string, category: Category, target: string) => key(col, row, label, icon, category, { type: "open", target });
  const keys = (col: number, row: number, label: string, icon: string, category: Category, combo: string) => key(col, row, label, icon, category, { type: "keys", keys: combo });
  const widget = (widget: WidgetKind, col: number, row: number, w: number, h: number, label: string, icon: string): TemplateItem => ({
    kind: "widget", widget, col, row, w, h, label, icon,
  });
  return [
    {
      id: "gamer",
      name: s("Gamer", "Gaming"),
      icon: "device-gamepad-2",
      items: [
        widget("steam", 1, 1, 2, 2, s("Amigos", "Friends"), "brand-steam"),
        keys(3, 1, s("Clip 30 s", "Clip 30 s"), "video", "game", "win+alt+g"),
        keys(4, 1, s("Grabar", "Record"), "player-record", "game", "win+alt+r"),
        keys(5, 1, s("Captura", "Screenshot"), "camera", "game", "win+alt+printscreen"),
        open(3, 2, "Steam", "brand-steam", "game", "steam:"),
        open(4, 2, "Discord", "brand-discord", "app", "discord:"),
        keys(5, 2, s("Barra Xbox", "Xbox bar"), "brand-xbox", "game", "win+g"),
        key(1, 3, s("Anterior", "Previous"), "player-skip-back", "media", { type: "media", command: "prev" }),
        key(2, 3, "Play", "player-play", "media", { type: "media", command: "playpause" }),
        key(3, 3, s("Siguiente", "Next"), "player-skip-forward", "media", { type: "media", command: "next" }),
        widget("mixer", 4, 3, 2, 1, s("Volumen", "Volume"), "adjustments-horizontal"),
      ],
    },
    {
      id: "music",
      name: s("Música", "Music"),
      icon: "music",
      items: [
        widget("nowplaying", 1, 1, 3, 2, s("Sonando", "Now playing"), "music"),
        open(4, 1, "Spotify", "brand-spotify", "media", "spotify:"),
        key(5, 1, s("Silencio", "Mute"), "volume-off", "media", { type: "media", command: "mute" }),
        key(4, 2, s("Vol −", "Vol −"), "volume-2", "media", { type: "media", command: "volumedown" }),
        key(5, 2, s("Vol +", "Vol +"), "volume", "media", { type: "media", command: "volumeup" }),
        key(1, 3, s("Anterior", "Previous"), "player-skip-back", "media", { type: "media", command: "prev" }),
        key(2, 3, "Play", "player-play", "media", { type: "media", command: "playpause" }),
        key(3, 3, s("Siguiente", "Next"), "player-skip-forward", "media", { type: "media", command: "next" }),
        widget("mixer", 4, 3, 2, 1, s("Volumen", "Volume"), "adjustments-horizontal"),
      ],
    },
    {
      id: "work",
      name: s("Trabajo", "Work"),
      icon: "briefcase",
      items: [
        widget("clock", 1, 1, 2, 1, s("Reloj", "Clock"), "clock"),
        open(3, 1, s("Archivos", "Files"), "folder", "app", "explorer"),
        open(4, 1, s("Navegador", "Browser"), "world", "app", "https://www.google.com"),
        open(5, 1, "Claude", "sparkles", "ai", "https://claude.ai"),
        widget("system", 1, 2, 2, 2, s("Sistema", "System"), "cpu"),
        keys(3, 2, s("Recorte", "Snip"), "screenshot", "system", "win+shift+s"),
        keys(4, 2, s("Escritorio", "Desktop"), "layout-grid", "system", "win+d"),
        keys(5, 2, s("Bloquear", "Lock"), "lock", "system", "win+l"),
        keys(3, 3, s("Copiar", "Copy"), "copy", "app", "ctrl+c"),
        keys(4, 3, s("Pegar", "Paste"), "clipboard", "app", "ctrl+v"),
        keys(5, 3, s("Tareas", "Task Manager"), "activity", "system", "ctrl+shift+esc"),
      ],
    },
    {
      id: "stream",
      name: "Stream",
      icon: "broadcast",
      items: [
        widget("onair", 1, 1, 2, 2, s("En vivo", "On air"), "broadcast"),
        keys(3, 1, s("Escena 1", "Scene 1"), "square-number-1", "ai", "ctrl+alt+1"),
        keys(4, 1, s("Escena 2", "Scene 2"), "square-number-2", "ai", "ctrl+alt+2"),
        keys(5, 1, s("Escena 3", "Scene 3"), "square-number-3", "ai", "ctrl+alt+3"),
        keys(3, 2, s("Iniciar", "Go live"), "player-record", "game", "ctrl+alt+s"),
        keys(4, 2, s("Pausa", "Break"), "coffee", "home", "ctrl+alt+b"),
        open(5, 2, "Discord", "brand-discord", "app", "discord:"),
        widget("mixer", 1, 3, 2, 1, s("Volumen", "Volume"), "adjustments-horizontal"),
        key(3, 3, s("Silencio", "Mute"), "volume-off", "media", { type: "media", command: "mute" }),
        keys(4, 3, s("Recorte", "Snip"), "screenshot", "system", "win+shift+s"),
        widget("clock", 5, 3, 1, 1, s("Reloj", "Clock"), "clock"),
      ],
    },
  ];
}

const WIDGET_LOOK: Record<WidgetKind, [icon: string, w: number, h: number]> = {
  clock: ["clock", 2, 1], nowplaying: ["music", 3, 2], mixer: ["adjustments-horizontal", 2, 1], system: ["cpu", 2, 2],
  weather: ["cloud", 2, 1], speedtest: ["gauge", 2, 1], onair: ["broadcast", 2, 2], claude: ["sparkles", 2, 2],
  spotify: ["brand-spotify", 3, 2], discord: ["brand-discord", 2, 2], soundboard: ["volume", 3, 2], steam: ["brand-steam", 2, 2],
  storage: ["database", 2, 1], network: ["network", 2, 1], lol: ["sword", 3, 2],
  cpu: ["cpu", 1, 1], ram: ["device-sd-card", 1, 1], gpu: ["device-desktop-analytics", 1, 1], disk: ["database", 1, 1],
  browser: ["world", 4, 3],
  sites: ["star", 4, 2],
  status: ["layout-navbar", 8, 1],
  servers: ["server-2", 3, 2],
  tasks: ["checklist", 2, 2],
  git: ["git-commit", 3, 1],
  branches: ["git-branch", 2, 1],
};

/** The PC's library: common keys first, then every widget at its usual size. */
export function library(spanish: boolean, widgetNames: Record<WidgetKind, string>): TemplateItem[] {
  const s = (es: string, en: string) => (spanish ? es : en);
  const key = (label: string, icon: string, category: Category, action: Action): TemplateItem => ({ kind: "key", col: 1, row: 1, label, icon, category, action });
  return [
    key(s("Abrir app", "Open app"), "app-window", "app", { type: "open", target: "notepad" }),
    key(s("Abrir web", "Open site"), "world", "app", { type: "open", target: "https://www.google.com" }),
    key(s("Atajo", "Shortcut"), "keyboard", "system", { type: "keys", keys: "ctrl+c" }),
    key(s("Escribir texto", "Type text"), "text-size", "app", { type: "text", text: s("Hola", "Hello") }),
    key("Play", "player-play", "media", { type: "media", command: "playpause" }),
    key(s("Siguiente", "Next"), "player-skip-forward", "media", { type: "media", command: "next" }),
    key(s("Silencio", "Mute"), "volume-off", "media", { type: "media", command: "mute" }),
    key(s("Recorte", "Snip"), "screenshot", "system", { type: "keys", keys: "win+shift+s" }),
    key(s("Bloquear", "Lock"), "lock", "system", { type: "keys", keys: "win+l" }),
    ...(Object.keys(WIDGET_LOOK) as WidgetKind[]).map((widget): TemplateItem => {
      const [icon, w, h] = WIDGET_LOOK[widget];
      return { kind: "widget", widget, col: 1, row: 1, w, h, label: widgetNames[widget], icon };
    }),
  ];
}
