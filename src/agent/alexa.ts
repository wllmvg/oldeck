// The Alexa skill as one more phone: it sees the same state the phones get and sends the same commands
// (runCommand) and read-only queries (runQuery), over the encrypted ntfy channel in voice.ts.
import { deflateRawSync } from "node:zlib";
import type { Action } from "./layout";
import { runCommand, runQuery, type AgentOptions } from "./server";

/** "ver": the whole state; "hacer": phone commands; "pedir": one of QUERIES */
export interface AlexaAsk {
  kind: "ver" | "hacer" | "pedir";
  id: string;
  cmds?: unknown[];
  path?: string;
  params?: Record<string, string>;
}
export const QUERIES = ["/api/lol/me", "/api/lol/rival", "/api/lol/build", "/api/spotify/lyrics", "/api/spotify/list", "/api/claude/chat"];
const MAX_CMDS = 10;

/** An untrusted request from the skill, checked field by field, or null. */
export function alexaAskFrom(j: any): AlexaAsk | null {
  if (!["ver", "hacer", "pedir"].includes(j?.k) || typeof j.q !== "string" || !/^[0-9a-f]{1,32}$/.test(j.q)) return null;
  const a: AlexaAsk = { kind: j.k, id: j.q };
  if (j.k === "hacer") {
    if (!Array.isArray(j.c) || !j.c.length || j.c.length > MAX_CMDS) return null;
    a.cmds = j.c;
  }
  if (j.k === "pedir") {
    if (!QUERIES.includes(j.p)) return null;
    a.path = j.p;
    const params = j.a && typeof j.a === "object" ? Object.entries(j.a).filter(([, v]) => typeof v === "string" && v.length <= 100) : [];
    a.params = Object.fromEntries(params) as Record<string, string>;
  }
  return a;
}

/** Shorter for the skill's prompt: no pictures, no empty values, rounded numbers, the last few samples of a history. */
export function compact(v: any, depth = 0): any {
  if (typeof v === "string") return v.length > 300 ? v.slice(0, 300) + "…" : v;
  if (typeof v === "number") return Number.isInteger(v) ? v : Math.round(v * 100) / 100;
  if (Array.isArray(v)) {
    const samples = v.every((x) => typeof x === "number" || x === null);
    return (samples ? v.slice(-5) : v.slice(0, 20)).map((x) => compact(x, depth + 1));
  }
  if (v && typeof v === "object") {
    if (depth > 7) return undefined;
    const out: any = {};
    for (const [k, x] of Object.entries(v)) {
      if (k === "art" || x === null || x === undefined || x === "") continue;
      out[k] = compact(x, depth + 1);
    }
    return out;
  }
  return v;
}

function describe(a: Action): string {
  switch (a.type) {
    case "open":
      return `abre ${a.target}`;
    case "keys":
      return `teclas ${a.keys}`;
    case "text":
      return "escribe un texto";
    case "media":
      return `multimedia ${a.command}`;
    case "appvolume":
      return `volumen de ${a.app}: ${a.change}`;
    case "macro":
      return `macro: ${a.steps.map((s) => (s.type === "delay" ? "espera" : describe(s as Action))).join(", ")}`;
  }
}

/** Everything a phone sees, in one object: live state, Discord, Claude's waiting prompts, settings and the buttons. */
export function alexaState(o: AgentOptions) {
  const buttons = o.getLayout().pages.flatMap((p) =>
    p.items.filter((i) => i.action).map((i) => ({ id: i.id, pagina: p.name, nombre: i.label, hace: describe(i.action!) })),
  );
  return {
    ...compact({
      pc: o.pcName,
      estado: o.live?.state() ?? null,
      discord: o.discord?.state() ?? null,
      claudeEsperando: o.claude?.asks.list() ?? [],
      ajustesPanel: o.settings(),
    }),
    paginas: o.getLayout().pages.map((p) => p.name),
    botones: buttons, // all of them: compact would cut the list at 20
  };
}

/** Answers one request from the skill. */
export async function alexaAnswer(o: AgentOptions, a: AlexaAsk): Promise<unknown> {
  if (a.kind === "ver") return alexaState(o);
  if (a.kind === "hacer") {
    const out = [];
    for (const c of a.cmds!) out.push((await runCommand(o, c)) ?? { ok: false, error: "unknown-command" });
    return out;
  }
  const r = await runQuery(o, a.path!, new URLSearchParams(a.params));
  if (!r) return { error: "not-found" };
  return compact(await r.json().catch(() => ({ error: `status ${r.status}` })));
}

/** The reply, deflated and cut so each sealed piece stays under ntfy's 4 KB message limit (a whole state usually fits in one). */
export function replyParts(data: unknown, size = 2900): string[] {
  const z = deflateRawSync(JSON.stringify(data ?? null)).toString("base64");
  const parts: string[] = [];
  for (let i = 0; i < z.length; i += size) parts.push(z.slice(i, i + size));
  return parts.length ? parts : [""];
}
