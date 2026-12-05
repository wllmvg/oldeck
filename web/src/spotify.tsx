import { useEffect, useRef, useState } from "react";
import type { Strings } from "./i18n";
import type {
  Item,
  Lyrics,
  Playing,
  PlaylistInfo,
  SpotifyTrack,
} from "./types";
import { Title, type Ctx } from "./widgets";

const TABS = ["lyrics", "queue", "playlists", "recent", "search"] as const;
type Tab = (typeof TABS)[number];
const TAB_ICONS: Record<Tab, string> = {
  lyrics: "microphone-2",
  queue: "list",
  playlists: "playlist",
  recent: "history",
  search: "search",
};

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The song's position now, moved on locally between the PC's readings. */
function useProgress(now: Playing | null | undefined) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!now?.playing) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [now?.playing, now?.id]);
  if (!now) return 0;
  return Math.min(
    now.durationMs,
    now.progressMs + (now.playing && now.at ? Date.now() - now.at : 0),
  );
}

const sp = (ctx: Ctx, action: string, extra: object = {}) =>
  ctx.send({ type: "spotify", action, ...extra });

/** The icon font has no filled heart, so the liked state is drawn here. */
const HeartFilled = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M12 20.5 4.4 13a4.9 4.9 0 0 1 0-7 5 5 0 0 1 7 0l.6.6.6-.6a5 5 0 0 1 7 0 4.9 4.9 0 0 1 0 7z" />
  </svg>
);

function Setup({ t }: { t: Strings }) {
  return (
    <div className="sp-setup">
      <i className="ti ti-brand-spotify" aria-hidden="true" />
      <p>{t.spConnect}</p>
      <code>http://localhost:7420/spotify</code>
    </div>
  );
}

function Controls({
  ctx,
  now,
  small,
}: {
  ctx: Ctx;
  now: Playing;
  small?: boolean;
}) {
  const { t } = ctx;
  const btn = (
    action: string,
    icon: string,
    label: string,
    extra: object = {},
    on?: boolean,
  ) => (
    <button
      className={`ctl ${on ? "on" : ""}`}
      aria-label={label}
      aria-pressed={on}
      onClick={(e) => {
        e.stopPropagation(); // on the grid, a control is not a tap that opens the widget
        sp(ctx, action, extra);
      }}
    >
      {icon === "heart" && on ? (
        <HeartFilled />
      ) : (
        <i className={`ti ti-${icon}`} aria-hidden="true" />
      )}
    </button>
  );
  const nextRepeat =
    now.repeat === "off"
      ? "context"
      : now.repeat === "context"
        ? "track"
        : "off";
  return (
    <span className={`transport sp-controls ${small ? "small" : ""}`}>
      {!small &&
        btn(
          "shuffle",
          "arrows-shuffle",
          t.spShuffle,
          { on: !now.shuffle },
          now.shuffle,
        )}
      {btn("prev", "player-skip-back", t.prev)}
      {btn(
        now.playing ? "pause" : "play",
        now.playing ? "player-pause" : "player-play",
        now.playing ? t.pause : t.play,
      )}
      {btn("next", "player-skip-forward", t.next)}
      {!small &&
        btn(
          "repeat",
          now.repeat === "track" ? "repeat-once" : "repeat",
          t.spRepeat,
          { mode: nextRepeat },
          now.repeat !== "off",
        )}
      {btn(
        "like",
        "heart",
        now.liked ? t.spUnlike : t.spLike,
        { on: !now.liked },
        now.liked,
      )}
    </span>
  );
}

export function SpotifyGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const s = ctx.live?.spotify;
  const now = s?.now;
  const at = useProgress(now);
  if (!s) return <Title item={item} />;
  if (!s.connected)
    return (
      <>
        <Title item={item} />
        <p className="w-sub">{ctx.t.spNotConnected}</p>
      </>
    );
  // the player app's own now-playing face: square cover, big title, the full transport
  return (
    <div className="sp-glance">
      <span className="cover">{now?.art ? <img src={now.art} alt="" /> : <i className="ti ti-brand-spotify" aria-hidden="true" />}</span>
      <div className="np-info">
        <span className="sp-tag">
          <i className="ti ti-brand-spotify" aria-hidden="true" />
          {item.label}
          {s.user && ` · ${s.user}`}
        </span>
        <span className="np-title">{now?.name || ctx.t.nothingPlaying}</span>
        {now && <span className="np-artist">{now.artists}</span>}
        {now && (
          <>
            <span className="sp-prog">
              <span>{mmss(at)}</span>
              <span className="sp-bar" aria-hidden="true">
                <span style={{ width: `${(at / Math.max(1, now.durationMs)) * 100}%` }} />
              </span>
              <span>{mmss(now.durationMs)}</span>
            </span>
            <Controls ctx={ctx} now={now} small={(item.w ?? 1) < 4} />
          </>
        )}
      </div>
    </div>
  );
}

