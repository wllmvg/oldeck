// The real icon of what a key opens: the app's own icon from Windows, or the site's icon for a web address.
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import script from "./win/icon.ps1" with { type: "text" };

export interface Icon {
  type: string;
  bytes: Uint8Array<ArrayBuffer>;
}
const MAX_BYTES = 512_000;
const TYPES: Record<string, string> = { png: "image/png", svg: "image/svg+xml", ico: "image/x-icon", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
const extOf = (type: string) => {
  const t = type.split(";")[0]!.trim().toLowerCase();
  if (t === "image/vnd.microsoft.icon") return "ico"; // the other name servers give .ico
  return Object.entries(TYPES).find(([, v]) => v === t)?.[0] ?? null;
};

/** The site's own icons, best first: the big touch icon, then the largest declared one. */
export function iconLinks(html: string, base: string): string[] {
  const found: { href: string; score: number }[] = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const attr = (name: string) => new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag)?.[1] ?? "";
    const rel = attr("rel").toLowerCase();
    const href = attr("href");
    if (!href || !/\bicon\b|apple-touch-icon/.test(rel)) continue;
    const size = Math.max(0, ...attr("sizes").split(/\s+/).map((s) => parseInt(s, 10) || 0));
    const score = /svg/i.test(attr("type")) || /\.svg(\?|$)/i.test(href) ? 1000 : rel.includes("apple-touch-icon") ? 500 + size : size;
    try {
      found.push({ href: new URL(href.replace(/&amp;/g, "&"), base).href, score });
    } catch {}
  }
  return [...found.sort((a, b) => b.score - a.score).map((f) => f.href), ...fallbacks(base)];
}
/** Where sites keep an icon without declaring it: the big phone one, then the small classic one. */
const fallbacks = (base: string) => [new URL("/apple-touch-icon.png", base).href, new URL("/favicon.ico", base).href];

async function fetchImage(url: string): Promise<Icon | null> {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "Mozilla/5.0 oldeck" } }).catch(() => null);
  const type = r?.headers.get("content-type") ?? "";
  if (!r?.ok || !extOf(type)) return null;
  const bytes = new Uint8Array(await r.arrayBuffer());
  return bytes.length && bytes.length <= MAX_BYTES ? { type: TYPES[extOf(type)!]!, bytes } : null;
}

async function webIcon(url: string): Promise<Icon | null> {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "Mozilla/5.0 oldeck" } }).catch(() => null);
  const html = r?.ok ? (await r.text()).slice(0, 300_000) : "";
  const landed = r?.url || url;
  // mail.google.com sends you to a sign-in page without its icon; its own favicon is still Gmail's
  const own = new URL(landed).host !== new URL(url).host ? fallbacks(url) : [];
  for (const link of [...new Set([...own, ...iconLinks(html, landed)])].slice(0, 6)) {
    const icon = await fetchImage(link);
    if (icon) return icon;
  }
  return null;
}

/** Windows' own big icon for an app, a folder (shell:Downloads), a protocol (steam://) or Settings, in a short-lived PowerShell. */
async function shellIcon(target: string, dir: string): Promise<Icon | null> {
  const path = join(dir, "icon.ps1");
  await writeFile(path, "﻿" + script); // the BOM makes Windows PowerShell 5.1 read it as UTF-8
  const p = Bun.spawn(["powershell.exe", "-STA", "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path], {
    env: { ...process.env, OLDECK_ICON: target },
    stdout: "pipe",
    stderr: "ignore",
    windowsHide: true,
  });
  const out = (await new Response(p.stdout).text()).trim();
  if ((await p.exited) !== 0 || !out) return null;
  return { type: "image/png", bytes: new Uint8Array(Buffer.from(out, "base64")) };
}

/** Icons by target, kept in the data folder so each is looked up once. */
export function createIcons(dataDir: string) {
  const dir = join(dataDir, "icons");
  // shortcut: a lookup that failed (offline, no icon) is not retried until oldeck restarts
  const memo = new Map<string, Promise<Icon | null>>();
  async function load(target: string): Promise<Icon | null> {
    await mkdir(dir, { recursive: true });
    const key = createHash("sha1").update(target).digest("hex");
    const cached = (await readdir(dir)).find((f) => f.startsWith(key + "."));
    if (cached) return { type: TYPES[cached.split(".")[1]!] ?? "image/png", bytes: new Uint8Array(await readFile(join(dir, cached))) };
    const icon = /^https?:\/\//i.test(target) ? await webIcon(target) : process.platform === "win32" ? await shellIcon(target, dir) : null;
    if (icon) await writeFile(join(dir, `${key}.${extOf(icon.type) ?? "png"}`), icon.bytes);
    return icon;
  }
  return (target: string) => {
    let p = memo.get(target);
    if (!p) memo.set(target, (p = load(target).catch(() => null)));
    return p;
  };
}
