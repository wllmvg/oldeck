import { useCallback, useEffect, useState } from "react";
import { useAgent, type PressResult } from "./agent";
import type { Strings } from "./i18n";
import { Sheet, type SheetContent } from "./PluginView";
import { Settings } from "./Settings";
import { AskView } from "./claude";
import { Tile } from "./Tile";
import { Full, type Ctx } from "./widgets";
import type { Item, Layout } from "./types";

const PAGE_KEY = "oldeck.pcPage";

/** The panel on the PC's own screen: pages on the side, each page's widgets open at once, its keys as buttons. */
export function Desktop({ t, locale, pcName, onUnpaired }: { t: Strings; locale: string; pcName: string; onUnpaired: () => void }) {
  const [layout, setLayout] = useState<Layout | null>(null);
  const [page, setPage] = useState(() => Number(localStorage.getItem(PAGE_KEY)) || 0);
  const [showSettings, setShowSettings] = useState(false);
  const [plugin, setPlugin] = useState<Item | null>(null);
  const [toast, setToast] = useState("");

  const loadLayout = useCallback(async () => {
    const r = await fetch("/api/layout").catch(() => null);
    if (r?.status === 401) return onUnpaired();
    if (r?.ok) setLayout(await r.json());
  }, [onUnpaired]);
  useEffect(() => {
    loadLayout();
  }, [loadLayout]);
  const { online, live, settings, asks, discord, send } = useAgent(loadLayout, onUnpaired);

  const request = async (msg: object, what: string): Promise<PressResult> => {
    const r = await send(msg);
    if (!r.ok) {
      const known: Record<string, string> = { "no-action": t.noAction, timeout: t.timeout, offline: t.offline, "no-call": t.noCall, gone: t.answered };
      setToast(known[r.error ?? ""] ?? `${t.failed}: ${what}. ${r.error ?? ""}`);
      setTimeout(() => setToast(""), 4000);
    }
    return r;
  };
  const ctx: Ctx = { t, locale, live, asks, discord, send: (msg) => request(msg, t.control) };
  const press = (i: Item) => request({ type: "press", itemId: i.id }, i.label);

  const pages = layout?.pages ?? [];
  const current = Math.min(page, Math.max(0, pages.length - 1));
  const go = (i: number) => {
    if (i < 0 || i >= pages.length) return;
    setPage(i);
    localStorage.setItem(PAGE_KEY, String(i));
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // typing in a field (a search, a chat) is not a shortcut
      if (e.ctrlKey || e.altKey || e.metaKey || (e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "Escape") {
        setShowSettings(false);
        setPlugin(null);
      }
      else if (/^[1-9]$/.test(e.key)) go(Number(e.key) - 1);
      else if (e.key === "ArrowDown" || e.key === "PageDown") go(current + 1);
      else if (e.key === "ArrowUp" || e.key === "PageUp") go(current - 1);
      else if (e.key === " " && !(e.target as HTMLElement).closest("button")) {
        e.preventDefault();
        ctx.send({ type: "media", command: "playpause" });
      } else return;
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  const ask = asks[0];
  const sheet: SheetContent | null = ask
    ? { title: ask.questions ? t.askQuestion : t.askTitle, icon: "sparkles", body: <AskView key={ask.id} ask={ask} t={t} send={ctx.send} /> }
    : plugin
      ? { title: plugin.label, icon: plugin.icon, body: <Full item={plugin} ctx={ctx} /> }
      : showSettings
        ? { title: t.settings, icon: "settings", body: <Settings t={t} settings={settings} send={ctx.send} /> }
        : null;

  if (!layout) return <p className="center">{t.loading}</p>;
  const p = pages[current];
  // small widgets keep their quick view (a tap opens them); the rest show their full view right away
  const small = (i: Item) => (i.w ?? 1) * (i.h ?? 1) <= 4;
  const glances = (p?.items ?? []).filter((i) => i.kind === "widget" && small(i));
  const widgets = (p?.items ?? []).filter((i) => i.kind === "widget" && !small(i));
  const keys = (p?.items ?? []).filter((i) => i.kind !== "widget");
  const links: { name: string; icon: string; href: string; on: boolean | null }[] = [
    { name: "Spotify", icon: "brand-spotify", href: "/spotify", on: live ? !!live.spotify?.connected : null },
    { name: "Discord", icon: "brand-discord", href: "/discord", on: discord === undefined ? null : !!discord?.connected },
    { name: t.pcSteamFriends, icon: "brand-steam", href: "/steam", on: live ? !!live.steam && live.steam.friends !== null : null },
  ];

  return (
    <div className="pc">
      <aside className="pc-side">
        <header className="pc-brand">
          <span className={`conn ${online ? "on" : ""}`} aria-hidden="true" />
          <b>{pcName}</b>
          {!online && <small className="offline">{t.offline}</small>}
        </header>
        <nav className="pc-pages" aria-label={t.pages}>
          {pages.map((x, i) => (
            <button key={x.id} className={i === current ? "on" : ""} aria-current={i === current ? "page" : undefined} onClick={() => go(i)}>
              <i className={`ti ti-${x.icon ?? (i === 0 ? "home" : "layout-grid")}`} aria-hidden="true" />
              <span>{x.name}</span>
              {i < 9 && <kbd>{i + 1}</kbd>}
            </button>
          ))}
        </nav>
        <section className="pc-links" aria-label={t.pcConnections}>
          <h2>{t.pcConnections}</h2>
          {links.map((l) => (
            <a key={l.href} href={l.href} target="_blank" rel="noreferrer" title={t.pcSetUp(l.name)}>
              <i className={`ti ti-${l.icon}`} aria-hidden="true" />
              <span>{l.name}</span>
              {l.on === null ? (
                <i className="ti ti-loader-2 pc-wait" aria-label={t.loading} />
              ) : (
                <i className={`ti ti-${l.on ? "circle-check pc-ok" : "circle-x pc-no"}`} role="img" aria-label={l.on ? t.pcConnected : t.pcNotConnected} />
              )}
            </a>
          ))}
        </section>
        <footer className="pc-tools">
          <a className="sbtn" href="/edit">
            <i className="ti ti-pencil" aria-hidden="true" />
            {t.pcEditor}
          </a>
          <button className="sbtn" aria-label={t.settings} title={t.settings} onClick={() => setShowSettings(true)}>
            <i className="ti ti-settings" aria-hidden="true" />
          </button>
        </footer>
        <p className="pc-help w-sub">{t.pcShortcuts}</p>
      </aside>
      <main className="pc-main">
        <h1>{p?.name}</h1>
        {glances.length > 0 && (
          <div className="pc-glances">
            {glances.map((item) => (
              <Tile key={item.id} item={item} ctx={ctx} onPress={press} onOpen={setPlugin} />
            ))}
          </div>
        )}
        {widgets.length > 0 && (
          <div className="pc-widgets">
            {widgets.map((item) => (
              <section key={item.id} className={`pc-card ${(item.w ?? 1) >= 5 ? "wide" : ""}`} aria-label={item.label}>
                <h2>
                  <i className={`ti ti-${item.icon}`} aria-hidden="true" /> {item.label}
                </h2>
                <div className="pc-card-body">
                  <Full item={item} ctx={ctx} />
                </div>
              </section>
            ))}
          </div>
        )}
        {keys.length > 0 && (
          <div className="pc-keys">
            {keys.map((item) => (
              <Tile key={item.id} item={item} ctx={ctx} onPress={press} onOpen={setPlugin} />
            ))}
          </div>
        )}
        {!p?.items.length && <p className="w-sub">{t.pcEmpty}</p>}
      </main>
      <p className="toast pc-toast" role="status" aria-live="polite">
        {toast}
      </p>
      <Sheet
        content={sheet}
        back={t.back}
        onClose={() => {
          if (ask) return void ctx.send({ type: "claude.answer", id: ask.id, behavior: "pc" });
          setShowSettings(false);
          setPlugin(null);
        }}
      />
    </div>
  );
}
