import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ClaudeDone, PressResult } from "./agent";
import type { Strings } from "./i18n";
import type { Ask, ChatLine, Item, SessionInfo, Usage } from "./types";
import type { Ctx } from "./widgets";

const CHAT_EVERY_MS = 2000;
const DAY = 86_400_000;
const time = (locale: string, ms: number) => new Date(ms).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
function ago(ms: number) {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m >= 60 ? `${Math.round(m / 60)} h` : `${m} min`;
}

/** The app the session runs in, by its own icon. */
function AppIcon({ app }: { app: string }) {
  if (app === "claude-desktop")
    return (
      <svg className="cl-app claude" viewBox="0 0 24 24" role="img" aria-label="Claude">
        {Array.from({ length: 12 }, (_, i) => (
          <rect key={i} x="11" y="1.5" width="2" height="9.5" rx="1" transform={`rotate(${i * 30} 12 12)`} />
        ))}
      </svg>
    );
  const vscode = app.includes("vscode");
  return <i className={`cl-app ti ti-${vscode ? "brand-vscode" : "terminal-2"}`} role="img" aria-label={vscode ? "VS Code" : "Terminal"} />;
}

function Limit({ label, pct, sub }: { label: string; pct: number | null; sub?: string }) {
  return (
    <div className="cl-limit">
      <span>
        {label}
        <b>{pct === null ? "—" : `${Math.round(pct)}%`}</b>
      </span>
      <span className="meter-bar" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}>
        <span style={{ width: `${pct ?? 0}%` }} data-hot={pct !== null && pct >= 90 ? "" : undefined} />
      </span>
      {sub && <small>{sub}</small>}
    </div>
  );
}

/** The plan's two limits, as the Claude app last read them. */
function Limits({ usage, ctx, now }: { usage: Usage; ctx: Ctx; now: number }) {
  const { t, locale } = ctx;
  const l = usage.limits;
  const b = usage.block;
  return (
    <div className="cl-limits">
      <Limit label={t.limit5h} pct={l?.fiveHour ?? null} sub={b ? `${t.resetsAt} ${time(locale, b.resetAt)}` : undefined} />
      <Limit label={t.limitWeek} pct={l?.week ?? null} />
      <small className="cl-read">{l ? t.readAgo(ago(now - l.at)) : t.noReading}</small>
    </div>
  );
}

export function ClaudeGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const c = ctx.live?.claude;
  const asks = ctx.asks;
  const { t, locale } = ctx;
  const now = Date.now();
  const askOf = (id: string) => asks.find((a) => a.sessionId === id);
  // a question left more than a day ago is not waiting on anyone any more
  const decisionOf = (s: SessionInfo) => (s.decision && now - s.updated < DAY ? s.decision : null);
  const rank = (s: SessionInfo) => (askOf(s.id) ? 3 : decisionOf(s) ? 2 : s.active ? 1 : 0);
  const sessions = [...(c?.sessions ?? [])].sort((x, y) => rank(y) - rank(x));
  const waiting = sessions.filter((s) => rank(s) >= 2).length;
  const answer = (id: string, behavior: "allow" | "deny") => ctx.send({ type: "claude.answer", id, behavior });
  return (
    <>
      <span className="w-title w-cap">
        <span>
          <i className={`ti ti-${item.icon}`} aria-hidden="true" />
          {item.label}
        </span>
        {waiting > 0 && <span className="w-live">● {t.waiting}</span>}
      </span>
      {!c ? (
        <span className="w-sub">{t.loading}</span>
      ) : (
        <div className="cl-glance">
          <Limits usage={c.usage} ctx={ctx} now={now} />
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
                        </div>
                      </div>
                    )}
                    {s.active && !ask && !decision && <span className="cl-shimmer" aria-hidden="true" />}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </>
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
        <Limits usage={c.usage} ctx={ctx} now={Date.now()} />
        <p className="w-sub hint">{t.limitsNote}</p>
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
