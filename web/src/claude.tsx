import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ClaudeDone, PressResult } from "./agent";
import type { Strings } from "./i18n";
import type { AgentInfo } from "../../src/agent/claude";
import { ago } from "./monitor";
import type { Ask, ChatLine, Item, SessionInfo, Usage } from "./types";
import type { Ctx } from "./widgets";

const CHAT_EVERY_MS = 2000;
const HOUR = 3_600_000;
// the questions this phone closed (by their tool call id)
const DISMISSED_KEY = "oldeck.dismissedDecisions";
const readDismissed = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};
const time = (locale: string, ms: number) => new Date(ms).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });

/** Claude's own mark: twelve rays around the centre. */
export const ClaudeMark = ({ className, label }: { className: string; label?: string }) => (
  <svg className={className} viewBox="0 0 24 24" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {Array.from({ length: 12 }, (_, i) => (
      <rect key={i} x="11" y="1.5" width="2" height="9.5" rx="1" transform={`rotate(${i * 30} 12 12)`} />
    ))}
  </svg>
);

/** The app the session runs in, by its own icon. */
function AppIcon({ app }: { app: string }) {
  if (app === "claude-desktop") return <ClaudeMark className="cl-app claude" label="Claude" />;
  const vscode = app.includes("vscode");
  return <i className={`cl-app ti ti-${vscode ? "brand-vscode" : "terminal-2"}`} role="img" aria-label={vscode ? "VS Code" : "Terminal"} />;
}

function Count({ label, value }: { label: string; value: string }) {
  return (
    <div className="cl-limit">
      <span>
        {label}
        <b>{value}</b>
      </span>
    </div>
  );
}

/** What oldeck counts itself in the current 5-hour window, from the transcripts on this PC. */
function Window({ usage, ctx }: { usage: Usage; ctx: Ctx }) {
  const { t, locale } = ctx;
  const b = usage.block;
  return (
    <div className="cl-limits">
      {b ? (
        <>
          <Count label={t.windowMessages} value={b.messages.toLocaleString(locale)} />
          <Count label={t.windowTokens} value={new Intl.NumberFormat(locale, { notation: "compact" }).format(b.tokens)} />
          <small className="cl-read">
            {t.resetsAt} {time(locale, b.resetAt)}
          </small>
        </>
      ) : (
        <small className="cl-read">{t.noWindow}</small>
      )}
    </div>
  );
}

