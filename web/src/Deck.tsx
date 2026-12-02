import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { useAgent, type PressResult } from "./agent";
import type { Strings } from "./i18n";
import { PluginView } from "./PluginView";
import { Tile } from "./Tile";
import type { Ctx } from "./widgets";
import type { Item, Layout } from "./types";

const SNAP = "transform 260ms cubic-bezier(.22,1,.36,1)";

export function Deck({ t, locale, pcName, onUnpaired }: { t: Strings; locale: string; pcName: string; onUnpaired: () => void }) {
  const [layout, setLayout] = useState<Layout | null>(null);
  const [page, setPage] = useState(0);
  const [plugin, setPlugin] = useState<Item | null>(null);
  const [toast, setToast] = useState("");
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef({ x: 0, dx: 0, t: 0, active: false, moved: false });
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const loadLayout = useCallback(async () => {
    const r = await fetch("/api/layout").catch(() => null);
    if (r?.status === 401) return onUnpaired();
    if (r?.ok) setLayout(await r.json());
  }, [onUnpaired]);
  useEffect(() => {
    loadLayout();
  }, [loadLayout]);
  const { online, live, send } = useAgent(loadLayout, onUnpaired);

  const count = layout?.pages.length ?? 1;
  const show = (i: number, animate = true) => {
    const next = Math.max(0, Math.min(count - 1, i));
    if (track.current) {
      track.current.style.transition = animate && !matchMedia("(prefers-reduced-motion: reduce)").matches ? SNAP : "none";
      track.current.style.transform = `translateX(${-next * 100}%)`;
    }
    setPage(next);
  };
  // a layout edit can remove the page being shown
  useEffect(() => {
    if (page > count - 1) show(count - 1, false);
  }, [count]);

  const say = (msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 4000);
  };
  const request = async (msg: object, what: string): Promise<PressResult> => {
    const r = await send(msg);
    if (!r.ok) {
      const known: Record<string, string> = { "no-action": t.noAction, timeout: t.timeout, offline: t.offline };
      say(known[r.error ?? ""] ?? `${t.failed}: ${what}. ${r.error ?? ""}`);
    }
    return r;
  };
  const onPress = (item: Item) => request({ type: "press", itemId: item.id }, item.label);
  const ctx: Ctx = { t, locale, live, send: (msg) => request(msg, t.control) };

  const down = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag.current = { x: e.clientX, dx: 0, t: performance.now(), active: true, moved: false };
    if (track.current) track.current.style.transition = "none";
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d.active || !track.current) return;
    d.dx = e.clientX - d.x;
    if (Math.abs(d.dx) > 10) d.moved = true;
    const atEdge = (page === 0 && d.dx > 0) || (page === count - 1 && d.dx < 0);
    track.current.style.transform = `translateX(calc(${-page * 100}% + ${atEdge ? d.dx / 3 : d.dx}px))`;
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d.active) return;
    d.active = false;
    const width = e.currentTarget.offsetWidth;
    const flick = Math.abs(d.dx) > 30 && Math.abs(d.dx) / (performance.now() - d.t) > 0.5;
    show(d.dx < -width * 0.25 || (flick && d.dx < 0) ? page + 1 : d.dx > width * 0.25 || (flick && d.dx > 0) ? page - 1 : page);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPlugin(null);
      else if (!plugin && e.key === "ArrowRight") show(page + 1);
      else if (!plugin && e.key === "ArrowLeft") show(page - 1);
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  if (!layout) return <p className="center">{t.loading}</p>;
  return (
    <div className="deck">
      <header className="status">
        <span className={`conn ${online ? "on" : ""}`} aria-hidden="true" />
        <b>{pcName}</b>
        {!online && <span className="offline">{t.offline}</span>}
        <span className="pname">{layout.pages[page]?.name}</span>
      </header>
      <p className="rotate">{t.rotate}</p>
      <div
        className="viewport"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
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
          {layout.pages.map((p, i) => (
            <section
              key={p.id}
              className="page"
              aria-label={p.name}
              inert={i !== page}
              style={{ gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))` }}
            >
              {p.items.map((item) => (
                <Tile key={item.id} item={item} ctx={ctx} onPress={onPress} onOpen={setPlugin} />
              ))}
            </section>
          ))}
        </div>
      </div>
      <nav className="nav">
        <button
          className="home"
          onClick={() => {
            setPlugin(null);
            show(0);
          }}
        >
          <i className="ti ti-home" aria-hidden="true" />
          {t.home}
        </button>
        <div className="dots" aria-label={t.pages}>
          {layout.pages.map((p, i) => (
            <button key={p.id} className={i === page ? "on" : ""} aria-label={`${t.goTo} ${p.name}`} aria-current={i === page ? "page" : undefined} onClick={() => show(i)}>
              <span />
            </button>
          ))}
        </div>
        <p className="toast" role="status" aria-live="polite">
          {toast}
        </p>
      </nav>
      <PluginView item={plugin} ctx={ctx} onClose={() => setPlugin(null)} />
    </div>
  );
}
