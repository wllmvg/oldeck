import { useEffect, useRef, useState } from "react";
import type { Strings } from "../i18n";
import type { Layout } from "../types";
import { EditGrid } from "./EditGrid";
import { Inspector } from "./Inspector";
import { addPage, minGrid, movePage, removePage } from "./ops";
import { useEditor } from "./useEditor";

// phone screen sizes in landscape; the deck's status bar and nav take about 84 px of the height
const DEVICES = { phone: [844, 390], big: [932, 430], tablet: [1180, 820], fill: null } as const;
type Device = keyof typeof DEVICES;

/** The full editor at /edit, on the PC only. */
export function Editor({ t, pcName }: { t: Strings; pcName: string }) {
  const [toast, setToast] = useState({ msg: "", ok: false });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = (msg: string, ok = false) => {
    setToast({ msg, ok });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast({ msg: "", ok: false }), 5000);
  };
  const ed = useEditor(t, say);
  const [page, setPage] = useState(0);
  const [device, setDevice] = useState<Device>("phone");
  const [denied, setDenied] = useState(false);

  const load = async () => {
    const r = await fetch("/api/layout").catch(() => null);
    if (r?.ok) ed.begin((await r.json()) as Layout);
    else if (r) setDenied(true);
    else say(t.netError);
  };
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => ed.dirty && e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [ed.dirty]);

  if (denied) return <p className="center">{t.editorOnly}</p>;
  const l = ed.draft;
  if (!l) return <p className="center">{t.loading}</p>;
  const p = Math.min(page, l.pages.length - 1);
  const current = l.pages[p]!;
  const min = minGrid(l);
  const size = DEVICES[device];
  const setPageName = (name: string) => ed.set({ ...l, pages: l.pages.map((pg, i) => (i === p ? { ...pg, name } : pg)) });
  const setPageApps = (text: string) => {
    const apps = [...new Set(text.split(",").map((a) => a.trim().toLowerCase().replace(/\.exe$/, "")).filter(Boolean))];
    ed.set({ ...l, pages: l.pages.map((pg, i) => (i === p ? { ...pg, apps: apps.length ? apps : undefined } : pg)) });
  };

  return (
    <div className="editor">
      <header className="ed-head">
        <h1>
          oldeck <span>· {t.editorTitle}</span>
        </h1>
        {ed.dirty && <span className="ed-dirty">{t.unsaved}</span>}
        <p className={`ed-toast ${toast.ok ? "ok" : ""}`} role="status" aria-live="polite">
          {toast.msg}
        </p>
        <button className="btn" onClick={load} disabled={!ed.dirty}>
          {t.discard}
        </button>
        <button className="btn primary" onClick={ed.save} disabled={!ed.dirty}>
          <i className="ti ti-device-floppy" aria-hidden="true" />
          {t.save}
        </button>
      </header>

      <aside className="ed-side">
        <h2>{t.pagesTitle}</h2>
        <ol className="ed-pages">
          {l.pages.map((pg, i) => (
            <li key={pg.id}>
              <button
                className={i === p ? "on" : ""}
                aria-current={i === p ? "page" : undefined}
                onClick={() => {
                  setPage(i);
                  ed.select(null);
                }}
              >
                {pg.name || "—"}
              </button>
            </li>
          ))}
        </ol>
        <button className="btn ghost" onClick={() => (ed.set(addPage(l, t.newPage)), setPage(l.pages.length))}>
          <i className="ti ti-plus" aria-hidden="true" />
          {t.addPage}
        </button>

        <label className="field">
          <span>{t.pageName}</span>
          <input value={current.name} maxLength={40} onChange={(e) => setPageName(e.target.value)} />
        </label>
        <label className="field">
          <span>{t.pageApps}</span>
          {/* uncontrolled, so a trailing comma survives while typing */}
          <input key={current.id} defaultValue={(current.apps ?? []).join(", ")} placeholder="code, spotify" onChange={(e) => setPageApps(e.target.value)} />
          <small className="w-sub hint">{t.pageAppsHint}</small>
        </label>
        <div className="row">
          <button className="btn icon" aria-label={t.moveUp} disabled={p === 0} onClick={() => (ed.set(movePage(l, p, -1)), setPage(p - 1))}>
            <i className="ti ti-arrow-up" aria-hidden="true" />
          </button>
          <button className="btn icon" aria-label={t.moveDown} disabled={p === l.pages.length - 1} onClick={() => (ed.set(movePage(l, p, 1)), setPage(p + 1))}>
            <i className="ti ti-arrow-down" aria-hidden="true" />
          </button>
          <button className="btn danger" disabled={l.pages.length === 1} onClick={() => (ed.set(removePage(l, p)), setPage(Math.max(0, p - 1)), ed.select(null))}>
            <i className="ti ti-trash" aria-hidden="true" />
            {t.removePage}
          </button>
        </div>

        <h2>{t.grid}</h2>
        <div className="row">
          <label className="field small">
            <span>{t.cols}</span>
            <input type="number" min={min.cols} max={12} value={l.cols} onChange={(e) => ed.set({ ...l, cols: clamp(+e.target.value, min.cols, 12) })} />
          </label>
          <label className="field small">
            <span>{t.rows}</span>
            <input type="number" min={min.rows} max={8} value={l.rows} onChange={(e) => ed.set({ ...l, rows: clamp(+e.target.value, min.rows, 8) })} />
          </label>
        </div>

        <h2>{t.preview}</h2>
        <select aria-label={t.preview} value={device} onChange={(e) => setDevice(e.target.value as Device)}>
          {(Object.keys(DEVICES) as Device[]).map((d) => (
            <option key={d} value={d}>
              {t.devices[d]}
            </option>
          ))}
        </select>
      </aside>

      <main className="ed-stage">
        <div className="ed-frame" style={size ? ({ "--ar": size[0] / size[1] } as React.CSSProperties) : { width: "100%", height: "100%" }}>
          <div className="ed-status">
            <b>{pcName}</b>
            <span>{current.name}</span>
          </div>
          <EditGrid layout={l} page={p} selected={ed.selected} t={t} onSelect={ed.select} onPlace={ed.place} onAdd={(c, r) => ed.add(p, c, r)} />
          <div className="ed-dots" aria-hidden="true">
            {l.pages.map((pg, i) => (
              <span key={pg.id} className={i === p ? "on" : ""} />
            ))}
          </div>
        </div>
      </main>

      <aside className="ed-inspector">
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
          <p className="ed-hint">{t.pickHint}</p>
        )}
      </aside>
    </div>
  );
}

const clamp = (v: number, min: number, max: number) => (Number.isFinite(v) ? Math.min(Math.max(Math.round(v), min), max) : min);
