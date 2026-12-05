import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ClaudeDone, PressResult } from "./agent";
import type { Strings } from "./i18n";
import type { Ask, ChatLine, Item, Usage } from "./types";
import type { Ctx } from "./widgets";

const CHAT_EVERY_MS = 2000;
const compact = (locale: string, n: number) => n.toLocaleString(locale, { notation: "compact", maximumFractionDigits: 1 });
const time = (locale: string, ms: number) => new Date(ms).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
function inTime(ms: number) {
  const m = Math.max(0, Math.round(ms / 60_000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}

function Window({ usage, ctx, now }: { usage: Usage; ctx: Ctx; now: number }) {
  const { t, locale } = ctx;
  const b = usage.block;
  if (!b) return <p className="w-sub">{t.noWindow}</p>;
  const left = (b.resetAt - now) / (b.resetAt - b.start);
  return (
    <div className="cl-window">
      <span className="w-value">{compact(locale, b.tokens)}</span>
      <small className="w-sub">
        {t.tokens} · {b.messages} {t.messages}
      </small>
      <span className="meter-bar" role="meter" aria-label={t.claudeWindow} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((1 - left) * 100)}>
        <span style={{ width: `${Math.round((1 - left) * 100)}%` }} />
      </span>
      <small className="w-sub">
        {t.resetsAt} {time(locale, b.resetAt)} · {t.resetsIn} {inTime(b.resetAt - now)}
      </small>
    </div>
  );
}

export function ClaudeGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const c = ctx.live?.claude;
  const asks = ctx.asks;
  const { t, locale } = ctx;
  const b = c?.usage.block;
  // one card per session, the ones waiting on you first; a narrow widget fits fewer
  const fit = Math.min(3, Math.max(1, Math.floor((item.w ?? 1) / 2)));
  const askOf = (id: string) => asks.find((a) => a.sessionId === id);
  const sessions = [...(c?.sessions ?? [])].sort((x, y) => Number(!!askOf(y.id)) - Number(!!askOf(x.id))).slice(0, fit);
  const answer = (id: string, behavior: "allow" | "deny") => ctx.send({ type: "claude.answer", id, behavior });
  return (
    <>
      <span className="w-title w-cap">
        <span>
          <i className={`ti ti-${item.icon}`} aria-hidden="true" />
          {item.label}
          {c && ` · ${c.sessions.length} ${t.sessionsTitle.toLowerCase()}`}
        </span>
        {asks.length > 0 ? (
          <span className="w-live">● {t.waiting}</span>
        ) : (
          b && (
            <span>
              {compact(locale, b.tokens)} {t.tokens} · {t.resetsAt.toLowerCase()} {time(locale, b.resetAt)}
            </span>
          )
        )}
      </span>
      {!c ? (
        <span className="w-sub">{t.loading}</span>
      ) : sessions.length === 0 ? (
        <span className="w-sub">{t.noSessions}</span>
      ) : (
        <div className="cl-cards" style={{ gridTemplateColumns: `repeat(${fit}, 1fr)` }}>
          {sessions.map((s) => {
            const ask = askOf(s.id);
            return (
              <div key={s.id} className="cl-card">
                <h4>
                  <i className="ti ti-folder" aria-hidden="true" />
                  {s.project}
                </h4>
                <span className={`cl-pill ${ask ? "wait" : s.active ? "work" : "idle"}`}>
                  <i className={`ti ti-${ask ? "hand-stop" : s.active ? "loader-2" : "player-pause"}`} aria-hidden="true" />
                  {ask ? t.waiting : s.active ? t.working : t.idle}
                </span>
                <p>{s.title}</p>
                {ask && <code>{ask.questions?.[0]?.question ?? ask.detail}</code>}
                {s.active && !ask && <span className="cl-shimmer" aria-hidden="true" />}
                {ask && !ask.questions && (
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
            );
          })}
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
        <Window usage={c.usage} ctx={ctx} now={Date.now()} />
        <p className="w-sub">
          {t.week}: {compact(locale, c.usage.week.tokens)} {t.tokens} · {c.usage.week.messages} {t.messages}
        </p>
        <p className="w-sub hint">{t.estimateNote}</p>
      </section>
      <nav className="cl-sessions" aria-label={t.sessionsTitle}>
        {c.sessions.length === 0 && <p className="w-sub">{t.noSessions}</p>}
        {c.sessions.map((s) => (
          <button key={s.id} className={s.id === id ? "on" : ""} aria-current={s.id === id ? "true" : undefined} onClick={() => setPicked(s.id)}>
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
