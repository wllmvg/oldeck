import { useCallback, useEffect, useState } from "react";
import type { BrowserAction, Site, Tab } from "../../src/agent/browser";
import type { Item } from "./types";
import type { Ctx } from "./widgets";

const BRAND: Record<string, string> = { chrome: "brand-chrome", msedge: "brand-edge", firefox: "brand-firefox", opera: "brand-opera", vivaldi: "brand-vivaldi" };
const NAME: Record<string, string> = { chrome: "Chrome", msedge: "Edge", firefox: "Firefox", opera: "Opera", vivaldi: "Vivaldi", brave: "Brave" };
const TOOLS: [BrowserAction, string][] = [
  ["back", "arrow-left"],
  ["forward", "arrow-right"],
  ["reload", "reload"],
  ["newtab", "plus"],
  ["reopen", "restore"],
];
const TABS_MS = 3000;

/** GETs a JSON list from the agent, again every `ms` while shown; null until the first answer. */
function useList<T>(url: string, ms: number): [T[] | null, () => void] {
  const [list, setList] = useState<T[] | null>(null);
  const load = useCallback(() => {
    fetch(url)
      .then((r) => (r.ok ? r.json() : []))
      .then((v) => setList(Array.isArray(v) ? v : []))
      .catch(() => {});
  }, [url]);
  useEffect(() => {
    load();
    const id = setInterval(load, ms);
    return () => clearInterval(id);
  }, [load, ms]);
  return [list, load];
}

/** Every tab open on the PC: tap one to bring it up, the cross closes it. */
export function BrowserGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const { t } = ctx;
  const [tabs, reload] = useList<Tab>("/api/browser/tabs", TABS_MS);
  const [failed, setFailed] = useState<string | null>(null);
  const app = (tabs?.[0]?.app ?? ctx.live?.browser?.app ?? "").toLowerCase();
  const run = async (key: string, msg: object) => {
    navigator.vibrate?.(10);
    const r = await ctx.send(msg);
    setFailed(r.ok ? null : key);
    reload();
  };
  return (
    <div className="br">
      <div className="br-head">
        <span className="w-title w-cap">
          <span>
            <i className={`ti ti-${BRAND[app] ?? item.icon}`} aria-hidden="true" />
            {item.label}
            {tabs?.length ? ` · ${tabs.length}` : ""}
          </span>
        </span>
        <div className="br-tools">
          {TOOLS.map(([a, icon]) => (
            <button
              key={a}
              className={`ctl br-tool${failed === a ? " err" : ""}`}
              disabled={!tabs?.length}
              onClick={() => run(a, { type: "browser", action: a })}
              aria-label={t.browserActs[a]}
              title={t.browserActs[a]}
            >
              <i className={`ti ti-${icon}`} aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
      {tabs && !tabs.length ? (
        <p className="w-sub br-empty">{t.browserNone}</p>
      ) : (
        <ul className="br-tabs">
          {(tabs ?? []).map((tab) => (
            <li key={tab.id} className={`br-row${tab.active ? " on" : ""}${failed === tab.id ? " err" : ""}`}>
              <button className="ctl br-pick" onClick={() => run(tab.id, { type: "browser.tab", id: tab.id, op: "select" })}>
                <i className={`ti ti-${BRAND[tab.app.toLowerCase()] ?? "world"}`} aria-hidden="true" />
                <span>{tab.title || t.browserActs.newtab}</span>
              </button>
              <button className="ctl br-x" onClick={() => run(tab.id, { type: "browser.tab", id: tab.id, op: "close" })} aria-label={`${t.browserActs.close}: ${tab.title}`}>
                <i className="ti ti-x" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const SITES_MS = 5 * 60_000;
const short = (host: string) => host.replace(/^www\./, "");

/** The sites you visit most, with their own icons; tap one to open it on the PC. */
export function SitesGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const [sites] = useList<Site>("/api/browser/sites", SITES_MS);
  const [failed, setFailed] = useState<string | null>(null);
  const [noIcon, setNoIcon] = useState<Set<string>>(() => new Set());
  const open = async (host: string) => {
    navigator.vibrate?.(10);
    const r = await ctx.send({ type: "browser.site", host });
    setFailed(r.ok ? null : host);
  };
  return (
    <div className="st">
      <span className="w-title w-cap">
        <span>
          <i className={`ti ti-${item.icon}`} aria-hidden="true" />
          {item.label}
        </span>
      </span>
      {sites && !sites.length ? (
        <p className="w-sub">{ctx.t.sitesNone}</p>
      ) : (
        <div className="st-grid">
          {(sites ?? []).map((s) => (
            <button key={s.host} className={`ctl st-site${failed === s.host ? " err" : ""}`} onClick={() => open(s.host)} title={s.host}>
              <span className="st-plate">
                {noIcon.has(s.host) ? (
                  <b>{short(s.host)[0]?.toUpperCase()}</b>
                ) : (
                  <img src={`/api/icon?site=${encodeURIComponent(s.host)}`} alt="" onError={() => setNoIcon((n) => new Set(n).add(s.host))} />
                )}
              </span>
              <small>{short(s.host)}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
