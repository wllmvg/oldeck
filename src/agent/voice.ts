// What the Alexa skill says, shown on the phone. The skill posts each answer encrypted (AES-256-GCM) to a private
// ntfy.sh topic and this agent listens there, so no port opens on the PC and ntfy only ever sees ciphertext.
import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { dataDir, readJson, writeJson } from "./config";
import { POWER, type Power } from "./power";
import { alexaAskFrom, replyParts, type AlexaAsk } from "./alexa";

export interface VoiceConfig {
  /** the ntfy.sh topic; random, so nobody else posts to it by chance */
  topic: string;
  /** 32 bytes, base64 */
  key: string;
}
const FILE = "voice.json";
/** older messages are a replay or a late delivery: the moment has passed */
export const VOICE_MAX_AGE_MS = 60_000;
export const VOICE_MAX_TEXT = 600;
/** "muéstrame la letra en el oldeck": what to read on the panel, kept under ntfy's 4 KB once sealed */
export const VOICE_MAX_DETAIL = 2000;
/** a search waits for the PC as long as ntfy keeps a message (12 h), so a PC that was off shows it when oldeck starts */
export const SEARCH_MAX_AGE_MS = 12 * 3600_000;
const MAX_SOURCES = 5;
/** What Alexa found on the web, sent with "mándalo al PC". */
export interface Search {
  question: string;
  answer: string;
  summary: string;
  sources: { title: string; url: string; snippet: string }[];
}
/** text "" means Alexa stopped listening; open means it is still waiting for the next command;
 * search (when there is one) is to show on the PC; power (when set) is an order for the PC; either way the rest is ignored */
export interface VoiceMsg {
  text: string;
  open: boolean;
  /** longer text for the panel ("muéstrame la letra"), "" when there is none */
  detail: string;
  search: Search | null;
  power: Power | null;
  /** "pasa la canción a mi celular": where Spotify should go, and the id the skill waits for in the reply */
  music: { to: "phone" | "pc"; id: string } | null;
  /** the skill asking what oldeck sees, or sending the phones' commands */
  ask: AlexaAsk | null;
}
const SEEN = "voice-seen.json";

/** The topic and key, made once; the skill needs the same two values. */
export async function voiceSetup(): Promise<VoiceConfig> {
  const now = await readJson<VoiceConfig | null>(FILE, null);
  if (now) return now;
  const made = { topic: `oldeck-${randomBytes(12).toString("hex")}`, key: randomBytes(32).toString("base64") };
  await writeJson(FILE, made);
  return made;
}

export const loadVoice = () => readJson<VoiceConfig | null>(FILE, null);

/** base64(iv 12 | tag 16 | ciphertext of {"t": text, "at": ms, "o": 0|1, "w"?: search}): the same layout the skill writes,
 * where search is {"p": question, "r": answer, "s": summary, "c": [{"t": title, "u": url, "x": snippet}]},
 * or {"t": "", "at", "o": 0, "e": power} for a power order, or {..., "m": "phone"|"pc", "q": id} to move Spotify.
 * oldeck's replies to the skill are {"t": result, "at", "r": id} on the same topic. Tests use it. */
export function sealVoice(text: string, key: Buffer, at = Date.now(), open = false, search?: unknown, power?: string, extra?: object): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(JSON.stringify({ t: text, at, o: open ? 1 : 0, ...(search ? { w: search } : {}), ...(power ? { e: power } : {}), ...extra })), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}

