import { basename } from "node:path";
import { toolLine, transcriptTail } from "./claude";

/** A Claude Code permission prompt or multiple-choice question waiting for a phone. */
export interface Ask {
  id: string;
  sessionId: string;
  project: string;
  tool: string;
  detail: string;
  questions?: Question[];
}
export interface Question {
  question: string;
  header: string;
  options: { label: string; description: string }[];
  multiSelect: boolean;
}
/** What the hook hands back to Claude Code; null lets Claude Code ask on the PC as usual. */
export type Decision = { behavior: "allow"; updatedInput?: Record<string, unknown> } | { behavior: "deny"; message: string } | null;

/** How long a prompt waits for a phone before Claude Code asks on the PC instead. */
export const WAIT_MS = 90_000;
const str = (v: unknown, n = 500) => (typeof v === "string" ? v.slice(0, n) : "");

/** Reads Claude Code's PermissionRequest hook input, or null when it isn't one. */
export function askFrom(hook: any, id: string): { ask: Ask; input: Record<string, unknown> } | null {
  if (typeof hook?.tool_name !== "string" || !hook.tool_input || typeof hook.tool_input !== "object") return null;
  const input = hook.tool_input as Record<string, any>;
  const ask: Ask = { id, sessionId: str(hook.session_id, 64), project: typeof hook.cwd === "string" ? basename(hook.cwd) : "", tool: str(hook.tool_name, 100), detail: toolLine(hook.tool_name, input) };
  if (hook.tool_name === "AskUserQuestion" && Array.isArray(input.questions)) {
    ask.detail = "";
    ask.questions = input.questions.slice(0, 4).map((q: any) => ({
      question: str(q?.question),
      header: str(q?.header, 40),
      options: (Array.isArray(q?.options) ? q.options : []).slice(0, 8).map((o: any) => ({ label: str(o?.label, 200), description: str(o?.description) })),
      multiSelect: !!q?.multiSelect,
    }));
  }
  return { ask, input };
}

/** Turns a phone's answer into the hook's decision; undefined when the answer doesn't fit the prompt. */
export function decide(ask: Ask, input: Record<string, unknown>, msg: any, denied: string): Decision | undefined {
  if (msg?.behavior === "pc") return null;
  if (msg?.behavior === "deny") return { behavior: "deny", message: denied };
  if (msg?.behavior !== "allow") return undefined;
  if (!ask.questions) return { behavior: "allow" };
  // a question is answered with one of its labels, or several joined by commas when it allows more than one
  const answers: Record<string, string> = {};
  for (const q of ask.questions) {
    const picked = msg.answers?.[q.question];
    if (!Array.isArray(picked) || picked.length === 0 || (!q.multiSelect && picked.length > 1)) return undefined;
    if (!picked.every((p: unknown) => q.options.some((o) => o.label === p))) return undefined;
    answers[q.question] = picked.join(", ");
  }
  return { behavior: "allow", updatedInput: { ...input, answers } };
}

const sorted = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v;
const same = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

/** The hook doesn't say which tool call it is about: in the transcript it is the newest call with the same tool and input
 * that has no result yet. Its id, and whether it has a result now (someone answered on the PC). */
export function callIn(lines: string[], tool: string, input: unknown, known: string | null): { id: string | null; answered: boolean } {
  const results = new Set<string>();
  let id = known;
  for (const line of lines) {
    let j: any;
    try {
      j = JSON.parse(line);
    } catch {
      continue; // the tail can start mid-line
    }
    const content = j?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const c of content) {
      if (!known && c?.type === "tool_use" && c.name === tool && typeof c.id === "string" && same(c.input, input)) id = c.id;
      if (c?.type === "tool_result" && typeof c.tool_use_id === "string") results.add(c.tool_use_id);
    }
  }
  if (!known && id && results.has(id)) return { id: null, answered: false }; // an older identical call, answered long ago
  return { id, answered: !!id && results.has(id) };
}

const SWEEP_MS = 2000;

/** The prompts waiting for a phone. `onChange` gets the new list whenever one arrives or is settled. A prompt answered on
 * the PC leaves too: its result shows up in the session's transcript, or the session stops. */
export function createAsks(onChange: (asks: Ask[]) => void, denied: string, waitMs = WAIT_MS, readTail: (path: string) => Promise<string[] | null> = transcriptTail) {
  type Pending = { ask: Ask; input: Record<string, unknown>; settle: (d: Decision) => void; transcript: string | null; call: string | null };
  const pending = new Map<string, Pending>();
  const list = () => [...pending.values()].map((p) => p.ask);
  let sweeper: ReturnType<typeof setInterval> | undefined;
  async function sweep() {
    for (const p of pending.values()) {
      const lines = p.transcript ? await readTail(p.transcript).catch(() => null) : null;
      if (!lines) continue;
      const c = callIn(lines, p.ask.tool, p.input, p.call);
      p.call = c.id;
      if (c.answered) p.settle(null);
    }
    if (!pending.size) sweeper = void clearInterval(sweeper);
  }
  return {
    list,
    sweep,
    /** Waits for a phone's answer; null after `waitMs`, when the hook gives up, or for input that isn't a prompt. */
    wait(hook: any, signal?: AbortSignal): Promise<Decision> {
      const id = crypto.randomUUID();
      const parsed = askFrom(hook, id);
      if (!parsed) return Promise.resolve(null);
      return new Promise<Decision>((resolve) => {
        const settle = (d: Decision) => {
          if (!pending.delete(id)) return;
          clearTimeout(timer);
          resolve(d);
          onChange(list());
        };
        const timer = setTimeout(() => settle(null), waitMs);
        signal?.addEventListener("abort", () => settle(null));
        pending.set(id, { ...parsed, settle, transcript: typeof hook?.transcript_path === "string" ? hook.transcript_path : null, call: null });
        sweeper ??= setInterval(sweep, SWEEP_MS);
        onChange(list());
      });
    },
    /** Claude stopped in that session: whatever it asked there was settled on the PC. */
    endSession(sessionId: string) {
      for (const p of pending.values()) if (p.ask.sessionId === sessionId) p.settle(null);
    },
    /** A phone's answer: false when it doesn't fit or the prompt is already settled. */
    answer(id: unknown, msg: unknown): boolean {
      const p = typeof id === "string" ? pending.get(id) : undefined;
      const d = p && decide(p.ask, p.input, msg, denied);
      if (!p || d === undefined) return false;
      p.settle(d);
      return true;
    },
  };
}
export type Asks = ReturnType<typeof createAsks>;