export function SpotifyFull({ ctx }: { ctx: Ctx }) {
  const s = ctx.live?.spotify;
  const now = s?.now ?? null;
  const at = useProgress(now);
  const [tab, setTab] = useState<Tab>("lyrics");
  const [drag, setDrag] = useState<number | null>(null);
  const { t } = ctx;
  if (!s) return <p className="center">{t.loading}</p>;
  if (!s.connected) return <Setup t={t} />;
  return (
    <div className="sp-full">
      <section className="sp-now" aria-label={t.nowPlaying}>
        <div className="sp-head">
          <span className="cover big">
            {now?.art ? (
              <img src={now.art} alt="" />
            ) : (
              <i className="ti ti-brand-spotify" aria-hidden="true" />
            )}
          </span>
          <div className="sp-meta">
            <b>{now?.name || t.nothingPlaying}</b>
            {now && <span className="w-sub">{now.artists}</span>}
            {now?.device && (
              <small className="w-sub">
                <i className="ti ti-device-speaker" aria-hidden="true" />{" "}
                {now.device}
              </small>
            )}
          </div>
        </div>
        {now && (
          <>
            <label className="sp-seek">
              <span className="sr-only">{t.spSeek}</span>
              <input
                type="range"
                min={0}
                max={now.durationMs}
                step={1000}
                value={drag ?? at}
                style={
                  {
                    "--fill": `${((drag ?? at) / Math.max(1, now.durationMs)) * 100}%`,
                  } as React.CSSProperties
                }
                onChange={(e) => setDrag(Number(e.target.value))}
                onPointerUp={() =>
                  drag !== null &&
                  (sp(ctx, "seek", { ms: Math.round(drag) }), setDrag(null))
                }
                onKeyUp={() =>
                  drag !== null &&
                  (sp(ctx, "seek", { ms: Math.round(drag) }), setDrag(null))
                }
              />
            </label>
            <span className="sp-times w-sub">
              <span>{mmss(drag ?? at)}</span>
              <span>{mmss(now.durationMs)}</span>
            </span>
            <Controls ctx={ctx} now={now} />
          </>
        )}
      </section>
      <section className="sp-side">
        <div className="sp-tabs" role="tablist">
          {TABS.map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              className={tab === k ? "on" : ""}
              onClick={() => setTab(k)}
            >
              <i className={`ti ti-${TAB_ICONS[k]}`} aria-hidden="true" />
              {t.spTabs[k]}
            </button>
          ))}
        </div>
        <div className="sp-panel" role="tabpanel">
          {tab === "lyrics" && <LyricsView ctx={ctx} now={now} at={at} />}
          {tab === "queue" && (
            <TrackList
              ctx={ctx}
              what="queue"
              reloadKey={now?.id}
              onPick={(_, i) => sp(ctx, "skip", { count: i + 1 })}
            />
          )}
          {tab === "recent" && (
            <TrackList
              ctx={ctx}
              what="recent"
              onPick={(tr) => sp(ctx, "playUri", { uri: tr.uri })}
            />
          )}
          {tab === "search" && <Search ctx={ctx} />}
          {tab === "playlists" && <Playlists ctx={ctx} canAdd={!!now} />}
        </div>
      </section>
    </div>
  );
}

/** Synced lyrics follow the song and a tap on a line jumps there; plain lyrics just scroll. */
function LyricsView({
  ctx,
  now,
  at,
}: {
  ctx: Ctx;
  now: Playing | null;
  at: number;
}) {
  const [lyrics, setLyrics] = useState<Lyrics | null | "none">(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setLyrics(null);
    if (!now) return;
    let stop = false;
    fetch("/api/spotify/lyrics")
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (l) =>
          !stop && setLyrics(l && (l.synced?.length || l.plain) ? l : "none"),
      )
      .catch(() => !stop && setLyrics("none"));
    return () => void (stop = true);
  }, [now?.id]);
  const synced = lyrics && lyrics !== "none" ? lyrics.synced : null;
  let current = -1;
  // the line about to be sung lights up a moment early, as it does on Spotify
  if (synced)
    for (let i = 0; i < synced.length && synced[i]!.t <= at + 300; i++)
      current = i;
  useEffect(() => {
    box.current
      ?.querySelector(".on")
      ?.scrollIntoView({
        block: "center",
        behavior: reduced() ? "auto" : "smooth",
      });
  }, [current]);
  if (!now) return <p className="w-sub">{ctx.t.nothingPlaying}</p>;
  if (lyrics === null) return <p className="w-sub">{ctx.t.loading}</p>;
  if (lyrics === "none") return <p className="w-sub">{ctx.t.spNoLyrics}</p>;
  if (!synced) return <p className="sp-plain">{lyrics.plain}</p>;
  return (
    <div className="sp-lyrics" ref={box}>
      {synced.map((l, i) => (
        <button
          key={i}
          className={i === current ? "on" : i < current ? "past" : ""}
          onClick={() => sp(ctx, "seek", { ms: l.t })}
        >
          {l.text || (
            <i className="ti ti-music" aria-label={ctx.t.spInstrumental} />
          )}
        </button>
      ))}
    </div>
  );
}

