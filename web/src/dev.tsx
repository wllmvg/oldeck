import { useState, type CSSProperties } from "react";
import type { DevServer, GitBranch, TaskRun } from "../../src/agent/dev";
import { ago } from "./monitor";
import type { Ctx } from "./widgets";
import type { Item } from "./types";

const Head = ({ item, children }: { item: Item; children?: React.ReactNode }) => (
  <span className="w-title w-cap">
    <span>
      <i className={`ti ti-${item.icon}`} aria-hidden="true" />
      {item.label}
    </span>
    {children}
  </span>
);
const Empty = ({ text }: { text: string }) => <p className="w-sub dev-empty">{text}</p>;

/** The dev servers on the PC: open one in the browser or stop it (asks first); start one of the project's scripts. */
export function ServersGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const { t } = ctx;
  const dev = ctx.live?.dev;
  const [asking, setAsking] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const servers = dev?.servers ?? [];
  const stop = (s: DevServer) => {
    setAsking(null);
    void ctx.send({ type: "dev.stop", pid: s.pid });
  };
  const start = (script: string) => {
    setPicking(false);
    void ctx.send({ type: "dev.start", script });
  };
  return (
    <>
      <Head item={item}>
        {dev && (
          <button className={`dev-btn dev-start${picking ? " on" : ""}`} onClick={() => setPicking(!picking)} aria-expanded={picking} aria-label={picking ? t.cancel : undefined}>
            <i className={`ti ti-${picking ? "x" : "player-play"}`} aria-hidden="true" />
            {!picking && t.devStart}
          </button>
        )}
      </Head>
      {!dev ? (
        <Empty text={t.devNoCode} />
      ) : picking ? (
        dev.scripts.length ? (
          <div className="dev-scripts">
            {dev.scripts.map((s) => (
              <button key={s} className="dev-btn dev-script" onClick={() => start(s)}>
                {s}
              </button>
            ))}
          </div>
        ) : (
          <Empty text={t.devNoStart} />
        )
      ) : servers.length === 0 ? (
        <Empty text={t.devNoServers} />
      ) : (
        <ul className="dev-rows">
          {servers.map((s) =>
            asking === s.pid ? (
              <li key={s.port} className="srv-row ask">
                <span className={`dev-dot${s.up ? " up" : ""}`} />
                <b className="srv-port">:{s.port}</b>
                <span className="srv-name">
                  <b>{t.devStopAsk(s.kind)}</b>
                  {s.project && <small>{s.project}</small>}
                </span>
                <span className="srv-confirm">
                  <button className="dev-btn" onClick={() => setAsking(null)}>
                    {t.devCancel}
                  </button>
                  <button className="dev-btn danger" onClick={() => stop(s)}>
                    {t.devStop}
                  </button>
                </span>
              </li>
            ) : (
              <li key={s.port} className="srv-row" title={s.up ? undefined : t.devDown}>
                <span className={`dev-dot${s.up ? " up" : ""}`} />
                <b className="srv-port">:{s.port}</b>
                <span className="srv-name">
                  <b>{s.kind}</b>
                  {s.project && <small>{s.project}</small>}
                </span>
                <button className="dev-btn icon" aria-label={t.devOpen} title={t.devOpen} onClick={() => void ctx.send({ type: "dev.open", port: s.port })}>
                  <i className="ti ti-external-link" aria-hidden="true" />
                </button>
                <button className="dev-btn icon danger" aria-label={t.devStop} title={t.devStop} onClick={() => setAsking(s.pid)}>
                  <i className="ti ti-player-stop" aria-hidden="true" />
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </>
  );
}

const TASK_NAMES: Record<TaskRun["name"], string> = { typecheck: "Typecheck", test: "Test", build: "Build" };

/** Typecheck, test and build of the project open in VS Code: a tap runs one, the result stays green or red. */
export function TasksGlance({ item, ctx }: { item: Item; ctx: Ctx }) {
  const { t, locale } = ctx;
  const dev = ctx.live?.dev;
  const note = (r: TaskRun) => {
    if (r.state === "run") return t.devRunning;
    if (r.fail) return <><i className="ti ti-x" aria-hidden="true" />{r.fail}</>;
    if (r.pass !== undefined && r.state === "ok") return <><i className="ti ti-check" aria-hidden="true" />{r.pass}</>;
    if (r.errors) return t.devErrors(r.errors);
    return r.at ? new Date(r.at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : null;
  };
  const icon = { idle: "player-play", run: "loader-2", ok: "circle-check", fail: "circle-x" } as const;
  return (
    <>
      <Head item={{ ...item, label: dev?.project ?? item.label }} />
      {!dev ? (
        <Empty text={t.devNoCode} />
      ) : dev.tasks.length === 0 ? (
        <Empty text={t.devNoTasks} />
      ) : (
        <div className="dev-rows">
          {dev.tasks.map((r) => (
            <button key={r.name} className={`dev-btn task-row ${r.state}`} onClick={() => void ctx.send({ type: "dev.task", name: r.name })} aria-busy={r.state === "run"}>
              <i className={`ti ti-${icon[r.state]}`} aria-hidden="true" />
              <b>{TASK_NAMES[r.name]}</b>
              <small>{note(r)}</small>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** Is there something to commit or to push: files changed, commits not pushed, when the last commit was. */
export function GitGlance({ ctx }: { item: Item; ctx: Ctx }) {
  const { t, locale } = ctx;
  const dev = ctx.live?.dev;
  const g = dev?.git;
  if (!dev) return <Empty text={t.devNoCode} />;
  if (!g) return <Empty text={t.devNoGit} />;
  return (
    <div className="git-strip">
      <span className="git-branch">
        <i className="ti ti-git-branch" aria-hidden="true" />
        {g.branch}
      </span>
      <span className={`git-num${g.changes ? " warn" : ""}`}>
        <b>{g.changes}</b>
        <small>{t.devChanges(g.changes)}</small>
      </span>
      <span className={`git-num${g.ahead ? " up" : ""}`}>
        <b>{g.ahead}</b>
        <small>{t.devUnpushed(g.ahead)}</small>
      </span>
      {g.lastCommit > 0 && (
        <span className="git-last">
          <small>{t.devLastCommit}</small>
          <b>{ago(locale, g.lastCommit)}</b>
        </span>
      )}
    </div>
  );
}

type Dot = { x: number; y: number; cls: string };
/** The base branch on top and each other branch on its own lane: where it left, its commits, and back in if merged. */
export function branchGraph(base: string, branches: GitBranch[], current: string) {
  const lanes = branches.length + 1;
  const y = (lane: number) => ((lane + 0.5) / lanes) * 100;
  const paths: { d: string; cls: string }[] = [{ d: `M4 ${y(0)} H96`, cls: "base" }];
  const dots: Dot[] = [];
  // the newest branch (listed first) leaves main last
  branches.forEach((b, i) => {
    const lane = i + 1;
    const x0 = 10 + (branches.length - 1 - i) * 14;
    const ly = y(lane);
    const tone = b.current ? "mine" : "other";
    dots.push({ x: x0, y: y(0), cls: "base" });
    if (b.merged) {
      const back = x0 + 34;
      paths.push({ d: `M${x0} ${y(0)} C${x0 + 6} ${y(0)} ${x0 + 6} ${ly} ${x0 + 12} ${ly} H${back - 12} C${back - 6} ${ly} ${back - 6} ${y(0)} ${back} ${y(0)}`, cls: tone + " merged" });
      dots.push({ x: x0 + 12, y: ly, cls: tone + " merged" }, { x: back - 12, y: ly, cls: tone + " merged" }, { x: back, y: y(0), cls: "base join" });
    } else {
      const end = 88;
      paths.push({ d: `M${x0} ${y(0)} C${x0 + 7} ${y(0)} ${x0 + 7} ${ly} ${x0 + 14} ${ly} H${end}`, cls: tone });
      const n = Math.max(1, Math.min(3, b.ahead));
      for (let k = 0; k < n; k++) dots.push({ x: n === 1 ? end : x0 + 14 + ((end - x0 - 14) * k) / (n - 1), y: ly, cls: tone + (k === n - 1 && b.current ? " head" : "") });
    }
  });
  dots.push({ x: 92, y: y(0), cls: "base" + (current === base ? " head" : "") });
  return { paths, dots, y };
}

/** The branches drawn: where each one left the base, which ones came back, and the one you are on. */
export function BranchesGlance({ ctx }: { item: Item; ctx: Ctx }) {
  const { t } = ctx;
  const dev = ctx.live?.dev;
  const g = dev?.git;
  if (!dev) return <Empty text={t.devNoCode} />;
  if (!g) return <Empty text={t.devNoGit} />;
  const { paths, dots } = branchGraph(g.base, g.branches, g.branch);
  const names = [{ name: g.base, cls: "base" + (g.branch === g.base ? " mine" : ""), merged: false }, ...g.branches.map((b) => ({ name: b.name, cls: b.current ? "mine" : "other", merged: b.merged }))];
  return (
    <div className="branches">
      <div className="br-graph">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {paths.map((p, i) => (
            <path key={i} d={p.d} className={p.cls} />
          ))}
        </svg>
        {dots.map((d, i) => (
          <i key={i} className={`br-dot ${d.cls}`} style={{ left: `${d.x}%`, top: `${d.y}%` } as CSSProperties} />
        ))}
      </div>
      <ul className="br-names" style={{ gridTemplateRows: `repeat(${names.length}, 1fr)` }}>
        {names.map((n) => (
          <li key={n.name} className={n.cls} title={n.name}>
            {n.name}
            {n.merged && <small> {t.devMerged}</small>}
          </li>
        ))}
      </ul>
    </div>
  );
}
