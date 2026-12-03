import { useEffect, useRef, useState } from "react";
import type { Strings } from "../i18n";
import type { Layout } from "../types";
import { EditGrid } from "./EditGrid";
import { Inspector } from "./Inspector";
import { addPage } from "./ops";
import { GridTools, PageTools } from "./PageTools";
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
  const size = DEVICES[device];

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

        <PageTools t={t} ed={ed} p={p} setPage={setPage} />

        <h2>{t.grid}</h2>
        <GridTools t={t} ed={ed} />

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
            <span>{l.pages[p]!.name}</span>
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