export function ClaudeGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const c = ctx.live?.claude;
  const asks = ctx.asks;
  const { t, locale } = ctx;
  const now = Date.now();
  const askOf = (id: string) => asks.find((a) => a.sessionId === id);
  // a question left more than an hour ago, or one you closed here, is not waiting on anyone any more
  const [dismissed, setDismissed] = useState(readDismissed);
  const dismiss = (id: string) => {
    const next = [...dismissed, id].slice(-50);
    setDismissed(next);
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
  };
  const decisionOf = (s: SessionInfo) => (s.decision && now - s.decision.at < HOUR && !dismissed.includes(s.decision.id) ? s.decision : null);
  const rank = (s: SessionInfo) => (askOf(s.id) ? 3 : decisionOf(s) ? 2 : s.active ? 1 : 0);
  const sessions = [...(c?.sessions ?? [])].sort((x, y) => rank(y) - rank(x));
  const waiting = sessions.filter((s) => rank(s) >= 2).length;
  const answer = (id: string, behavior: "allow" | "deny") => ctx.send({ type: "claude.answer", id, behavior });
  return (
    <>
      <span className="w-title w-cap">
        <span>
          <ClaudeMark className="cl-mark" />
          {item.label}
        </span>
        {waiting > 0 && <span className="w-live">● {t.waiting}</span>}
      </span>
      {!c ? (
        <span className="w-sub">{t.loading}</span>
      ) : (
        <div className="cl-glance">
          <Window usage={c.usage} ctx={ctx} />
          {sessions.length === 0 ? (
            <p className="w-sub">{t.noSessions}</p>
          ) : (
            <ul className="cl-rows">
              {sessions.map((s) => {
                const ask = askOf(s.id);
                const decision = ask ? null : decisionOf(s);
                const state = ask || decision ? "wait" : s.active ? "work" : "idle";
                return (
                  <li key={s.id} className={`cl-row ${state}`}>
                    <AppIcon app={s.app} />
                    <span className="cl-row-text">
                      <b>{s.title || s.project}</b>
                      <small>
                        {s.project} · {new Date(s.updated).toLocaleString(locale, { weekday: "short", hour: "numeric", minute: "2-digit" })}
                      </small>
                    </span>
                    {state !== "idle" && (
                      <span className={`cl-pill ${state}`}>
                        <i className={`ti ti-${state === "wait" ? "hand-stop" : "loader-2"}`} aria-hidden="true" />
                        {ask ? t.waiting : decision ? t.decision : t.working}
                      </span>
                    )}
                    {ask && (
                      <div className="cl-more">
                        <code>{ask.questions?.[0]?.question ?? ask.detail}</code>
                        {!ask.questions && (
                          <div className="cl-acts">
                            <button className="btn primary" onClick={() => answer(ask.id, "allow")}>
                              <i className="ti ti-check" aria-hidden="true" />
                              {t.allow}
                            </button>
                            <button className="btn" onClick={() => answer(ask.id, "deny")}>
                              <i className="ti ti-x" aria-hidden="true" />
                              {t.deny}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {decision && (
                      <div className="cl-more">
                        <p>{decision.ask}</p>
                        <div className="cl-opts">
                          {decision.options.map((o) => (
                            <span key={o}>{o}</span>
                          ))}
                          <small>
                            <i className="ti ti-device-desktop" aria-hidden="true" />
                            {t.decisionOnPc}
                          </small>
                          <button className="cl-dismiss" aria-label={t.decisionDismiss} title={t.decisionDismiss} onClick={() => dismiss(decision.id)}>
                            <i className="ti ti-x" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}
                    {s.active && !ask && !decision && <span className="cl-shimmer" aria-hidden="true" />}
                  </li>
                );
              })}
            </ul>
          )}
          <Agents agents={c.agents ?? []} sessions={sessions} ctx={ctx} />
        </div>
      )}
    </>
  );
}

/** The subagents the sessions started: what each one is doing, and whether it is still at it. */
function Agents({ agents, sessions, ctx }: { agents: AgentInfo[]; sessions: SessionInfo[]; ctx: Ctx }) {
  const { t, locale } = ctx;
  const running = agents.filter((a) => a.running).length;
  const sessionName = (id: string) => {
    const s = sessions.find((x) => x.id === id);
    return s ? s.title || s.project : "";
  };
  return (
    <div className="cl-agents">
      <span className="cl-agents-h">
        {t.subagents}
        {running > 0 && <em>{running}</em>}
      </span>
      {agents.length === 0 ? (
        <p className="w-sub">{t.noSubagents}</p>
      ) : (
        <ul>
          {agents.map((a) => (
            <li key={a.id} className={a.running ? "run" : ""}>
              <i className={`ti ti-${a.running ? "loader-2" : "check"}`} aria-hidden="true" />
              <span>
                <b>{a.description || a.type}</b>
                <small>{[a.running ? t.working : ago(locale, a.updated), a.type, sessionName(a.session)].filter(Boolean).join(" · ")}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ClaudeFull({ ctx }: { ctx: Ctx }) {
  const c = ctx.live?.claude;
  const asks = ctx.asks;
  const { t, locale } = ctx;
  const [picked, setPicked] = useState<string | null>(null);
  const id = picked ?? c?.sessions[0]?.id ?? null;
  if (!c) return <p className="center">{t.loading}</p>;
  return (
    <div className="cl-full">
      <section className="cl-usage" aria-label={t.claudeWindow}>
        <h2>{t.claudeWindow}</h2>
        <Window usage={c.usage} ctx={ctx} />
      </section>
      <nav className="cl-sessions" aria-label={t.sessionsTitle}>
        {c.sessions.length === 0 && <p className="w-sub">{t.noSessions}</p>}
        {c.sessions.map((s) => (
          <button key={s.id} className={s.id === id ? "on" : ""} aria-current={s.id === id ? "true" : undefined} onClick={() => setPicked(s.id)}>
            <AppIcon app={s.app} />
            <span className={`cl-dot ${asks.some((a) => a.sessionId === s.id) ? "ask" : s.active ? "on" : ""}`} aria-hidden="true" />
            <span>
              <b>{s.title || s.project}</b>
              <small>
                {s.project} · {new Date(s.updated).toLocaleString(locale, { weekday: "short", hour: "numeric", minute: "2-digit" })}
              </small>
            </span>
          </button>
        ))}
      </nav>
      {id ? <Chat key={id} id={id} t={t} /> : <p className="center w-sub">{t.pickSession}</p>}
    </div>
  );
}

/** The chosen session, read again every 2 s while it is on screen. */
function Chat({ id, t }: { id: string; t: Strings }) {
  const [lines, setLines] = useState<ChatLine[] | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      const r = await fetch(`/api/claude/chat?id=${encodeURIComponent(id)}`).catch(() => null);
      if (!stop && r?.ok) setLines((await r.json()).lines);
    };
    load();
    const timer = setInterval(load, CHAT_EVERY_MS);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [id]);
  // follows new lines, unless the user scrolled up to read
  useLayoutEffect(() => {
    if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines]);
  return (
    <div
      className="cl-chat"
      ref={box}
      aria-live="polite"
      onScroll={(e) => {
        const el = e.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      }}
    >
      {!lines ? (
        <p className="w-sub">{t.loading}</p>
      ) : (
        lines.map((l) => (
          <p key={l.id} className={`cl-line ${l.role}`}>
            {l.role === "tool" && <i className="ti ti-tool" aria-hidden="true" />}
            {l.text}
          </p>
        ))
      )}
    </div>
  );
}

/** "Claude terminó" over whatever page is open, like LoL's alerts: 7 s, a buzz, a tap closes it. */
export function ClaudeDonePopup({ done, ctx }: { done: ClaudeDone | null; ctx: Ctx }) {
  const [shown, setShown] = useState<ClaudeDone | null>(null);
  useEffect(() => {
    if (!done) return;
    setShown(done);
    navigator.vibrate?.(150);
    const timer = setTimeout(() => setShown(null), 7000);
    return () => clearTimeout(timer);
  }, [done?.id]);
  if (!shown) return null;
  const s = ctx.live?.claude?.sessions.find((x) => x.id === shown.sessionId);
  const title = ctx.t.claudeDone;
  return (
    // the LoL alert's look, in its calm green
    <button className="lol-popup ok" role="status" aria-label={`${title}. ${ctx.t.lolPopupClose}`} onClick={() => setShown(null)}>
      <i className="ti ti-circle-check" aria-hidden="true" />
      <span>
        <b>{title}</b>
        <small>{[s?.title, shown.project || s?.project].filter(Boolean).join(" · ")}</small>
      </span>
    </button>
  );
}

/** A Claude Code prompt: Allow / Deny, or the options of its questions. */
export function AskView({ ask, t, send }: { ask: Ask; t: Strings; send: (msg: object) => Promise<PressResult> }) {
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const answer = (behavior: "allow" | "deny" | "pc", extra = {}) => send({ type: "claude.answer", id: ask.id, behavior, ...extra });
  const complete = ask.questions?.every((q) => answers[q.question]?.length);
  const toggle = (q: string, label: string, multi: boolean) =>
    setAnswers((a) => {
      const now = a[q] ?? [];
      return { ...a, [q]: multi ? (now.includes(label) ? now.filter((l) => l !== label) : [...now, label]) : [label] };
    });
  return (
    <div className="cl-ask">
      <p className="w-sub">
        {ask.project} · {ask.tool}
      </p>
      {ask.questions ? (
        ask.questions.map((q) => (
          <fieldset key={q.question} className="cl-question">
            <legend>
              {q.header && <small>{q.header}</small>}
              {q.question}
            </legend>
            {q.options.map((o) => {
              const on = answers[q.question]?.includes(o.label) ?? false;
              return (
                <label key={o.label} className={on ? "on" : ""}>
                  <input type={q.multiSelect ? "checkbox" : "radio"} name={q.question} checked={on} onChange={() => toggle(q.question, o.label, q.multiSelect)} />
                  <b>{o.label}</b>
                  {o.description && <small>{o.description}</small>}
                </label>
              );
            })}
          </fieldset>
        ))
      ) : (
        <pre className="cl-detail">{ask.detail}</pre>
      )}
      <div className="cl-actions">
        {ask.questions ? (
          <button className="btn primary big" disabled={!complete} onClick={() => answer("allow", { answers })}>
            <i className="ti ti-send" aria-hidden="true" />
            {t.sendAnswer}
          </button>
        ) : (
          <>
            <button className="btn primary big" onClick={() => answer("allow")}>
              <i className="ti ti-check" aria-hidden="true" />
              {t.allow}
            </button>
            <button className="btn big danger" onClick={() => answer("deny")}>
              <i className="ti ti-x" aria-hidden="true" />
              {t.deny}
            </button>
          </>
        )}
        <button className="btn big ghost" onClick={() => answer("pc")}>
          <i className="ti ti-device-desktop" aria-hidden="true" />
          {t.answerOnPc}
        </button>
      </div>
    </div>
  );
}
