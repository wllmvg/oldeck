import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isOldeck } from "./previous";

/** Programs that run dev servers; anything else listening on a port (Windows, Discord, Spotify) is not shown. */
export const DEV_RUNTIMES = ["node", "bun", "deno", "python", "pythonw", "py", "dotnet", "java", "javaw", "ruby", "php"];
/** the project scripts the phone runs and shows the result of, in this order */
export const TASKS = ["typecheck", "test", "build"] as const;
export type TaskName = (typeof TASKS)[number];
export const isTask = (v: unknown): v is TaskName => TASKS.includes(v as TaskName);
/** a script name that is safe on a command line */
const SCRIPT = /^[\w:.\-]{1,60}$/;
const TASK_MS = 10 * 60_000;
const MAX_SERVERS = 6;
const MAX_BRANCHES = 3;

export interface DevServer {
  port: number;
  pid: number;
  /** "Vite", "Next.js", or the runtime ("Bun", "Python") */
  kind: string;
  /** the folder of the project it runs, when its command line names it; "" otherwise */
  project: string;
  /** it answered a request to its port */
  up: boolean;
}
export interface TaskRun {
  name: TaskName;
  state: "idle" | "run" | "ok" | "fail";
  /** when it last finished, ms */
  at: number;
  /** from a test run's output */
  pass?: number;
  fail?: number;
  /** TypeScript errors in a failed run */
  errors?: number;
}
export interface GitBranch {
  name: string;
  /** commits it has that the base branch doesn't */
  ahead: number;
  merged: boolean;
  current: boolean;
}
export interface GitState {
  branch: string;
  /** files changed and not committed */
  changes: number;
  /** commits not pushed and not pulled */
  ahead: number;
  behind: number;
  /** ms; 0 before the first commit */
  lastCommit: number;
  /** "main" or "master": where the other branches leave from */
  base: string;
  /** the newest other branches */
  branches: GitBranch[];
}
export interface DevState {
  /** the folder open in VS Code ("oldeck"), or null */
  project: string | null;
  /** null outside a git repository */
  git: GitState | null;
  /** the TASKS the project's package.json has */
  tasks: TaskRun[];
  /** the package.json scripts that start something (dev, start, serve…) */
  scripts: string[];
  servers: DevServer[];
}

/** VS Code's open folders, from its own record of its windows. */
export function codeFolders(file = join(process.env.APPDATA ?? "", "Code", "User", "globalStorage", "storage.json")): string[] {
  try {
    const j = JSON.parse(readFileSync(file, "utf8"));
    const uris: unknown[] = [j.windowsState?.lastActiveWindow?.folder, ...(j.backupWorkspaces?.folders ?? []).map((f: any) => f?.folderUri)];
    return [...new Set(uris.filter((u): u is string => typeof u === "string" && u.startsWith("file:")).map((u) => fileURLToPath(u)))];
  } catch {
    return [];
  }
}

/** "● server.ts - oldeck - Visual Studio Code" → the open folder named in the title; the last one used otherwise. */
export function projectFrom(title: string | null, folders: string[]): string | null {
  const parts = (title ?? "").split(" - ").map((p) => p.replace(/^●\s*/, "").trim().toLowerCase());
  return folders.find((f) => parts.includes(basename(f).toLowerCase())) ?? folders[0] ?? null;
}

/** `git status --porcelain --branch` → branch, uncommitted files, commits to push and pull. */
export function statusFrom(text: string) {
  const [head = "", ...rest] = text.split(/\r?\n/);
  const m = /^## (?:No commits yet on |Initial commit on )?(.+?)(?:\.\.\.\S+)?(?: \[(.*)\])?$/.exec(head);
  const info = m?.[2] ?? "";
  return {
    branch: m?.[1] ?? "",
    changes: rest.filter((l) => l.trim()).length,
    ahead: Number(/ahead (\d+)/.exec(info)?.[1] ?? 0),
    behind: Number(/behind (\d+)/.exec(info)?.[1] ?? 0),
  };
}

/** What a finished script's output says: tests passed and failed, TypeScript errors. */
export function resultOf(name: TaskName, ok: boolean, output: string): Omit<TaskRun, "name" | "at"> {
  const out = output.replace(/\x1b\[[0-9;]*m/g, "");
  const n = (re: RegExp) => (re.test(out) ? Number(re.exec(out)![1]) : undefined);
  const r: Omit<TaskRun, "name" | "at"> = { state: ok ? "ok" : "fail" };
  if (name === "test") {
    const pass = n(/(\d+) pass(?:ed)?\b/);
    const fail = n(/(\d+) fail(?:ed)?\b/);
    if (pass !== undefined) r.pass = pass;
    if (fail !== undefined) r.fail = fail;
  }
  if (!ok) {
    const errors = out.match(/error TS\d+/g)?.length;
    if (errors) r.errors = errors;
  }
  return r;
}

/** `netstat -ano` → [port, pid] of every TCP port something listens on. Read by shape: the state word is translated. */
export function listenersFrom(text: string): [port: number, pid: number][] {
  const out: [number, number][] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*TCP\s+\S*:(\d+)\s+(?:0\.0\.0\.0:0|\[::\]:0)\s+\S+\s+(\d+)\s*$/.exec(line);
    if (m) out.push([Number(m[1]), Number(m[2])]);
  }
  return out;
}

