import { useCallback, useEffect, useRef, useState } from "react";
import { useAgent } from "./agent";
import { AskView } from "./claude";
import { EditGrid } from "./edit/EditGrid";
import { Inspector } from "./edit/Inspector";
import { addItem, addPage, addTemplatePage, firstFree } from "./edit/ops";
import { GridTools, PageTools } from "./edit/PageTools";
import { useEditor } from "./edit/useEditor";
import type { Strings } from "./i18n";
import { Sheet } from "./PluginView";
import { Settings } from "./Settings";
import { library, templates, type Template, type TemplateItem } from "./templates";
import type { Layout } from "./types";

const TABS = ["keys", "templates", "connections", "behavior"] as const;
type Tab = (typeof TABS)[number];
const TAB_ICONS: Record<Tab, string> = { keys: "apps", templates: "layout-board", connections: "plug-connected", behavior: "adjustments" };

/** The PC's own view: a studio for the phone's panel. The phone is the canvas; the drawer below holds the tools. */
export function Desktop({ t, locale, pcName, onUnpaired }: { t: Strings; locale: string; pcName: string; onUnpaired: () => void }) {
  const [toast, setToast] = useState({ msg: "", ok: false });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = (msg: string, ok = false) => {
    setToast({ msg, ok });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast({ msg: "", ok: false }), 5000);
  };
  const ed = useEditor(t, say);
  const [page, setPage] = useState(0);
  const [tab, setTab] = useState<Tab>("keys");
  const dragged = useRef<TemplateItem | null>(null);
  const spanish = locale.startsWith("es");

  const load = useCallback(async () => {
    const r = await fetch("/api/layout").catch(() => null);
    if (r?.status === 401) return onUnpaired();
    if (r?.ok) ed.begin((await r.json()) as Layout);
    else say(t.netError);
  }, [onUnpaired]);
  useEffect(() => {
    load();
  }, [load]);
  // a phone saved the layout: take it, unless the PC has its own unsaved changes
  const { online, live, settings, asks, discord, send } = useAgent(() => !ed.dirty && load(), onUnpaired);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => ed.dirty && e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [ed.dirty]);

  const l = ed.draft;
  if (!l) return <p className="center">{t.loading}</p>;
  const p = Math.min(page, l.pages.length - 1);
  const go = (i: number) => {
    setPage(i);
    ed.select(null);
  };
  const put = (it: TemplateItem, at = firstFree(l, p, it.w ?? 1, it.h ?? 1)) => {
    const r = at && addItem(l, p, it, at.col, at.row);
    if (!r) return say(t.noFit);
    ed.set(r.layout);
    ed.select(r.id);
  };
  const addTemplate = (tpl: Template) => {
    ed.set(addTemplatePage(l, tpl.name, tpl.icon, tpl.items));
    go(l.pages.length);
    say(t.pcTemplateAdded(tpl.name), true);
  };
  const links = [
    { name: "Spotify", icon: "brand-spotify", href: "/spotify", on: live ? !!live.spotify?.connected : null },
    { name: "Discord", icon: "brand-discord", href: "/discord", on: discord === undefined ? null : !!discord?.connected },
    { name: t.pcSteamFriends, icon: "brand-steam", href: "/steam", on: live ? !!live.steam && live.steam.friends !== null : null },
  ];
  const ask = asks[0];

  return (
    <div className="lz">
      <header className="lz-head">
        <h1>
          <span className={`conn ${online ? "on" : ""}`} aria-hidden="true" />
          {pcName} <span>· {t.pcStudio}</span>
        </h1>
        {!online && <small className="offline">{t.offline}</small>}
        {ed.dirty && <span className="ed-dirty">{t.unsaved}</span>}
        <p className={`ed-toast ${toast.ok ? "ok" : ""}`} role="status" aria-live="polite">
          {toast.msg}
        </p>
        <a className="btn ghost" href="/edit">
          <i className="ti ti-external-link" aria-hidden="true" />
          {t.pcEditor}
        </a>
        <button className="btn" onClick={load} disabled={!ed.dirty}>
          {t.discard}
        </button>
        <button className="btn primary" onClick={ed.save} disabled={!ed.dirty}>
          <i className="ti ti-device-floppy" aria-hidden="true" />
          {t.save}
        </button>
      </header>

      <main className="lz-desk">
        <nav className="lz-pages" aria-label={t.pagesTitle}>
          {l.pages.map((pg, i) => (
            <button key={pg.id} className={i === p ? "on" : ""} aria-current={i === p ? "page" : undefined} onClick={() => go(i)}>
              <i className={`ti ti-${pg.icon ?? (i === 0 ? "home" : "layout-grid")}`} aria-hidden="true" />
              {pg.name || "—"}
            </button>
          ))}
          <button className="lz-addpage" aria-label={t.addPage} title={t.addPage} onClick={() => (ed.set(addPage(l, t.newPage)), go(l.pages.length))}>
            <i className="ti ti-plus" aria-hidden="true" />
          </button>
        </nav>
        <div className="lz-stage">
          <div className="ed-frame lz-phone" style={{ "--ar": 844 / 390 } as React.CSSProperties} aria-label={t.pcPhone}>
            <div className="ed-status">
              <b>{pcName}</b>
              <span>{l.pages[p]!.name}</span>
            </div>
            <EditGrid
              layout={l}
              page={p}
              selected={ed.selected}
              t={t}
              onSelect={(id) => (ed.select(id), setTab("keys"))}
              onPlace={ed.place}
              onAdd={(c, r) => (ed.add(p, c, r), setTab("keys"))}
              onDrop={(c, r) => dragged.current && put(dragged.current, { col: c, row: r })}
            />
            <div className="ed-dots" aria-hidden="true">
              {l.pages.map((pg, i) => (
                <span key={pg.id} className={i === p ? "on" : ""} />
              ))}
            </div>
          </div>
        </div>
      </main>

      <section className="lz-drawer">
        <div className="lz-tabs" role="tablist" aria-label={t.pcStudio}>
          {TABS.map((k) => (
            <button key={k} role="tab" id={`lz-tab-${k}`} aria-selected={tab === k} aria-controls="lz-panel" className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
              <i className={`ti ti-${TAB_ICONS[k]}`} aria-hidden="true" />
              {t.pcTabs[k]}
            </button>
          ))}
        </div>
        <div className="lz-panel" id="lz-panel" role="tabpanel" aria-labelledby={`lz-tab-${tab}`}>
          {tab === "keys" && (
            <div className="lz-keys">
              <section className="lz-lib" aria-label={t.pcLibrary}>
                <p className="w-sub">{t.pcLibraryHint}</p>
                {([["key", t.pcLibKeys], ["widget", t.pcLibWidgets]] as const).map(([kind, title]) => (
                  <div key={kind}>
                    <h2>{title}</h2>
                    <ul>
                      {library(spanish, t.widgets)
                        .filter((it) => it.kind === kind)
                        .map((it) => (
                          <li key={it.widget ?? it.label}>
                            <button
                              draggable
                              data-cat={it.kind === "key" ? it.category : undefined}
                              onDragStart={(e) => {
                                dragged.current = it;
                                e.dataTransfer.effectAllowed = "copy";
                              }}
                              onDragEnd={() => (dragged.current = null)}
                              onClick={() => put(it)}
                            >
                              <i className={`ti ti-${it.icon}`} aria-hidden="true" />
                              <span>{it.label}</span>
                              {it.kind === "widget" && (
                                <small>
                                  {it.w}×{it.h}
                                </small>
                              )}
                            </button>
                          </li>
                        ))}
                    </ul>
                  </div>
                ))}
              </section>
              <section className="lz-inspect">
                {ed.item ? (
                  <Inspector
                    key={ed.item.id}
                    item={ed.item}
                    t={t}
                    onChange={(patch) => ed.update(ed.item!.id, patch)}
                    onResize={(w, h) => ed.place(ed.item!.id, { col: ed.item!.col, row: ed.item!.row, w, h })}
                    onDelete={() => ed.remove(ed.item!.id)}
                  />
                ) : (
                  <div className="inspector">
                    <h2>{t.pcThisPage}</h2>
                    <PageTools t={t} ed={ed} p={p} setPage={go} />
                    <p className="w-sub hint">{t.pickHint}</p>
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === "templates" && (
            <>
              <p className="w-sub">{t.pcTemplatesHint}</p>
              <ul className="lz-tpls">
                {templates(spanish).map((tpl) => (
                  <li key={tpl.id} className="lz-tpl">
                    <div className="lz-mini" aria-hidden="true">
                      {tpl.items.map((it, i) => (
                        <span
                          key={i}
                          className={it.kind === "widget" ? "w" : ""}
                          data-cat={it.kind === "key" ? it.category : undefined}
                          style={{ gridColumn: `${it.col} / span ${it.w ?? 1}`, gridRow: `${it.row} / span ${it.h ?? 1}` }}
                        >
                          <i className={`ti ti-${it.icon}`} />
                        </span>
                      ))}
                    </div>
                    <h3>
                      <i className={`ti ti-${tpl.icon}`} aria-hidden="true" />
                      {tpl.name}
                    </h3>
                    <p className="w-sub">{tpl.items.map((it) => it.label).join(" · ")}</p>
                    <button className="btn" onClick={() => addTemplate(tpl)}>
                      <i className="ti ti-copy-plus" aria-hidden="true" />
                      {t.pcAddTemplate}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {tab === "connections" && (
            <>
              <p className="w-sub">{t.pcConnectionsHint}</p>
              <ul className="lz-links">
                {links.map((x) => (
                  <li key={x.href}>
                    <a href={x.href} target="_blank" rel="noreferrer">
                      <i className={`ti ti-${x.icon}`} aria-hidden="true" />
                      <span>
                        <b>{x.name}</b>
                        <small>{x.on === null ? t.loading : x.on ? t.pcConnected : t.pcNotConnected}</small>
                      </span>
                      {x.on === null ? (
                        <i className="ti ti-loader-2 pc-wait" aria-hidden="true" />
                      ) : (
                        <i className={`ti ti-${x.on ? "circle-check pc-ok" : "circle-x pc-no"}`} aria-hidden="true" />
                      )}
                      <span className="lz-go">{t.pcSetUp(x.name)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}

          {tab === "behavior" && (
            <div className="lz-behavior">
              <Settings t={t} settings={settings} send={send} />
              <div className="inspector">
                <h2>{t.grid}</h2>
                <GridTools t={t} ed={ed} />
              </div>
            </div>
          )}
        </div>
      </section>

      <Sheet
        content={ask ? { title: ask.questions ? t.askQuestion : t.askTitle, icon: "sparkles", body: <AskView key={ask.id} ask={ask} t={t} send={send} /> } : null}
        back={t.back}
        onClose={() => ask && void send({ type: "claude.answer", id: ask.id, behavior: "pc" })}
      />
    </div>
  );
}
