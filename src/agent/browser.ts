// The browser page: what tab is open, and the browser's own shortcuts, sent to its window and nowhere else.
import { Database } from "bun:sqlite";
import { copyFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseCombo } from "./keys";

export const BROWSER_APPS = ["chrome", "msedge", "firefox", "brave", "opera", "vivaldi"];
const KEYS = {
  back: "alt+left",
  forward: "alt+right",
  reload: "f5",
  prevtab: "ctrl+shift+tab",
  nexttab: "ctrl+tab",
  newtab: "ctrl+t",
  close: "ctrl+w",
  reopen: "ctrl+shift+t",
} as const;
export type BrowserAction = keyof typeof KEYS;
export const isBrowserAction = (v: unknown): v is BrowserAction => typeof v === "string" && Object.hasOwn(KEYS, v);
export const browserArgs = (a: BrowserAction) => ({ procs: BROWSER_APPS, prefer: "", strict: false, vks: parseCombo(KEYS[a])! });

/** "Inicio - YouTube - Google Chrome" → "Inicio - YouTube". */
// shortcut: Edge's profile name ("- Personal") stays; it can't be told apart from a title that has dashes
export function tabTitle(window: string): string {
  return window.replace(/\s+[-—–]\s+(?:Google Chrome|Mozilla Firefox|Microsoft​?\s?Edge|Brave|Opera|Vivaldi)\s*$/u, "").trim();
}

/** What Chrome adds to a tab's name for screen readers, taken off: "Uso de memoria de Wikipedia: 39,2 MB" → "Wikipedia". */
// shortcut: only the Spanish wordings seen so far (memory, audio); add a language's when its tabs show them
export function tabName(name: string): string {
  return name.replace(/^Uso de memoria de (.+): [\d.,]+\s?[KMG]B$/u, "$1").replace(AUDIO, "").trim();
}
const AUDIO = /: reproducción de audio$/u;

/** A tab as the helper reads it from the browser's tab strip. */
export interface RawTab {
  /** UI Automation's id for the tab; good while the tab is open */
  id: string;
  /** what the tab strip calls it, with what Chrome adds for screen readers */
  name: string;
  /** the window's title, for the tab shown in it; "" for the others */
  window: string;
  /** the tab shown in its window */
  active: boolean;
  app: string;
  /** which window, 1 for the one in front */
  win: number;
}
export interface Tab extends Omit<RawTab, "name" | "window"> {
  title: string;
  /** making sound right now */
  audio: boolean;
  /** the site, when the history has a page with this title: for its icon */
  host?: string;
}

/** The tab as the phone shows it: a clean title, whether it plays sound, and its site when the history knows it. */
export function toTab(raw: RawTab, hosts: Map<string, string>): Tab {
  const title = raw.active && raw.window ? tabTitle(raw.window) : tabName(raw.name);
  const host = hosts.get(title);
  return { id: raw.id, title, active: raw.active, app: raw.app, win: raw.win, audio: AUDIO.test(raw.name), ...(host ? { host } : {}) };
}
export const TAB_OPS = ["select", "close"] as const;
export type TabOp = (typeof TAB_OPS)[number];
export const isTabId = (v: unknown): v is string => typeof v === "string" && /^-?\d+(\.-?\d+){1,15}$/.test(v);

export interface Site {
  host: string;
  visits: number;
}
const SITES_SHOWN = 8;
const SITE_DAYS = 30;
/** Windows file times count microseconds from 1601; Chromium's history uses them. */
const toWebkit = (ms: number) => (ms + 11_644_473_600_000) * 1000;
// the PC itself, the router or oldeck's own panel are not sites you visit
const LOCAL = /^(localhost|\d{1,3}(\.\d{1,3}){3}|\[[\d:a-f]+\])(:\d+)?$|\.(local|lan|home|internal)$/i;
export const isSiteHost = (v: unknown): v is string => typeof v === "string" && v.length <= 253 && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(v) && !LOCAL.test(v);

/** Visits per URL → the most visited sites, by host. */
export function rankSites(rows: { url: string; n: number }[], limit = SITES_SHOWN): Site[] {
  const hosts = new Map<string, number>();
  for (const r of rows) {
    const u = URL.parse(r.url);
    if (!u || !/^https?:$/.test(u.protocol) || !isSiteHost(u.host)) continue;
    hosts.set(u.host, (hosts.get(u.host) ?? 0) + r.n);
  }
  return [...hosts].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([host, visits]) => ({ host, visits }));
}

/** Where each Chromium browser keeps its profiles, under %LOCALAPPDATA%. */
const PROFILES: Record<string, string> = {
  chrome: "Google/Chrome/User Data",
  msedge: "Microsoft/Edge/User Data",
  brave: "BraveSoftware/Brave-Browser/User Data",
  vivaldi: "Vivaldi/User Data",
};

let copies = 0;
/** One query on a copy of that browser's history (Chrome's when it isn't a Chromium one). */
// shortcut: Firefox and Opera keep history elsewhere and get Chrome's; add their paths if someone uses them
async function queryHistory<T>(app: string, sql: string, ...params: number[]): Promise<T[]> {
  const root = join(process.env.LOCALAPPDATA ?? "", PROFILES[app] ?? PROFILES.chrome!);
  const state = await readFile(join(root, "Local State"), "utf8").then(JSON.parse).catch(() => null);
  const last = state?.profile?.last_used;
  const profile = typeof last === "string" && /^[\w .-]+$/.test(last) && !last.includes("..") ? last : "Default";
  // the browser keeps its history locked while it runs; a copy reads fine
  const copy = join(tmpdir(), `oldeck-history-${process.pid}-${++copies}.db`);
  await copyFile(join(root, profile, "History"), copy);
  try {
    const db = new Database(copy, { readonly: true });
    try {
      return db.query(sql).all(...params) as T[];
    } finally {
      db.close();
    }
  } finally {
    await rm(copy, { force: true });
  }
}

/** The sites you visited most in the last month. */
export async function topSites(app: string, now = Date.now()): Promise<Site[]> {
  const sql = "SELECT u.url AS url, COUNT(*) AS n FROM visits v JOIN urls u ON u.id = v.url WHERE v.visit_time > ? GROUP BY u.id";
  return rankSites(await queryHistory<{ url: string; n: number }>(app, sql, toWebkit(now - SITE_DAYS * 86_400_000)));
}

/** Page title → its site, newest visit first: the tab strip gives titles, the icon needs the site. */
export function hostsByTitle(rows: { title: string; url: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of rows) {
    const host = URL.parse(r.url)?.host;
    if (r.title && !out.has(r.title) && isSiteHost(host)) out.set(r.title, host);
  }
  return out;
}

/** The sites of the pages you opened lately, by title. */
export async function titleHosts(app: string, now = Date.now()): Promise<Map<string, string>> {
  // only visits that end a redirect chain: a Google ad link (google.com/aclk) is saved with the title of the shop it leads to
  const sql =
    "SELECT u.title AS title, u.url AS url FROM visits v JOIN urls u ON u.id = v.url WHERE u.title != '' AND v.visit_time > ? AND (v.transition & 0x20000000) != 0 ORDER BY v.visit_time DESC LIMIT 5000";
  return hostsByTitle(await queryHistory<{ title: string; url: string }>(app, sql, toWebkit(now - SITE_DAYS * 86_400_000)));
}