/** What kind of server a command line runs. */
export function kindOf(cmd: string, runtime: string): string {
  const c = cmd.toLowerCase();
  const known: [RegExp, string][] = [
    [/vite/, "Vite"], [/[\\/]next[\\/]|\bnext (dev|start)/, "Next.js"], [/astro/, "Astro"], [/nuxt/, "Nuxt"], [/webpack/, "Webpack"],
    [/react-scripts/, "React"], [/@angular|\bng serve/, "Angular"], [/svelte-?kit/, "SvelteKit"], [/storybook/, "Storybook"],
    [/uvicorn/, "Uvicorn"], [/flask/, "Flask"], [/manage\.py/, "Django"], [/http\.server/, "Python HTTP"], [/jupyter/, "Jupyter"],
  ];
  return known.find(([re]) => re.test(c))?.[1] ?? runtime.charAt(0).toUpperCase() + runtime.slice(1);
}

/** The project folder in a command line: the one holding node_modules (the last: the runtime may live in one too), or a script's src/app folder. */
export function projectOf(command: string): string {
  const cmd = command.replace(/^\s*("[^"]*"|\S+)/, ""); // the program itself is no project
  return [...cmd.matchAll(/(?<=[\\/])([^\\/"]+)[\\/]node_modules[\\/]/gi)].pop()?.[1] ??/(?<=[\\/])([^\\/"]+)[\\/](?:src|app|server|bin|scripts)[\\/][^\\/"]+\.\w+/i.exec(cmd)?.[1] ?? "";
}

async function run(cmd: string[], cwd?: string, timeoutMs = 10_000) {
  const p = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "pipe", windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", FORCE_COLOR: "0" } });
  const timer = setTimeout(() => p.kill(), timeoutMs);
  const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
  const code = await p.exited;
  clearTimeout(timer);
  return { code, out: out + err };
}

const git = (dir: string, ...args: string[]) => run(["git", ...args], dir).then((r) => (r.code === 0 ? r.out.trim() : null));

async function readGit(dir: string): Promise<GitState | null> {
  const [status, last, refs] = await Promise.all([
    git(dir, "status", "--porcelain=v1", "--branch"),
    git(dir, "log", "-1", "--format=%ct"),
    git(dir, "for-each-ref", "refs/heads", "--sort=-committerdate", "--format=%(refname:short)"),
  ]);
  if (status === null) return null;
  const s = statusFrom(status);
  const heads = (refs ?? "").split(/\r?\n/).filter(Boolean);
  const base = ["main", "master"].find((b) => heads.includes(b)) ?? heads[0] ?? s.branch;
  let others = heads.filter((h) => h !== base).slice(0, MAX_BRANCHES);
  if (s.branch !== base && heads.includes(s.branch) && !others.includes(s.branch)) others = [...others.slice(0, MAX_BRANCHES - 1), s.branch];
  const branches = await Promise.all(
    others.map(async (name) => {
      const ahead = Number((await git(dir, "rev-list", "--count", `${base}..${name}`)) ?? 0);
      return { name, ahead, merged: ahead === 0, current: name === s.branch };
    }),
  );
  return { ...s, lastCommit: Number(last ?? 0) * 1000, base, branches };
}

/** The package.json scripts and the command that runs them (bun, pnpm, yarn or npm, by the lock file). */
function packageOf(dir: string): { scripts: string[]; runner: string } | null {
  try {
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const runner = existsSync(join(dir, "bun.lock")) || existsSync(join(dir, "bun.lockb")) ? "bun" : existsSync(join(dir, "pnpm-lock.yaml")) ? "pnpm" : existsSync(join(dir, "yarn.lock")) ? "yarn" : "npm";
    return { scripts: Object.keys(pkg.scripts ?? {}).filter((s) => SCRIPT.test(s)), runner };
  } catch {
    return null;
  }
}

type Proc = { name: string; cmd: string };

/** Projects, git, scripts and dev servers on this PC, for the VS Code page. */
export function createDev(onChange: () => void) {
  let dir: string | null = null;
  const tasks = new Map<string, Map<TaskName, TaskRun>>();
  const procs = new Map<number, Proc>();
  let servers: Omit<DevServer, "up">[] = [];

  /** name and command line of new process ids: one PowerShell for all of them, then remembered */
  async function learn(pids: number[]) {
    const fresh = pids.filter((p) => !procs.has(p));
    if (!fresh.length) return;
    const ps = `ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process -Filter "${fresh.map((p) => `ProcessId=${p}`).join(" OR ")}" | ForEach-Object { @{ p = [int]$_.ProcessId; n = [string]$_.Name; c = [string]$_.CommandLine } })`;
    const r = await run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps], undefined, 15_000);
    let list: { p: number; n: string; c: string }[] = [];
    try {
      list = JSON.parse(r.out || "[]");
    } catch {}
    for (const pid of fresh) procs.set(pid, { name: "", cmd: "" }); // gone already, or not readable: don't ask again
    for (const x of list) procs.set(x.p, { name: x.n.replace(/\.exe$/i, "").toLowerCase(), cmd: x.c });
  }

  async function readServers(): Promise<Omit<DevServer, "up">[]> {
    const r = await run(["netstat", "-ano", "-p", "TCP"]);
    const r6 = await run(["netstat", "-ano", "-p", "TCPv6"]);
    const found = [...listenersFrom(r.out), ...listenersFrom(r6.out)];
    const live = new Set(found.map(([, pid]) => pid));
    for (const pid of procs.keys()) if (!live.has(pid)) procs.delete(pid); // ids get reused
    await learn([...live]);
    const seen = new Set<number>();
    const list: Omit<DevServer, "up">[] = [];
    for (const [port, pid] of found.sort((a, b) => a[0] - b[0])) {
      const p = procs.get(pid);
      if (!p || seen.has(port) || pid === process.pid || !DEV_RUNTIMES.includes(p.name) || isOldeck("", p.cmd)) continue;
      seen.add(port);
      list.push({ port, pid, kind: kindOf(p.cmd, p.name), project: projectOf(p.cmd) });
    }
    return list.slice(0, MAX_SERVERS);
  }

  const answers = (port: number) =>
    fetch(`http://localhost:${port}/`, { redirect: "manual", signal: AbortSignal.timeout(800) }).then(
      () => true,
      () => false,
    );

  const dev = {
    /** Everything for the page, given the title of the VS Code window in front (or null when VS Code is closed). */
    async read(title: string | null): Promise<DevState | null> {
      if (title === null) return null;
      dir = projectFrom(title, codeFolders());
      const pkg = dir ? packageOf(dir) : null;
      const [gitState, list] = await Promise.all([dir ? readGit(dir).catch(() => null) : null, readServers().catch(() => servers)]);
      servers = list;
      const ups = await Promise.all(list.map((s) => answers(s.port)));
      const mine = (dir && tasks.get(dir)) || new Map();
      return {
        project: dir ? basename(dir) : null,
        git: gitState,
        tasks: TASKS.filter((t) => pkg?.scripts.includes(t)).map((t) => mine.get(t) ?? { name: t, state: "idle", at: 0 }),
        scripts: (pkg?.scripts ?? []).filter((s) => /(^|[:_-])(dev|start|serve|preview|watch)($|[:_-])/i.test(s)),
        servers: list.map((s, i) => ({ ...s, up: ups[i]! })),
      };
    },
    /** Runs typecheck, test or build in the open project; the result shows on the next read. */
    task(name: TaskName): boolean {
      const here = dir;
      const pkg = here ? packageOf(here) : null;
      if (!here || !pkg?.scripts.includes(name)) return false;
      const mine = tasks.get(here) ?? new Map<TaskName, TaskRun>();
      tasks.set(here, mine);
      if (mine.get(name)?.state === "run") return true;
      const prev = mine.get(name);
      mine.set(name, { ...(prev ?? { at: 0 }), name, state: "run" });
      onChange();
      // cmd resolves npm.cmd, pnpm.cmd and yarn.cmd the way a terminal does
      run(["cmd", "/d", "/c", `${pkg.runner} run ${name}`], here, TASK_MS)
        .then((r) => mine.set(name, { name, at: Date.now(), ...resultOf(name, r.code === 0, r.out) }))
        .catch(() => mine.set(name, { name, at: Date.now(), state: "fail" }))
        .finally(onChange);
      return true;
    },
    /** Starts a script of the open project in its own terminal window, where its output stays visible. */
    start(script: string): boolean {
      const pkg = dir ? packageOf(dir) : null;
      if (!dir || !pkg?.scripts.includes(script)) return false;
      // verbatim: start takes its window title only in literal quotes; script names are checked against SCRIPT
      Bun.spawn(["cmd", "/d", "/c", `start "${script}" /D "${dir}" cmd /k ${pkg.runner} run ${script}`], { stdout: "ignore", stderr: "ignore", windowsVerbatimArguments: true });
      setTimeout(onChange, 3000); // the server takes a moment to open its port
      return true;
    },
    /** Stops a listed server and what it started. Only one of the listed: the phone can not close any process. */
    async stop(pid: number): Promise<boolean> {
      if (!(await readServers()).some((s) => s.pid === pid)) return false;
      await run(["taskkill", "/PID", String(pid), "/T", "/F"]);
      onChange();
      return true;
    },
    /** the address of a listed server */
    url: (port: number) => (servers.some((s) => s.port === port) ? `http://localhost:${port}/` : null),
  };
  return dev;
}
export type Dev = ReturnType<typeof createDev>;