function useList<T>(url: string | null, reloadKey?: unknown) {
  const [state, setState] = useState<{ items: T[] | null; error: string }>({
    items: null,
    error: "",
  });
  useEffect(() => {
    if (!url) return setState({ items: [], error: "" });
    let stop = false;
    setState((s) => ({ items: s.items, error: "" }));
    fetch(url)
      .then(async (r) => {
        const j = await r.json();
        if (!stop)
          setState(
            r.ok
              ? { items: j.items, error: "" }
              : { items: [], error: j.error ?? String(r.status) },
          );
      })
      .catch((e) => !stop && setState({ items: [], error: e.message }));
    return () => void (stop = true);
  }, [url, reloadKey]);
  return state;
}

function Row({
  art,
  title,
  sub,
  onClick,
  action,
}: {
  art: string | null;
  title: string;
  sub: string;
  onClick: () => void;
  action?: React.ReactNode;
}) {
  return (
    <li className="sp-row">
      <button className="sp-row-main" onClick={onClick}>
        <span className="cover tiny">
          {art ? (
            <img src={art} alt="" loading="lazy" />
          ) : (
            <i className="ti ti-music" aria-hidden="true" />
          )}
        </span>
        <span className="sp-row-text">
          <b>{title}</b>
          <small>{sub}</small>
        </span>
      </button>
      {action}
    </li>
  );
}

function TrackList({
  ctx,
  what,
  reloadKey,
  onPick,
}: {
  ctx: Ctx;
  what: "queue" | "recent";
  reloadKey?: unknown;
  onPick: (t: SpotifyTrack, i: number) => void;
}) {
  const { items, error } = useList<SpotifyTrack>(
    `/api/spotify/list?what=${what}`,
    reloadKey,
  );
  return (
    <Tracks
      t={ctx.t}
      items={items}
      error={error}
      empty={what === "queue" ? ctx.t.spEmptyQueue : ctx.t.spNoRecent}
      onPick={onPick}
    />
  );
}

function Tracks({
  t,
  items,
  error,
  empty,
  onPick,
}: {
  t: Strings;
  items: SpotifyTrack[] | null;
  error: string;
  empty: string;
  onPick: (t: SpotifyTrack, i: number) => void;
}) {
  if (error) return <p className="err">{error}</p>;
  if (!items) return <p className="w-sub">{t.loading}</p>;
  if (!items.length) return <p className="w-sub">{empty}</p>;
  return (
    <ul className="sp-list">
      {items.map((tr, i) => (
        <Row
          key={`${tr.id}-${i}`}
          art={tr.art}
          title={tr.name}
          sub={tr.artists}
          onClick={() => onPick(tr, i)}
        />
      ))}
    </ul>
  );
}

function Search({ ctx }: { ctx: Ctx }) {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  // waits for a pause in typing before asking Spotify
  useEffect(() => {
    const id = setTimeout(() => setQuery(q.trim()), 400);
    return () => clearTimeout(id);
  }, [q]);
  const { items, error } = useList<SpotifyTrack>(
    query
      ? `/api/spotify/list?what=search&q=${encodeURIComponent(query)}`
      : null,
  );
  return (
    <div className="sp-search">
      <label className="field">
        <span className="sr-only">{ctx.t.spTabs.search}</span>
        <input
          type="search"
          value={q}
          placeholder={ctx.t.spSearchHint}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      {query && (
        <Tracks
          t={ctx.t}
          items={items}
          error={error}
          empty={ctx.t.spNoResults}
          onPick={(tr) => sp(ctx, "playUri", { uri: tr.uri })}
        />
      )}
    </div>
  );
}

function Playlists({ ctx, canAdd }: { ctx: Ctx; canAdd: boolean }) {
  const { items, error } = useList<PlaylistInfo>(
    "/api/spotify/list?what=playlists",
  );
  const [added, setAdded] = useState<string | null>(null);
  const { t } = ctx;
  if (error) return <p className="err">{error}</p>;
  if (!items) return <p className="w-sub">{t.loading}</p>;
  return (
    <ul className="sp-list">
      {items.map((p) => (
        <Row
          key={p.id}
          art={p.art}
          title={p.name}
          sub={`${p.tracks} ${t.spSongs}`}
          onClick={() => sp(ctx, "playContext", { uri: p.uri })}
          action={
            p.editable &&
            canAdd && (
              <button
                className={`ctl ${added === p.id ? "on" : ""}`}
                aria-label={`${t.spAddTo} ${p.name}`}
                onClick={async () =>
                  (await sp(ctx, "addToPlaylist", { playlist: p.id })).ok &&
                  setAdded(p.id)
                }
              >
                <i
                  className={`ti ti-${added === p.id ? "check" : "plus"}`}
                  aria-hidden="true"
                />
              </button>
            )
          }
        />
      ))}
    </ul>
  );
}
