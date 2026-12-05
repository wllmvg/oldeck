import { useState } from "react";
import { rate } from "./monitor";
import type { Drive, Item } from "./types";
import { Title, type Ctx } from "./widgets";

/** bytes → "44,7 GB" (or MB below a gigabyte) */
function size(locale: string, b: number) {
  const gb = b / 1024 ** 3;
  if (gb >= 1) return `${gb.toLocaleString(locale, { maximumFractionDigits: gb >= 100 ? 0 : 1 })} GB`;
  return `${Math.round(b / 1024 ** 2).toLocaleString(locale)} MB`;
}
const usedPct = (d: Drive) => (d.total ? Math.round(((d.total - d.free) / d.total) * 100) : 0);

function DriveRow({ ctx, d, big }: { ctx: Ctx; d: Drive; big?: boolean }) {
  const { t, locale } = ctx;
  const pct = usedPct(d);
  const name = d.label ? `${d.name} ${d.label}` : d.name;
  return (
    <li className="dk-drive">
      <span className="dk-head">
        <b>
          <i className={`ti ti-${d.removable ? "device-sd-card" : "database"}`} aria-hidden="true" /> {name}
        </b>
        <small className="w-sub">{t.dkFree(size(locale, d.free), size(locale, d.total))}</small>
      </span>
      <span className={`dk-bar ${pct >= 90 ? "full" : ""}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={name}>
        <span style={{ width: `${pct}%` }} />
      </span>
      {big && d.read >= 0 && (
        <small className="w-sub dk-io">
          <span>
            <i className="ti ti-arrow-bar-to-down" aria-hidden="true" /> {t.dkRead} {rate(locale, d.read)}
          </span>
          <span>
            <i className="ti ti-arrow-bar-to-up" aria-hidden="true" /> {t.dkWrite} {rate(locale, d.write)}
          </span>
        </small>
      )}
    </li>
  );
}

function Bin({ ctx }: { ctx: Ctx }) {
  const bin = ctx.live?.storage?.bin;
  const [asking, setAsking] = useState(false);
  const { t, locale } = ctx;
  if (!bin) return null;
  return (
    <div className="dk-bin">
      <i className="ti ti-trash" aria-hidden="true" />
      <span className="dk-bin-text">
        <b>{t.dkBin}</b>
        <small className="w-sub">{bin.items ? t.dkBinSize(size(locale, bin.bytes), bin.items) : t.dkBinEmpty}</small>
      </span>
      {bin.items > 0 &&
        (asking ? (
          <span className="dk-confirm" role="group" aria-label={t.dkEmptyAsk}>
            <small>{t.dkEmptyAsk}</small>
            <button className="btn" onClick={() => setAsking(false)}>
              {t.cancel}
            </button>
            <button className="btn danger" onClick={() => (setAsking(false), ctx.send({ type: "emptybin" }))}>
              {t.dkEmpty}
            </button>
          </span>
        ) : (
          <button className="btn" onClick={() => setAsking(true)}>
            {t.dkEmpty}
          </button>
        ))}
    </div>
  );
}

const TONES = ["var(--ic-system)", "var(--ic-media)", "var(--ic-home)", "var(--ic-game)"];

export function StorageGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const s = ctx.live?.storage;
  const { t, locale } = ctx;
  const read = s?.drives.reduce((a, d) => a + Math.max(0, d.read), 0) ?? 0;
  const write = s?.drives.reduce((a, d) => a + Math.max(0, d.write), 0) ?? 0;
  return (
    <>
      <span className="w-title w-cap">
        <span>
          <i className={`ti ti-${item.icon}`} aria-hidden="true" />
          {item.label}
        </span>
        {s && (
          <span>
            {t.dkDrives(s.drives.length)}
          </span>
        )}
      </span>
      {!s ? (
        <p className="w-sub">{t.loading}</p>
      ) : (
        <>
          <ul className="dk-rows">
            {s.drives.map((d, i) => {
              const pct = usedPct(d);
              const name = d.label ? `${d.label} (${d.name})` : d.name;
              return (
                <li key={d.name} style={{ "--tone": pct >= 90 ? "var(--err)" : TONES[i % TONES.length] } as React.CSSProperties}>
                  <span className="dk-row">
                    <i className={`ti ti-${d.removable ? "device-sd-card" : "database"}`} aria-hidden="true" />
                    <b>{name}</b>
                    <span>
                      {size(locale, d.total - d.free)} / {size(locale, d.total)}
                    </span>
                  </span>
                  <span className="dk-thick" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={name}>
                    <span style={{ width: `${pct}%` }} />
                  </span>
                </li>
              );
            })}
          </ul>
          {(item.h ?? 1) > 1 && (
            <span className="dk-chips">
              <span className="w-chip">
                <i className="ti ti-arrow-bar-to-down" aria-hidden="true" />
                {t.dkRead} {rate(locale, read)}
              </span>
              <span className="w-chip">
                <i className="ti ti-arrow-bar-to-up" aria-hidden="true" />
                {t.dkWrite} {rate(locale, write)}
              </span>
              <span className={`w-chip ${s.bin.items ? "bad" : ""}`}>
                <i className="ti ti-trash" aria-hidden="true" />
                {t.dkBin} {s.bin.items ? size(locale, s.bin.bytes) : "0"}
              </span>
            </span>
          )}
        </>
      )}
    </>
  );
}

export function StorageFull({ ctx }: { ctx: Ctx }) {
  const s = ctx.live?.storage;
  if (!s) return <p className="center">{ctx.t.loading}</p>;
  return (
    <div className="dk-full">
      <ul className="dk-list">
        {s.drives.map((d) => (
          <DriveRow key={d.name} ctx={ctx} d={d} big />
        ))}
      </ul>
      <Bin ctx={ctx} />
    </div>
  );
}
