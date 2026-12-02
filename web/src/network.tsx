import { rate } from "./monitor";
import type { Item, PingStats } from "./types";
import { Title, type Ctx } from "./widgets";

const ms = (v: number | null) => (v === null ? "—" : `${v} ms`);

/** Both latencies over the last minutes; a lost reply is a red tick at the top. */
function Chart({ router, internet, tall }: { router: PingStats; internet: PingStats; tall?: boolean }) {
  const W = 300;
  const H = tall ? 120 : 60;
  const n = Math.max(router.samples.length, internet.samples.length, 2);
  const top = Math.max(50, ...router.samples.map((v) => v ?? 0), ...internet.samples.map((v) => v ?? 0)) * 1.15;
  // the newest sample sits at the right edge
  const x = (i: number, len: number) => ((n - len + i) / (n - 1)) * W;
  const y = (v: number) => H - (v / top) * H;
  const path = (s: (number | null)[]) => {
    let d = "";
    let pen = false;
    s.forEach((v, i) => {
      if (v === null) return void (pen = false);
      d += `${pen ? "L" : "M"}${x(i, s.length).toFixed(1)} ${y(v).toFixed(1)} `;
      pen = true;
    });
    return d;
  };
  const lost = internet.samples.flatMap((v, i) => (v === null ? [x(i, internet.samples.length)] : []));
  return (
    <svg className="nt-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={path(router.samples)} className="nt-router" />
      <path d={path(internet.samples)} className="nt-internet" />
      {lost.map((lx, i) => (
        <line key={i} x1={lx} x2={lx} y1={0} y2={6} className="nt-lost" />
      ))}
    </svg>
  );
}

function Stats({ ctx, s, name, icon }: { ctx: Ctx; s: PingStats; name: string; icon: string }) {
  const { t } = ctx;
  return (
    <div className="nt-stats">
      <span className="nt-name">
        <i className={`ti ti-${icon}`} aria-hidden="true" /> {name}
        <small className="w-sub">{s.host}</small>
      </span>
      <b className={s.last === null ? "bad" : ""}>{ms(s.last)}</b>
      <dl>
        <dt>{t.ntAvg}</dt>
        <dd>{ms(s.avg)}</dd>
        <dt>{t.ntJitter}</dt>
        <dd>{ms(s.jitter)}</dd>
        <dt>{t.ntLoss}</dt>
        <dd className={s.loss > 0 ? "bad" : ""}>{Math.round(s.loss * 100)}%</dd>
      </dl>
    </div>
  );
}

function WifiLine({ ctx }: { ctx: Ctx }) {
  const w = ctx.live?.network?.wifi;
  if (!w) return <small className="w-sub">{ctx.t.ntCable}</small>;
  return (
    <small className="w-sub nt-wifi">
      <i className={`ti ti-wifi${w.signal >= 66 ? "" : w.signal >= 33 ? "-2" : "-1"}`} aria-hidden="true" /> {w.ssid} · {w.signal}%
      {w.band && ` · ${w.band}`}
      {w.rate !== null && ` · ${w.rate} Mbps`}
    </small>
  );
}

export function NetworkGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const n = ctx.live?.network;
  const { t } = ctx;
  return (
    <>
      <Title item={item} />
      {n ? (
        <div className="nt-glance">
          <span className="nt-big">
            <span>
              <b className={n.internet.last === null ? "bad" : ""}>{ms(n.internet.last)}</b>
              <small className="w-sub">{t.ntInternet}</small>
            </span>
            <span>
              <b className={n.router.last === null ? "bad" : ""}>{ms(n.router.last)}</b>
              <small className="w-sub">{t.ntRouter}</small>
            </span>
            <span>
              <b className={n.internet.loss > 0 ? "bad" : ""}>{Math.round(n.internet.loss * 100)}%</b>
              <small className="w-sub">{t.ntLoss}</small>
            </span>
          </span>
          <Chart router={n.router} internet={n.internet} />
          <WifiLine ctx={ctx} />
        </div>
      ) : (
        <p className="w-sub">{t.loading}</p>
      )}
    </>
  );
}

export function NetworkFull({ ctx }: { ctx: Ctx }) {
  const n = ctx.live?.network;
  const sys = ctx.live?.system;
  const { t, locale } = ctx;
  if (!n) return <p className="center">{t.loading}</p>;
  return (
    <div className="nt-full">
      <section className="nt-chart-box">
        <Chart router={n.router} internet={n.internet} tall />
        <span className="nt-legend w-sub">
          <span className="nt-key internet" /> {t.ntInternet}
          <span className="nt-key router" /> {t.ntRouter}
          <span>{t.ntLast3}</span>
        </span>
      </section>
      <Stats ctx={ctx} s={n.internet} name={t.ntInternet} icon="world" />
      <Stats ctx={ctx} s={n.router} name={t.ntRouter} icon="router" />
      <div className="nt-stats">
        <span className="nt-name">
          <i className="ti ti-arrows-down-up" aria-hidden="true" /> {t.ntNow}
        </span>
        {sys && (
          <span className="nt-rates">
            <span>
              <i className="ti ti-arrow-down" aria-hidden="true" /> {rate(locale, sys.net.down)}
            </span>
            <span>
              <i className="ti ti-arrow-up" aria-hidden="true" /> {rate(locale, sys.net.up)}
            </span>
          </span>
        )}
        <WifiLine ctx={ctx} />
      </div>
    </div>
  );
}
