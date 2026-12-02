import { rate } from "./monitor";
import type { Item, SteamDownload, SteamFriend } from "./types";
import { Title, type Ctx } from "./widgets";

const pct = (d: SteamDownload) => (d.total ? Math.min(100, Math.round((d.done / d.total) * 100)) : 0);
const gb = (locale: string, b: number) => (b / 1024 ** 3).toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });

function Download({ ctx, d, big }: { ctx: Ctx; d: SteamDownload; big?: boolean }) {
  const { t, locale } = ctx;
  // Steam's files only say how far it got; the speed is the PC's own download rate
  const speed = d.active && ctx.live?.system ? rate(locale, ctx.live.system.net.down) : "";
  return (
    <li className="st-dl">
      <img src={d.art} alt="" />
      <span className="st-dl-text">
        <b>{d.name}</b>
        <span className="sp-bar" role="progressbar" aria-valuenow={pct(d)} aria-valuemin={0} aria-valuemax={100} aria-label={d.name}>
          <span style={{ width: `${pct(d)}%` }} />
        </span>
        <small className="w-sub">
          {d.active ? t.stDownloading : t.stQueued} · {pct(d)}%{speed && ` · ${speed}`}
          {big && d.total > 0 && ` · ${gb(locale, d.done)} / ${gb(locale, d.total)} GB`}
        </small>
      </span>
    </li>
  );
}

function Friend({ ctx, f }: { ctx: Ctx; f: SteamFriend }) {
  return (
    <li className={`st-friend ${f.game ? "playing" : f.state}`}>
      <img src={f.avatar} alt="" width={36} height={36} />
      <span className="st-dl-text">
        <b>{f.name}</b>
        <small>{f.game || ctx.t.stStates[f.state]}</small>
      </span>
    </li>
  );
}

/** Why there are no friends to show, or null when the list is ready. */
function friendsNote(ctx: Ctx): string | null {
  const s = ctx.live?.steam;
  const { t } = ctx;
  if (!s) return null;
  if (s.friends === null) return t.stNoKey;
  if (s.friendsError === "private") return t.stPrivate;
  if (s.friendsError === "bad-key") return t.stBadKey;
  if (s.friendsError) return s.friendsError;
  return s.friends.length ? null : t.stNobody;
}

export function SteamGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const s = ctx.live?.steam;
  const { t } = ctx;
  if (!s) return <p className="center">{ctx.live ? t.stMissing : t.loading}</p>;
  const first = s.downloads[0];
  const online = s.friends ?? [];
  return (
    <>
      <Title item={item} />
      <div className="st-glance">
        {first ? (
          <ul className="st-list">
            <Download ctx={ctx} d={first} />
          </ul>
        ) : (
          <p className="w-sub">{t.stNoDownloads}</p>
        )}
        <span className="st-faces">
          {online.slice(0, 6).map((f) => (
            <img key={f.id} src={f.avatar} alt="" className={f.game ? "playing" : ""} width={28} height={28} />
          ))}
          <small className="w-sub">{friendsNote(ctx) ?? t.stOnline(online.length, online.filter((f) => f.game).length)}</small>
        </span>
      </div>
    </>
  );
}

export function SteamFull({ ctx }: { ctx: Ctx }) {
  const s = ctx.live?.steam;
  const { t } = ctx;
  if (!s) return <p className="center">{ctx.live ? t.stMissing : t.loading}</p>;
  const note = friendsNote(ctx);
  return (
    <div className="st-full">
      <section>
        <h3 className="st-h">{t.stDownloads}</h3>
        {s.downloads.length ? (
          <ul className="st-list">
            {s.downloads.map((d) => (
              <Download key={d.appid} ctx={ctx} d={d} big />
            ))}
          </ul>
        ) : (
          <p className="w-sub">{t.stNoDownloads}</p>
        )}
      </section>
      <section>
        <h3 className="st-h">{t.stFriends}</h3>
        {note ? (
          <p className="w-sub">
            {note} {s.friends === null && <code>localhost:7420/steam</code>}
          </p>
        ) : (
          <ul className="st-list">
            {s.friends!.map((f) => (
              <Friend key={f.id} ctx={ctx} f={f} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
