import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { useAgent, type PressResult } from "./agent";
import type { Strings } from "./i18n";
import { EditGrid } from "./edit/EditGrid";
import { Inspector } from "./edit/Inspector";
import { useEditor } from "./edit/useEditor";
import { Sheet, type SheetContent } from "./PluginView";
import { LolPopup } from "./lol";
import { VoicePopup } from "./voice";
import { fullscreenOnTouch, RotateGate } from "./Orientation";
import { keepAwake } from "./awake";
import { Settings } from "./Settings";
import { AskView, ClaudeDonePopup } from "./claude";
import { ShutdownPopup } from "./shutdown";
import { catOf, Tile } from "./Tile";
import { Full, type Ctx } from "./widgets";
import type { Item, Layout } from "./types";

const PIN_KEY = "oldeck.pinned";
const SNAP = "transform 260ms cubic-bezier(.22,1,.36,1)";

export function Deck({ t, locale, pcName, onUnpaired }: { t: Strings; locale: string; pcName: string; onUnpaired: () => void }) {
  const [layout, setLayout] = useState<Layout | null>(null);
  const [page, setPage] = useState(0);
  const [plugin, setPlugin] = useState<Item | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  // a pinned page stays put when the PC changes app; kept per phone
  const [pinned, setPinned] = useState(() => localStorage.getItem(PIN_KEY) === "1");
  const [toast, setToast] = useState({ msg: "", ok: false });
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef({ x: 0, y: 0, dx: 0, t: 0, active: false, moved: false, axis: "" as "" | "x" | "y" });
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const loadLayout = useCallback(async () => {
    const r = await fetch("/api/layout").catch(() => null);
    if (r?.status === 401) return onUnpaired();
    if (r?.ok) setLayout(await r.json());
  }, [onUnpaired]);
  useEffect(() => {
    loadLayout();
  }, [loadLayout]);
  const { online, live, settings, asks, discord, sounds, send, voice, goto, done, stale, shutdownAt } = useAgent(loadLayout, onUnpaired);

  const say = (msg: string, ok = false) => {
    setToast({ msg, ok });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast({ msg: "", ok: false }), 4000);
  };
  const ed = useEditor(t, say);
  const shownLayout = ed.draft ?? layout; // while editing, the phone shows the draft
  // the PC was updated: load the new panel, but not while an edit is unsaved
  useEffect(() => {
    if (stale && !ed.draft) location.reload();
  }, [stale, ed.draft]);

  const count = shownLayout?.pages.length ?? 1;
  const show = (i: number, animate = true) => {
    const next = Math.max(0, Math.min(count - 1, i));
    if (track.current) {
      track.current.style.transition = animate && !matchMedia("(prefers-reduced-motion: reduce)").matches ? SNAP : "none";
      track.current.style.transform = `translateX(${-next * 100}%)`;
    }
    setPage(next);
  };
  // the app in front on the PC brings up its page, once per switch, so the user can still swipe away
  const front = live?.foreground?.toLowerCase();
  const follow = () => {
    const i = front ? (shownLayout?.pages.findIndex((p) => p.apps?.includes(front)) ?? -1) : -1;
    if (i >= 0 && i !== page) show(i);
  };
  useEffect(() => {
    if (!settings?.followApp || pinned || ed.draft || plugin || showSettings) return;
    follow();
  }, [front]);
  const togglePin = () => {
    const next = !pinned;
    setPinned(next);
    localStorage.setItem(PIN_KEY, next ? "1" : "0");
    // unpinned: back to the page of whatever is in front on the PC now
    if (!next && settings?.followApp) follow();
  };
  // "Alexa, en el oldeck abre la página de Spotify y fíjala"
  useEffect(() => {
    if (!goto || ed.draft) return;
    if (goto.page) {
      const i = shownLayout?.pages.findIndex((p) => p.id === goto.page) ?? -1;
      if (i < 0) return;
      setPlugin(null);
      setShowSettings(false);
      show(i);
    }
    if (goto.pin !== undefined) {
      setPinned(goto.pin);
      localStorage.setItem(PIN_KEY, goto.pin ? "1" : "0");
      // "desfíjala" with no page: back to following the PC, like the pin button
      if (!goto.page && !goto.pin && settings?.followApp) follow();
    }
  }, [goto?.id]);
  // a layout edit can remove the page being shown
  useEffect(() => {
    if (page > count - 1) show(count - 1, false);
  }, [count]);

  const request = async (msg: object, what: string): Promise<PressResult> => {
    const r = await send(msg);
    if (!r.ok) {
      const known: Record<string, string> = { "no-action": t.noAction, timeout: t.timeout, offline: t.offline, "no-call": t.noCall, gone: t.answered, "no-discord": t.dcClosed, "no-sound": t.sbGone };
      say(known[r.error ?? ""] ?? `${t.failed}: ${what}. ${r.error ?? ""}`);
    }
    return r;
  };
  const onPress = (item: Item) => request({ type: "press", itemId: item.id }, item.label);
  const ctx: Ctx = { t, locale, live, asks, discord, sounds, send: (msg) => request(msg, t.control) };

  const down = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, dx: 0, t: performance.now(), active: true, moved: false, axis: "" };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d.active || !track.current) return;
    d.dx = e.clientX - d.x;
    // the first clear direction decides: up/down belongs to whatever scrolls inside the page
    if (!d.axis) {
      const dy = e.clientY - d.y;
      if (Math.max(Math.abs(d.dx), Math.abs(dy)) < 8) return;
      d.axis = Math.abs(d.dx) > Math.abs(dy) ? "x" : "y";
      if (d.axis === "y") return void (d.active = false);
      track.current.style.transition = "none";
    }
    if (Math.abs(d.dx) > 10) d.moved = true;
    const atEdge = (page === 0 && d.dx > 0) || (page === count - 1 && d.dx < 0);
    track.current.style.transform = `translateX(calc(${-page * 100}% + ${atEdge ? d.dx / 3 : d.dx}px))`;
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d.active) return;
    d.active = false;
    if (d.axis !== "x") return;
    const width = e.currentTarget.offsetWidth;
    const flick = Math.abs(d.dx) > 30 && Math.abs(d.dx) / (performance.now() - d.t) > 0.5;
    show(d.dx < -width * 0.25 || (flick && d.dx < 0) ? page + 1 : d.dx > width * 0.25 || (flick && d.dx > 0) ? page - 1 : page);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPlugin(null);
        setShowSettings(false);
        ed.select(null);
      }
      else if (!plugin && e.key === "ArrowRight") show(page + 1);
      else if (!plugin && e.key === "ArrowLeft") show(page - 1);
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  const save = async () => {
    const saved = ed.draft;
    if (await ed.save()) {
      setLayout(saved);
      ed.end();
    }
  };
  // a Claude Code prompt comes first: Claude is waiting on it
  const ask = asks[0];
  const sheet: SheetContent | null = ask
    ? { title: ask.questions ? t.askQuestion : t.askTitle, icon: "claude", body: <AskView key={ask.id} ask={ask} t={t} send={ctx.send} /> }
    : plugin
    ? { title: plugin.label, icon: plugin.widget === "claude" ? "claude" : plugin.icon, cat: catOf(plugin), body: <Full item={plugin} ctx={ctx} /> }
    : ed.item
      ? {
          title: `${t.editItem}: ${ed.item.label}`,
          icon: "pencil",
          body: (
            <Inspector
              item={ed.item}
              t={t}
              onChange={(patch) => ed.update(ed.item!.id, patch)}
              onResize={(w, h) => ed.place(ed.item!.id, { col: ed.item!.col, row: ed.item!.row, w, h })}
              onDelete={() => ed.remove(ed.item!.id)}
            />
          ),
        }
      : showSettings
        ? { title: t.settings, icon: "settings", body: <Settings t={t} settings={settings} send={ctx.send} /> }
        : null;

  if (!layout || !shownLayout) return <p className="center">{t.loading}</p>;
  return (
    <div
      className="deck"
      onPointerDown={(e) => {
        fullscreenOnTouch(e);
        keepAwake(); // the screen stays on while the panel is open
      }}
    >
      <RotateGate t={t} />
      <header className="status">
        <span className={`conn ${online ? "on" : ""}`} aria-hidden="true" />
        <b>{pcName}</b>
        {!online && <span className="offline">{t.offline}</span>}
        <span className="pname">{shownLayout.pages[page]?.name}</span>
        {ed.draft ? (
          <>
            <button className="sbtn" onClick={() => (!ed.dirty || confirm(t.discardAsk)) && ed.end()}>
              {t.cancel}
            </button>
            <button className="sbtn primary" onClick={save}>
              <i className="ti ti-check" aria-hidden="true" />
              {t.save}
            </button>
          </>
        ) : (
          <>
            <button className="sbtn" onClick={() => ed.begin(layout)}>
              <i className="ti ti-pencil" aria-hidden="true" />
              {t.edit}
            </button>
            <button className="sbtn" aria-label={t.settings} onClick={() => setShowSettings(true)}>
              <i className="ti ti-settings" aria-hidden="true" />
            </button>
          </>
        )}
      </header>
      <div
        className="viewport"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          // the browser took the gesture (a scroll): settle back on this page
          if (drag.current.active && drag.current.axis === "x") show(page);
          drag.current.active = false;
        }}
        onPointerLeave={up}
        onClickCapture={(e) => {
          // the end of a swipe is not a tap on the key under the finger
          if (drag.current.moved) {
            e.stopPropagation();
            drag.current.moved = false;
          }
        }}
      >
        <div className="track" ref={track}>
          {shownLayout.pages.map((p, i) => (
            <section
              key={p.id}
              className={`page ${i === page ? "on" : ""}`}
              aria-label={p.name}
              inert={i !== page}
              style={{ gridTemplateColumns: `repeat(${shownLayout.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${shownLayout.rows}, minmax(0, 1fr))` }}
            >
              {ed.draft ? (
                <EditGrid layout={ed.draft} page={i} selected={ed.selected} t={t} onSelect={ed.select} onPlace={ed.place} onAdd={(c, r) => ed.add(i, c, r)} />
              ) : (
                p.items.map((item) => <Tile key={item.id} item={item} ctx={ctx} onPress={onPress} onOpen={setPlugin} full={item.w === shownLayout.cols && item.h === shownLayout.rows} />)
              )}
            </section>
          ))}
        </div>
      </div>
      <nav className="nav">
        <div className="nav-left">
          <button
            className="home"
            onClick={() => {
              setPlugin(null);
              ed.select(null);
              show(0);
            }}
          >
            <i className="ti ti-home" aria-hidden="true" />
            {t.home}
          </button>
          {settings?.followApp && (
            <button className={`pin ${pinned ? "on" : ""}`} aria-pressed={pinned} aria-label={pinned ? t.unpinPage : t.pinPage} title={pinned ? t.unpinPage : t.pinPage} onClick={togglePin}>
              <i className={`ti ti-${pinned ? "pinned" : "pin"}`} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="dots" aria-label={t.pages}>
          {shownLayout.pages.map((p, i) => (
            <button key={p.id} className={i === page ? "on" : ""} aria-label={`${t.goTo} ${p.name}`} aria-current={i === page ? "page" : undefined} onClick={() => show(i)}>
              <span />
            </button>
          ))}
        </div>
        <p className={`toast ${toast.ok ? "ok" : ""}`} role="status" aria-live="polite">
          {toast.msg}
        </p>
      </nav>
      <LolPopup ctx={ctx} />
      <VoicePopup voice={voice} t={t} />
      <ClaudeDonePopup done={done} ctx={ctx} />
      <ShutdownPopup at={shutdownAt} t={t} send={send} />
      <Sheet
        content={sheet}
        back={t.back}
        onClose={() => {
          if (ask) return void ctx.send({ type: "claude.answer", id: ask.id, behavior: "pc" });
          setPlugin(null);
          setShowSettings(false);
          ed.select(null);
        }}
      />
    </div>
  );
}
