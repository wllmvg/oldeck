import { open, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join, resolve, sep } from "node:path";

/** Where Claude Code keeps its transcripts (CLAUDE_CONFIG_DIR moves it, like Claude Code itself). */
export const claudeDir = () => process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude");

/** Claude (or its terminal) is the app in front on the PC: you are already looking at it, so there is nothing to tell. */
export const lookingAtClaude = (front: string | null | undefined, apps = ["claude", "windowsterminal"]) => !!front && apps.some((a) => a.toLowerCase() === front.toLowerCase());

export interface SessionInfo {
  id: string;
  project: string;
  title: string;
  /** ms since epoch of the last message */
  updated: number;
  /** written to in the last minute */
  active: boolean;
  /** where it runs: "claude-desktop", "cli", "claude-vscode"… */
  app: string;
  /** the question Claude left for you at the end of its turn, until you answer */
  decision: Decision | null;
}
export interface Decision {
  /** the tool call that asked: a phone hides the one it dismissed */
  id: string;
  ask: string;
  options: string[];
  /** ms since epoch when it was asked */
  at: number;
}
export interface ChatLine {
  id: string;
  role: "user" | "assistant" | "tool";
  text: string;
}
export interface Usage {
  /** the current 5-hour window, or null when none is open */
  block: { start: number; resetAt: number; tokens: number; messages: number } | null;
  week: { tokens: number; messages: number };
}
/** A subagent a session started (Explore, a fork, a web fetch…), from its .meta.json next to the session. */
export interface AgentInfo {
  id: string;
  /** the session that started it */
  session: string;
  /** "Explore", "web-fetch", "general-purpose"… */
  type: string;
  description: string;
  running: boolean;
  /** ms since epoch of its last write */
  updated: number;
}
export interface ClaudeSummary {
  sessions: SessionInfo[];
  usage: Usage;
  /** the subagents of the sessions listed, running first, then the newest */
  agents: AgentInfo[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isSessionId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const HOUR = 3_600_000;
const BLOCK = 5 * HOUR;
const WEEK = 7 * 24 * HOUR;
const MAX_TEXT = 4000;
const ACTIVE_MS = 60_000;
const WORKING_MS = 30 * 60_000; // written to, but no message in this long: a rewrite, not Claude working
const SESSIONS_SCANNED = 40;
/** the most recent sessions the panel lists */
const SESSIONS_SHOWN = 5;
const AGENTS_SHOWN = 8;
const AGENTS_MAX_AGE = 24 * HOUR;

/** One subagent from its meta file. Running: not marked finished and still being written to. */
export function agentFrom(id: string, session: string, meta: any, mtime: number, now: number): AgentInfo {
  const fresh = now - mtime < (meta?.finished === undefined ? ACTIVE_MS : WORKING_MS);
  return {
    id,
    session,
    type: clip(String(meta?.agentType ?? "agent"), 40),
    description: clip(String(meta?.description ?? "").replace(/\s+/g, " ").trim(), 120),
    running: meta?.finished !== true && fresh,
    updated: Math.round(mtime),
  };
}

const parse = (line: string) => {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
};
const clip = (s: string, n = MAX_TEXT) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** Reads `bytes` from `from`; the first partial line is dropped when reading from the middle. */
async function readLines(path: string, from: number, bytes: number): Promise<string[]> {
  const lines = (await readBytes(path, from, bytes)).toString("utf8").split("\n");
  if (from > 0) lines.shift();
  return lines.filter(Boolean);
}
const tail = async (path: string, size: number, bytes: number) => readLines(path, Math.max(0, size - bytes), Math.min(size, bytes));

/** The last lines of a transcript Claude Code wrote (only files under its projects folder), or null. */
export async function transcriptTail(path: unknown, bytes = 512_000): Promise<string[] | null> {
  if (typeof path !== "string" || !path.endsWith(".jsonl")) return null;
  const full = resolve(path);
  if (!full.toLowerCase().startsWith(resolve(claudeDir(), "projects").toLowerCase() + sep)) return null;
  const s = await stat(full).catch(() => null);
  return s ? tail(full, s.size, bytes) : null;
}

/** Every transcript Claude Code wrote, newest first. Subagent transcripts live in subfolders and are left out. */
async function transcripts(): Promise<{ id: string; path: string; mtime: number; size: number }[]> {
  const root = join(claudeDir(), "projects");
  const dirs = await readdir(root).catch(() => [] as string[]);
  const found = await Promise.all(
    dirs.map(async (d) => {
      const files = await readdir(join(root, d)).catch(() => [] as string[]);
      return Promise.all(
        files
          .filter((f) => f.endsWith(".jsonl") && isSessionId(f.slice(0, -6)))
          .map(async (f) => {
            const path = join(root, d, f);
            const s = await stat(path).catch(() => null);
            return s && { id: f.slice(0, -6), path, mtime: s.mtimeMs, size: s.size };
          }),
      );
    }),
  );
  return found.flat().filter((x) => x !== null).sort((a, b) => b.mtime - a.mtime);
}

/** The text a person typed, or null for tool results, reminders and other wrappers Claude Code adds. */
function userText(content: unknown): string | null {
  const text = typeof content === "string" ? content : Array.isArray(content) ? content.filter((c) => c?.type === "text").map((c) => c.text).join("\n") : "";
  const command = /<command-name>([^<]+)<\/command-name>/.exec(text);
  if (command) return command[1]!;
  return text.trim() && !text.trimStart().startsWith("<") ? text : null;
}

/** Title and project of a transcript, from its first and last lines. */
export function describe(head: string[], end: string[]): { title: string; project: string; app: string; decision: Decision | null; last: number } {
  let last = 0; // the last message, not the last write: the Claude app rewrites old transcripts now and then
  let title = "";
  let first = "";
  let cwd = "";
  let app = "";
  let decision: Decision | null = null;
  let askId = ""; // the open AskUserQuestion call, if the decision is one
  for (const line of [...head, ...end]) {
    const o = parse(line);
    if (!o) continue;
    if (o.type === "custom-title" && o.customTitle) title = o.customTitle;
    else if (o.type === "summary" && o.summary && !title) title = o.summary;
    else if (o.type === "user" && !o.isMeta && !o.isSidechain) {
      const text = userText(o.message?.content);
      if (text !== null) {
        first ||= text;
        decision = null; // you answered
      }
      // the answer to a question Claude asked with options (wrap_up's own result comes at once and answers nothing)
      const content = o.message?.content;
      if (askId && Array.isArray(content) && content.some((c: any) => c?.type === "tool_result" && c.tool_use_id === askId)) decision = null;
    } else if (o.type === "assistant" && !o.isSidechain && Array.isArray(o.message?.content)) {
      const at = Date.parse(o.timestamp) || 0;
      for (const c of o.message.content) {
        if (c?.type !== "tool_use") continue;
        const id = typeof c.id === "string" ? c.id : "";
        // the desktop app's "next step" box: a question and its buttons, answered only on the PC
        if (c.name === "mcp__ccd_turn__wrap_up" && typeof c.input?.ask === "string")
          (askId = ""), (decision = {
            id,
            ask: clip(c.input.ask, 200),
            options: (Array.isArray(c.input.actions) ? c.input.actions : []).map((a: any) => clip(String(a?.label ?? a?.action ?? ""), 40)).filter(Boolean),
            at,
          });
        // a question with options; the desktop app asks it in its own window, without the permission hook
        else if (c.name === "AskUserQuestion" && Array.isArray(c.input?.questions) && c.input.questions.length) {
          const q = c.input.questions[0];
          const more = c.input.questions.length - 1;
          askId = id;
          decision = {
            id,
            ask: clip(String(q?.question ?? ""), 200) + (more > 0 ? ` (+${more})` : ""),
            options: (Array.isArray(q?.options) ? q.options : []).map((x: any) => clip(String(x?.label ?? ""), 40)).filter(Boolean),
            at,
          };
        }
      }
    }
    if (!cwd && typeof o.cwd === "string") cwd = o.cwd;
    if (typeof o.entrypoint === "string") app = o.entrypoint;
    if ((o.type === "user" || o.type === "assistant") && !o.isSidechain) last = Math.max(last, Date.parse(o.timestamp) || 0);
  }
  return { title: clip((title || first).replace(/\s+/g, " ").trim(), 80), project: cwd ? basename(cwd) : "", app, decision, last };
}

/** The readable part of a transcript: what was asked, what Claude said, and which tools it used. */
export function chatFrom(lines: string[], limit = 80): ChatLine[] {
  const out: ChatLine[] = [];
  for (const line of lines) {
    // skip the huge request copies without parsing them
    if (!line.startsWith('{"parentUuid"') && !line.includes('"type":"user"') && !line.includes('"type":"assistant"')) continue;
    const o = parse(line);
    if (!o || o.isSidechain || o.isMeta) continue;
    const content = o.message?.content;
    if (o.type === "user") {
      const text = userText(content);
      if (text) out.push({ id: o.uuid, role: "user", text: clip(text) });
    } else if (o.type === "assistant" && Array.isArray(content)) {
      content.forEach((c: any, i: number) => {
        if (c?.type === "text" && c.text?.trim()) out.push({ id: `${o.uuid}-${i}`, role: "assistant", text: clip(c.text) });
        else if (c?.type === "tool_use") out.push({ id: `${o.uuid}-${i}`, role: "tool", text: toolLine(c.name, c.input) });
      });
    }
  }
  return out.slice(-limit);
}

/** "Bash · bun test" — the tool and the one field that says what it does. */
export function toolLine(name: string, input: any): string {
  const detail = input?.description ?? input?.command ?? input?.file_path ?? input?.pattern ?? input?.url ?? input?.query ?? "";
  return clip(detail ? `${name} · ${String(detail).replace(/\s+/g, " ")}` : name, 200);
}

/** Groups usage into Claude's 5-hour windows: a window starts on the hour of the first message after the last one closed. */
export function usageFrom(entries: { t: number; tokens: number }[], now: number): Usage {
  const sorted = [...entries].sort((a, b) => a.t - b.t);
  let block: Usage["block"] = null;
  for (const e of sorted) {
    if (!block || e.t >= block.resetAt) {
      const start = Math.floor(e.t / HOUR) * HOUR;
      block = { start, resetAt: start + BLOCK, tokens: 0, messages: 0 };
    }
    block.tokens += e.tokens;
    block.messages++;
  }
  const week = sorted.filter((e) => e.t > now - WEEK);
  return {
    block: block && now < block.resetAt ? block : null,
    week: { tokens: week.reduce((s, e) => s + e.tokens, 0), messages: week.length },
  };
}

/** Reads transcripts as they grow, so only new lines are parsed after the first scan. */
export function createClaude() {
  const files = new Map<string, { size: number; byMsg: Map<string, { t: number; tokens: number }> }>();
  const described = new Map<string, { mtime: number } & ReturnType<typeof describe>>();

  async function usage(list: Awaited<ReturnType<typeof transcripts>>, now: number): Promise<Usage> {
    const all: { t: number; tokens: number }[] = [];
    for (const f of list.filter((f) => f.mtime > now - WEEK)) {
      let s = files.get(f.path);
      if (!s || f.size < s.size) files.set(f.path, (s = { size: 0, byMsg: new Map() }));
      if (f.size > s.size) {
        const bytes = await readBytes(f.path, s.size, f.size - s.size).catch(() => null);
        // only whole lines; a line still being written is read next time from its start
        const end = bytes ? bytes.lastIndexOf(10) + 1 : 0;
        if (!bytes || end === 0) {
          all.push(...s.byMsg.values());
          continue;
        }
        s.size += end;
        for (const line of bytes.subarray(0, end).toString("utf8").split("\n")) {
          if (!line.includes('"usage"') || !line.includes('"type":"assistant"')) continue;
          const o = parse(line);
          const u = o?.message?.usage;
          const id = o?.message?.id;
          if (o?.type !== "assistant" || !u || !id) continue;
          // every content block repeats the message's usage; count each message once
          s.byMsg.set(id, { t: Date.parse(o.timestamp), tokens: (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) });
        }
      }
      all.push(...s.byMsg.values());
    }
    return usageFrom(all.filter((e) => Number.isFinite(e.t)), now);
  }

  const metas = new Map<string, { mtime: number; meta: any }>();
  /** The subagents in a session's own folder ("<id>/subagents/agent-*.meta.json"); a meta file is read again only when it changes. */
  async function agentsOf(session: string, transcript: string, now: number): Promise<AgentInfo[]> {
    const dir = join(transcript.slice(0, -".jsonl".length), "subagents");
    const names = await readdir(dir).catch(() => [] as string[]);
    const out = await Promise.all(
      names
        .filter((n) => n.startsWith("agent-") && n.endsWith(".meta.json"))
        .map(async (n) => {
          const id = n.slice("agent-".length, -".meta.json".length);
          const metaPath = join(dir, n);
          const [m, log] = await Promise.all([stat(metaPath).catch(() => null), stat(join(dir, `agent-${id}.jsonl`)).catch(() => null)]);
          if (!m) return null;
          let cached = metas.get(metaPath);
          if (!cached || cached.mtime !== m.mtimeMs) {
            const meta = await Bun.file(metaPath).json().catch(() => null);
            metas.set(metaPath, (cached = { mtime: m.mtimeMs, meta }));
          }
          return agentFrom(id, session, cached.meta, Math.max(m.mtimeMs, log?.mtimeMs ?? 0), now);
        }),
    );
    return out.filter((a) => a !== null);
  }

  return {
    /** Recent sessions and the usage estimate. */
    async summary(now = Date.now()): Promise<ClaudeSummary> {
      const list = await transcripts();
      const sessions: SessionInfo[] = [];
      // read more than shown: a transcript the Claude app merely rewrote is newer on disk than in use
      for (const f of list.slice(0, SESSIONS_SCANNED)) {
        let d = described.get(f.id);
        if (!d || d.mtime !== f.mtime) {
          const [head, end] = await Promise.all([readLines(f.path, 0, Math.min(f.size, 256_000)), tail(f.path, f.size, 256_000)]).catch(() => [[], []]);
          d = { mtime: f.mtime, ...describe(head, end) };
          described.set(f.id, d);
        }
        const updated = d.last || Math.round(f.mtime);
        sessions.push({ id: f.id, project: d.project, title: d.title, app: d.app, decision: d.decision, updated, active: now - f.mtime < ACTIVE_MS && now - updated < WORKING_MS });
      }
      sessions.sort((a, b) => b.updated - a.updated).splice(SESSIONS_SHOWN);
      const paths = new Map(list.map((f) => [f.id, f.path]));
      const found = await Promise.all(sessions.map((s) => agentsOf(s.id, paths.get(s.id)!, now)));
      const agents = found
        .flat()
        .filter((a) => a.running || now - a.updated < AGENTS_MAX_AGE)
        .sort((a, b) => Number(b.running) - Number(a.running) || b.updated - a.updated)
        .slice(0, AGENTS_SHOWN);
      return { sessions, usage: await usage(list, now), agents };
    },
    /** The last part of one session's conversation, or null for an unknown id. */
    async chat(id: string): Promise<ChatLine[] | null> {
      if (!isSessionId(id)) return null;
      const f = (await transcripts()).find((t) => t.id === id);
      if (!f) return null;
      return chatFrom(await tail(f.path, f.size, 2_000_000));
    },
  };
}

async function readBytes(path: string, from: number, bytes: number): Promise<Buffer> {
  const f = await open(path, "r");
  try {
    const buf = Buffer.alloc(bytes);
    const { bytesRead } = await f.read(buf, 0, bytes, from);
    return buf.subarray(0, bytesRead);
  } finally {
    await f.close();
  }
}