/** The message, or null when it is not ours, was changed on the way, or is too old. */
export function openVoice(msg: string, key: Buffer, now = Date.now()): VoiceMsg | null {
  try {
    const raw = Buffer.from(msg, "base64");
    if (raw.length < 29) return null;
    const d = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    const j = JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8"));
    // r: our own reply to the skill, which comes back through the same topic
    if (typeof j?.t !== "string" || typeof j.at !== "number" || j.r !== undefined) return null;
    const power: Power | null = POWER.includes(j.e) ? j.e : null;
    const music = (j.m === "phone" || j.m === "pc") && typeof j.q === "string" && /^[0-9a-f]{1,32}$/.test(j.q) ? { to: j.m as "phone" | "pc", id: j.q } : null;
    const ask = power || music ? null : alexaAskFrom(j);
    const search = power || music || ask ? null : searchFrom(j.w);
    // a power order only counts the moment it is given: one that waited for the PC to come back is dropped
    if (Math.abs(now - j.at) > (search ? SEARCH_MAX_AGE_MS : VOICE_MAX_AGE_MS)) return null;
    return { text: j.t.trim().slice(0, VOICE_MAX_TEXT), open: j.o === 1, detail: str(j.d, VOICE_MAX_DETAIL), search, power, music, ask };
  } catch {
    return null; // wrong key or tampered: GCM refuses it
  }
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** The search in the message, with only web addresses kept; null when there is nothing to show. */
function searchFrom(w: any): Search | null {
  if (!w || typeof w !== "object") return null;
  const sources = (Array.isArray(w.c) ? w.c : [])
    .map((c: any) => ({ title: str(c?.t, 200), url: webLink(c?.u) ?? "", snippet: str(c?.x, 1000) }))
    .filter((c: Search["sources"][number]) => c.url)
    .slice(0, MAX_SOURCES);
  const s = { question: str(w.p, 300), answer: str(w.r, 1500), summary: str(w.s, 1500), sources };
  return s.answer || s.summary || sources.length ? s : null;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A page to read the search on the PC: no scripts, everything escaped, links only to web addresses. */
export function searchPage(s: Search, at = Date.now()): string {
  const when = new Date(at).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
  const host = (u: string) => URL.parse(u)?.hostname.replace(/^www\./, "") ?? "";
  const sources = s.sources
    .map((c) => `<li><a href="${esc(c.url)}" rel="noreferrer"><b>${esc(c.title || host(c.url))}</b><small>${esc(host(c.url))}</small></a>${c.snippet ? `<p>${esc(c.snippet)}</p>` : ""}</li>`)
    .join("");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${esc(s.question || "Búsqueda de Alexa")}</title><style>
:root{color-scheme:dark;--bg:#0b0a10;--card:#15131d;--line:#26232f;--text:#ecebf2;--dim:#8b889c;--accent:#22d3ee}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:400 17px/1.55 system-ui,"Segoe UI",Roboto,sans-serif}
main{max-width:720px;margin:0 auto;padding:56px 24px 72px}
.cap{font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--accent)}.cap span{color:var(--dim);margin-left:10px;letter-spacing:.04em}
h1{font-size:30px;line-height:1.2;margin:12px 0 22px;text-wrap:balance}
.answer{font-size:19px;margin:0 0 18px}
.summary{margin:0 0 36px;padding:14px 18px;background:color-mix(in srgb,var(--accent) 8%,var(--card));border-radius:10px;color:#cfcdd9}.summary b{display:block;font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--accent);margin-bottom:4px}
h2{font-size:13px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--dim);margin:0 0 12px}
ol{list-style:none;margin:0;padding:0;display:grid;gap:12px}
li{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 18px}
li a{display:flex;flex-direction:column;gap:2px;color:var(--text);text-decoration:none}li a:hover b{color:var(--accent)}
li small{color:var(--dim);font-size:13px}li p{margin:10px 0 0;color:#bdbbc8;font-size:15px}
</style></head><body><main>
<div class="cap">Búsqueda de Alexa<span>${esc(when)}</span></div>
${s.question ? `<h1>${esc(s.question.charAt(0).toUpperCase() + s.question.slice(1))}</h1>` : ""}
${s.answer ? `<p class="answer">${esc(s.answer)}</p>` : ""}
${s.summary && s.summary !== s.answer ? `<p class="summary"><b>Resumen de internet</b>${esc(s.summary)}</p>` : ""}
${sources ? `<h2>Fuentes</h2><ol>${sources}</ol>` : ""}
</main></body></html>`;
}

/** Writes the page to the data folder and opens it in the default browser. */
// shortcut: the pages are never deleted (a few KB each); prune the folder if it ever grows.
export async function showSearch(s: Search, at = Date.now()): Promise<void> {
  const dir = join(dataDir(), "alexa");
  await mkdir(dir, { recursive: true });
  const file = join(dir, `busqueda-${at}.html`);
  await writeFile(file, searchPage(s, at));
  openLink(pathToFileURL(file).href);
}

/** An http(s) address in its normalized form, or null: the links come from web search results. */
export function webLink(u: unknown): string | null {
  const url = typeof u === "string" && u.length <= 2048 ? URL.parse(u) : null;
  return url && (url.protocol === "https:" || url.protocol === "http:") ? url.href : null;
}

/** Opens a page or file URL in the default browser. No shell: the URL reaches Windows as one argument, never parsed by cmd. */
export function openLink(url: string): void {
  spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], { stdio: "ignore", windowsHide: true }).on("error", (e) => console.error(`voice: ${e.message}`));
}

/** Tells the skill how an order went; it waits a few seconds for this on the same topic. */
export async function replyVoice(cfg: VoiceConfig, id: string, result: string): Promise<void> {
  const body = sealVoice(result, Buffer.from(cfg.key, "base64"), Date.now(), false, undefined, undefined, { r: id });
  const r = await fetch(`https://ntfy.sh/${encodeURIComponent(cfg.topic)}`, { method: "POST", body });
  if (!r.ok) throw new Error(`ntfy ${r.status}`);
}

/** Sends the skill a reply with data, in as many pieces as it takes: {"r": id, "i": n, "n": total, "z": deflated base64}. */
export async function replyData(cfg: VoiceConfig, id: string, data: unknown): Promise<void> {
  const key = Buffer.from(cfg.key, "base64");
  const parts = replyParts(data);
  for (let i = 0; i < parts.length; i++) {
    const body = sealVoice("", key, Date.now(), false, undefined, undefined, { r: id, i, n: parts.length, z: parts[i] });
    const r = await fetch(`https://ntfy.sh/${encodeURIComponent(cfg.topic)}`, { method: "POST", body });
    if (!r.ok) throw new Error(`ntfy ${r.status}`);
  }
}

/** Follows the topic's live stream, reconnecting with backoff; returns a stop function.
 * Resumes after the last message it handled, so what arrived while oldeck was off is read at start. */
export function listenVoice(cfg: VoiceConfig, onMsg: (m: VoiceMsg) => void): () => void {
  const key = Buffer.from(cfg.key, "base64");
  let stop = false;
  let ctl: AbortController | null = null;
  let delay = 2000;
  (async () => {
    let since = (await readJson<{ id?: string } | null>(SEEN, null))?.id;
    // one save at a time: two at once raced on the same temp file
    let saving = Promise.resolve();
    while (!stop) {
      ctl = new AbortController();
      try {
        // the first start ever has no id: only what arrives from now on
        const q = since && /^[A-Za-z0-9]+$/.test(since) ? `?since=${since}` : "";
        const r = await fetch(`https://ntfy.sh/${encodeURIComponent(cfg.topic)}/json${q}`, { signal: ctl.signal });
        if (!r.ok || !r.body) throw new Error(`ntfy ${r.status}`);
        delay = 2000;
        const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += value;
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl);
            buf = buf.slice(nl + 1);
            let m: any;
            try {
              m = JSON.parse(line);
            } catch {
              continue;
            }
            if (m?.event !== "message" || typeof m.message !== "string") continue;
            if (typeof m.id === "string") {
              since = m.id;
              const id = since;
              saving = saving.then(() => writeJson(SEEN, { id })).catch((e) => console.error(`voice: ${e.message}`));
            }
            const v = openVoice(m.message, key);
            if (v) onMsg(v);
          }
        }
      } catch (e: any) {
        if (!stop) console.error(`voice: ${e?.message ?? e}`);
      }
      if (stop) break;
      await Bun.sleep(delay);
      delay = Math.min(delay * 2, 60_000);
    }
  })();
  return () => {
    stop = true;
    ctl?.abort();
  };
}
