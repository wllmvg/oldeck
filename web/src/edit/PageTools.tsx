import type { Strings } from "../i18n";
import { minGrid, movePage, removePage } from "./ops";
import type { Editor } from "./useEditor";

/** Name, apps, order and removal of page `p` of the draft. Shared by /edit and the PC's studio. */
export function PageTools({ t, ed, p, setPage }: { t: Strings; ed: Editor; p: number; setPage: (p: number) => void }) {
  const l = ed.draft!;
  const current = l.pages[p]!;
  const setPageName = (name: string) => ed.set({ ...l, pages: l.pages.map((pg, i) => (i === p ? { ...pg, name } : pg)) });
  const setPageApps = (text: string) => {
    const apps = [...new Set(text.split(",").map((a) => a.trim().toLowerCase().replace(/\.exe$/, "")).filter(Boolean))];
    ed.set({ ...l, pages: l.pages.map((pg, i) => (i === p ? { ...pg, apps: apps.length ? apps : undefined } : pg)) });
  };
  return (
    <>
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
    </>
  );
}

/** Columns and rows of the whole layout; never smaller than what the items already use. */
export function GridTools({ t, ed }: { t: Strings; ed: Editor }) {
  const l = ed.draft!;
  const min = minGrid(l);
  return (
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
  );
}

const clamp = (v: number, min: number, max: number) => (Number.isFinite(v) ? Math.min(Math.max(Math.round(v), min), max) : min);
