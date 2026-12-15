import { kindOf, listenersFrom, projectFrom, projectOf, resultOf, statusFrom } from "../src/agent/dev";
import { isOldeck } from "../src/agent/previous";
import { WinHelper } from "../src/agent/win/helper";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runAction } from "../src/agent/actions";
import { callIn, createAsks } from "../src/agent/asks";
import { createAwayLock } from "../src/agent/away";
import { chatFrom, describe as describeSession, lookingAtClaude, transcriptTail, usageFrom } from "../src/agent/claude";
import { withHook } from "../src/agent/claude-hooks";
import { createSpotify, parseAction, parseLrc } from "../src/agent/spotify";
import { consentApp } from "../src/agent/calls";
import { iconLinks } from "../src/agent/icons";
import { decodeFrames, encodeFrame, findGuild, isDiscordId, memberFrom, pickVoiceChannel, soundsFrom } from "../src/agent/discord";
import { downloadFrom, friendsFrom, parseVdf } from "../src/agent/steam";
import type { PhoneSettings } from "../src/agent/config";
import { hostAllowed, lanAddresses } from "../src/agent/guard";
import { parseCombo } from "../src/agent/keys";
import { defaultLayout, saveLayout, validateLayout, WIDGETS, type Action } from "../src/agent/layout";
import { addItem, addKey, addTemplatePage, firstFree, minGrid, place, removePage } from "../web/src/edit/ops";
import { library, templates } from "../web/src/templates";
import { COOKIE, LOCK_MAX, LOCK_MIN, MAX_TRIES, Pairing, readCookie } from "../src/agent/pairing";
import { createPower } from "../src/agent/power";
import { brightnessScript } from "../src/agent/brightness";
import { alexaAnswer, alexaAskFrom, alexaState, compact, replyParts } from "../src/agent/alexa";
import { inflateRawSync } from "node:zlib";
import { openVoice, SEARCH_MAX_AGE_MS, sealVoice, searchPage, VOICE_MAX_AGE_MS, webLink } from "../src/agent/voice";
import { storageFrom, systemFrom, type Live } from "../src/agent/live";
import { statsFrom, wifiFrom } from "../src/agent/net";
import { adviceFrom, metaFrom, myChampionFrom, opggRegion, overallFrom, parseOpgg, rankPicks, rivalTagsFrom, rolesFrom, type MyChampion } from "../src/agent/opgg";
import { alertsFrom } from "../web/src/lolAlerts";
import { newerScript, scanHosts } from "../web/src/agent";
import { gameFrom, loadingFrom, poolFrom, selectFrom } from "../src/agent/lol";
import { cpuTempFrom, gpuFrom } from "../src/agent/sensors";
import { parseVolume, runCommand, startServer } from "../src/agent/server";
import { hostsByTitle, rankSites, tabName, tabTitle, toTab } from "../src/agent/browser";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "oldeck-"));
  process.env.OLDECK_DATA = dir;
});
afterAll(() => rm(dir, { recursive: true, force: true }));

describe("layout", () => {
  test("default layout is valid", () => {
    expect(validateLayout(defaultLayout(true))).toEqual([]);
    expect(validateLayout(defaultLayout(false))).toEqual([]);
  });
  test("rejects overlap, out of grid and quoted targets", () => {
    const l = defaultLayout(true);
    l.pages[0]!.items.push({ id: "x", kind: "key", col: 1, row: 1, label: "x", icon: "x" });
    l.pages[0]!.items.push({ id: "y", kind: "key", col: 9, row: 1, label: "y", icon: "y" });
    l.pages[0]!.items.push({ id: "z", kind: "key", col: 8, row: 3, label: "z", icon: "z", action: { type: "open", target: 'a" & calc "' } });
    const errs = validateLayout(l).join("\n");
    expect(errs).toContain("overlaps");
    expect(errs).toContain("does not fit");
    expect(errs).toContain("no double quotes");
  });
  test("checks keys, text, media and macros", () => {
    const at = (action: any) => {
      const l = defaultLayout(true);
      l.pages[2]!.items.push({ id: "t", kind: "key", col: 8, row: 3, label: "t", icon: "t", action });
      return validateLayout(l).join("\n");
    };
    expect(at({ type: "keys", keys: "ctrl+shift+esc" })).toBe("");
    expect(at({ type: "keys", keys: "ctrl+nope" })).toContain("unknown keys");
    expect(at({ type: "text", text: "" })).toContain("characters");
    expect(at({ type: "media", command: "louder" })).toContain("media");
    expect(at({ type: "delay", ms: 100 })).toContain("only works inside a macro");
    expect(at({ type: "macro", steps: [{ type: "delay", ms: 99999 }] })).toContain("steps[0]");
    expect(at({ type: "macro", steps: [] })).toContain("steps");
  });
});

describe("keys and actions", () => {
  test("parses combos into virtual keys", () => {
    expect(parseCombo("Ctrl+Shift+Esc")).toEqual([0x11, 0x10, 0x1b]);
    expect(parseCombo("win+alt+g")).toEqual([0x5b, 0x12, 0x47]);
    expect(parseCombo("ctrl+toString")).toBeNull();
    expect(parseCombo("")).toBeNull();
  });
  test("a macro runs its steps in order", async () => {
    const log: string[] = [];
    const input = {
      keys: async (v: number[]) => void log.push(`keys ${v}`),
      text: async (t: string) => void log.push(`text ${t}`),
      appVolume: async (app: string, c: string) => void log.push(`${app} ${c}`),
    };
    const open = async (t: string) => void log.push(`open ${t}`);
    const steps = [{ type: "open", target: "notepad" }, { type: "delay", ms: 1 }, { type: "text", text: "hi" }, { type: "media", command: "next" }, { type: "appvolume", app: "spotify", change: "up" }] as const;
    await runAction({ type: "macro", steps: [...steps] }, input, open);
    expect(log).toEqual(["open notepad", "text hi", "keys 176", "spotify up"]);
  });
  test("volume messages from the phone are checked", () => {
    expect(parseVolume({ target: "master", volume: 0.5 })).toEqual({ target: "master", change: { volume: 0.5 } });
    expect(parseVolume({ target: 1234, mute: true })).toEqual({ target: 1234, change: { mute: true } });
    expect(parseVolume({ target: "master" })).toBeNull();
    expect(parseVolume({ target: -1, volume: 0.5 })).toBeNull();
    expect(parseVolume({ target: "master", volume: 2 })).toBeNull();
    expect(parseVolume({ target: "master", mute: "yes" })).toBeNull();
  });
});

describe("pairing", () => {
  test("right PIN gives a token that is found again, and retires the PIN", async () => {
    const p = await Pairing.load();
    const pin = p.pin;
    const token = await p.pair(pin, "Test");
    expect(token).toBeString();
    expect(p.find(token!)?.name).toBe("Test");
    expect(p.pin).not.toBe(pin);
    expect(await p.pair(pin, "Again")).toBeNull();
    expect((await Pairing.load()).find(token!)).toBeDefined(); // persisted, only as a hash
  });
  test("too many wrong PINs replace the PIN", async () => {
    const p = await Pairing.load();
    const pin = p.pin;
    for (let i = 0; i < MAX_TRIES; i++) expect(await p.pair("x", "")).toBeNull();
    expect(p.pin).not.toBe(pin);
  });
  test("too many wrong PINs lock pairing, longer each time, and a success resets it", async () => {
    const p = await Pairing.load();
    let now = 1_000_000;
    p.now = () => now;
    const wrong = async () => {
      for (let i = 0; i < MAX_TRIES; i++) expect(await p.pair("000000" === p.pin ? "111111" : "000000", "")).toBeNull();
    };
    await wrong();
    expect(p.lockedFor()).toBe(LOCK_MIN);
    expect(await p.pair(p.pin, "x")).toBeNull(); // even the right PIN waits
    now += LOCK_MIN;
    expect(p.lockedFor()).toBe(0);
    await wrong();
    expect(p.lockedFor()).toBe(LOCK_MIN * 2);
    for (let i = 0; i < 6; i++) {
      now += p.lockedFor();
      await wrong();
    }
    expect(p.lockedFor()).toBe(LOCK_MAX); // capped
    now += LOCK_MAX;
    expect(await p.pair(p.pin, "Phone")).toBeString();
    await wrong();
    expect(p.lockedFor()).toBe(LOCK_MIN); // back to the shortest after a success
  });
  test("guessing every PIN would take months, not minutes", () => {
    // each locked window allows MAX_TRIES guesses out of a million, at best one window per LOCK_MAX
    const days = (1_000_000 / MAX_TRIES / 2) * LOCK_MAX / 86_400_000;
    expect(days).toBeGreaterThan(300);
  });
  test("reads the cookie", () => {
    expect(readCookie(`a=1; ${COOKIE}=abc; b=2`)).toBe("abc");
    expect(readCookie(null)).toBeUndefined();
  });
});

describe("guard", () => {
  const names = new Set(["localhost", "192.168.1.20", "mypc.local"]);
  test("accepts this machine's names on any port", () => {
    expect(hostAllowed("localhost:7420", names)).toBeTrue();
    expect(hostAllowed("192.168.1.20:5173", names)).toBeTrue();
    expect(hostAllowed("MyPC.local", names)).toBeTrue();
  });
  test("refuses other names", () => {
    expect(hostAllowed("evil.example:7420", names)).toBeFalse();
    expect(hostAllowed(null, names)).toBeFalse();
  });
});

describe("server", () => {
  const ran: Action[] = [];
  const asked: unknown[] = [];
  const live = {
    state: () => null,
    art: () => null,
    refresh: async () => {},
    keys: async () => {},
    text: async () => {},
    media: async (c) => void asked.push(c),
    volume: async (t, c) => void asked.push([t, c]),
    speedtest: () => void asked.push("speedtest"),
    callMute: async (app, what) => (asked.push(what ? `${app}:${what}` : app), discordOpen),
    lock: async () => {},
    spotify: async (a) => void asked.push(a),
    appVolume: async () => {},
    emptyBin: async () => void asked.push("emptybin"),
    devChanged: () => {},
    browser: async (a) => void asked.push(`browser:${a}`),
    tabs: async () => [],
    tab: async () => true,
    sites: async () => [],
    knownSite: async () => false,
  } satisfies Live;
  let discordOpen = true;
  const asks = createAsks(() => {}, "no", 2000);
  let settings: PhoneSettings = { followApp: true, lockAfter: 0, theme: "medianoche" };
  let pairing: Pairing;
  let server: ReturnType<typeof startServer>;
  let base: string;
  beforeAll(async () => {
    pairing = await Pairing.load();
    server = startServer({
      port: 0,
      webDir: dir,
      pairing,
      getLayout: () => defaultLayout(true),
      pcName: "test-pc",
      spanish: true,
      lang: "auto",
      run: async (a) => void ran.push(a),
      saveLayout,
      live,
      spotify: createSpotify(0),
      claude: { asks, hookToken: "secret", chat: async (id) => (id === "s1" ? [{ id: "1", role: "user", text: "hola" }] : null) },
      settings: () => settings,
      setSettings: async (patch) => {
        settings = { ...settings, ...patch };
        server.publish("all", JSON.stringify({ type: "settings", settings }));
      },
    });
    base = `http://localhost:${server.port}`;
  });
  afterAll(() => server.stop(true));

  test("an unpaired phone sees nothing", async () => {
    // fetch here is loopback, where only the editor's /api/layout skips pairing
    expect((await fetch(`${base}/api/media/art`)).status).toBe(401);
    expect(await (await fetch(`${base}/api/me`)).json()).toMatchObject({ paired: false, local: true, pcName: "test-pc" });
  });
  test("a foreign Host is refused", async () => {
    expect((await fetch(`${base}/api/me`, { headers: { host: "evil.example" } })).status).toBe(403);
  });
  test("the PC got a new address: the phone finds it and signs in again with the key it kept, once", async () => {
    // any page on this network may ask who answers here; a site on the internet may not read it
    const lan = await fetch(`${base}/api/hello`, { headers: { origin: "http://192.168.20.55:7420" } });
    expect(lan.headers.get("access-control-allow-origin")).toBe("http://192.168.20.55:7420");
    expect(await lan.json()).toMatchObject({ oldeck: true, pcName: "test-pc" });
    expect((await fetch(`${base}/api/hello`, { headers: { origin: "https://evil.example" } })).headers.get("access-control-allow-origin")).toBeNull();

    const post = (path: string, cookie = "", body?: object) =>
      fetch(`${base}${path}`, { method: "POST", headers: { cookie, "content-type": "application/json" }, body: body && JSON.stringify(body) });
    const paired = await post("/api/pair", "", { pin: pairing.pin });
    const old = paired.headers.get("set-cookie")!.split(";")[0]!;
    expect((await post("/api/move-key")).status).toBe(401); // not paired: no key
    const { key } = await (await post("/api/move-key", old)).json();
    expect(key).toMatch(/^[0-9a-f]{64}$/);

    expect((await post("/api/move", "", { key: "0".repeat(64) })).status).toBe(401);
    const moved = await post("/api/move", "", { key });
    expect(moved.status).toBe(200);
    const fresh = moved.headers.get("set-cookie")!.split(";")[0]!;
    expect(await (await fetch(`${base}/api/me`, { headers: { cookie: fresh, host: "127.0.0.1" } })).json()).toMatchObject({ paired: true });
    expect((await fetch(`${base}/api/media/art`, { headers: { cookie: old } })).status).toBe(401); // the old address's cookie is done
    expect((await post("/api/move", "", { key })).status).toBe(401); // a key works once
  });
  test("pair, read the layout and press a key over the socket", async () => {
    const bad = await fetch(`${base}/api/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"pin":"nope"}' });
    expect(bad.status).toBe(401);
    const r = await fetch(`${base}/api/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: pairing.pin }) });
    expect(r.status).toBe(200);
    const cookie = r.headers.get("set-cookie")!.split(";")[0]!;
    const layout = await (await fetch(`${base}/api/layout`, { headers: { cookie } })).json();
    expect(layout.pages[0].id).toBe("home");

    const ws = new WebSocket(`ws://localhost:${server.port}/ws`, { headers: { cookie } } as any);
    // the first thing a phone hears is the current settings
    expect(await new Promise<any>((ok) => (ws.onmessage = (e) => ok(JSON.parse(String(e.data)))))).toEqual({ type: "settings", settings });
    const answer = (msg: object) =>
      new Promise<any>((ok) => {
        ws.onmessage = (e) => {
          const m = JSON.parse(String(e.data));
          if (m.type === "result") ok(m);
        };
        ws.send(JSON.stringify(msg));
      });
    expect(await answer({ type: "press", reqId: 1, itemId: "explorer" })).toEqual({ type: "result", reqId: 1, ok: true });
    expect(ran).toEqual([{ type: "open", target: "explorer" }]);
    expect(await answer({ type: "press", reqId: 2, itemId: "clock" })).toMatchObject({ ok: false, error: "no-action" });
    expect(await answer({ type: "media", reqId: 3, command: "next" })).toMatchObject({ ok: true });
    expect(await answer({ type: "media", reqId: 4, command: "format-c" })).toMatchObject({ ok: false, error: "bad-request" });
    expect(await answer({ type: "volume", reqId: 5, target: 42, volume: 0.3 })).toMatchObject({ ok: true });
    expect(await answer({ type: "volume", reqId: 6, target: "all", volume: 0.3 })).toMatchObject({ ok: false, error: "bad-request" });
    expect(await answer({ type: "speedtest", reqId: 7 })).toMatchObject({ ok: true });
    expect(await answer({ type: "callmute", reqId: 8, app: "discord" })).toMatchObject({ ok: true });
    expect(await answer({ type: "callmute", reqId: 11, app: "discord", what: "deafen" })).toMatchObject({ ok: true });
    expect(await answer({ type: "callmute", reqId: 12, app: "discord", what: "camera" })).toMatchObject({ ok: false, error: "bad-request" });
    discordOpen = false;
    expect(await answer({ type: "callmute", reqId: 9, app: "discord" })).toMatchObject({ ok: false, error: "no-call" });
    expect(await answer({ type: "callmute", reqId: 10, app: "skype" })).toMatchObject({ ok: false, error: "bad-request" });
    expect(await answer({ type: "spotify", reqId: 15, action: "seek", ms: 61_000 })).toMatchObject({ ok: true });
    expect(await answer({ type: "spotify", reqId: 16, action: "playUri", uri: "https://evil.example" })).toMatchObject({ ok: false, error: "bad-request" });
    expect(asked).toEqual(["next", [42, { volume: 0.3 }], "speedtest", "discord", "discord:deafen", "discord", { action: "seek", ms: 61_000 }]);
    expect(await answer({ type: "settings", reqId: 11, settings: { lockAfter: 30 } })).toMatchObject({ ok: true });
    expect(settings).toEqual({ followApp: true, lockAfter: 30, theme: "medianoche" });
    expect(await answer({ type: "settings", reqId: 13, settings: { theme: "oro" } })).toMatchObject({ ok: true });
    expect(settings.theme).toBe("oro");
    expect(await answer({ type: "settings", reqId: 14, settings: { theme: "neon" } })).toMatchObject({ ok: false, error: "bad-request" });
    expect(await answer({ type: "settings", reqId: 12, settings: { lockAfter: 7 } })).toMatchObject({ ok: false, error: "bad-request" });
    expect((await fetch(`${base}/api/media/art`, { headers: { cookie } })).status).toBe(404);
    ws.close();
  });
  test("the editor saves only valid layouts, and only from this site", async () => {
    // fetch from this process is loopback, which the PC editor uses without pairing
    const put = (body: unknown, headers: Record<string, string> = {}) =>
      fetch(`${base}/api/layout`, { method: "PUT", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
    const bad = await put({ version: 1, cols: 99, rows: 3, pages: [] });
    expect(bad.status).toBe(422);
    expect((await bad.json()).errors[0]).toContain("cols");
    expect((await put(defaultLayout(false), { origin: "http://evil.example" })).status).toBe(403);
    expect((await put(defaultLayout(false))).status).toBe(200);
    expect((await Bun.file(join(dir, "layout.json")).json()).pages[0].name).toBe("Home");
  });
  test("the Claude Code hook needs the secret, and with no phone open it gets no answer", async () => {
    const hook = (token: string) =>
      fetch(`${base}/api/claude/hook`, { method: "POST", headers: { "content-type": "application/json", "x-oldeck-token": token }, body: JSON.stringify({ tool_name: "Bash", tool_input: { command: "ls" } }) });
    expect((await hook("guess")).status).toBe(403);
    expect(await (await hook("secret")).json()).toEqual({ decision: null });
  });
  test("the Spotify setup page takes a Client ID only from its own form", async () => {
    expect(await (await fetch(`${base}/spotify`)).text()).toContain("127.0.0.1");
    const post = (origin?: string) =>
      fetch(`${base}/spotify/client`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", ...(origin ? { origin } : {}) }, body: "clientId=0123456789abcdef0123456789abcdef" });
    expect((await post()).status).toBe(403);
    expect((await post("http://evil.example")).status).toBe(403);
    expect((await post(base)).status).toBe(303);
    expect(await (await fetch(`${base}/spotify`)).text()).toContain("Conectar con Spotify");
  });
  test("a phone cookie is HttpOnly and same-site only, so pages can't read or send it", async () => {
    const p = pairing.pin;
    const r = await fetch(`${base}/api/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: p }) });
    const set = r.headers.get("set-cookie")!;
    expect(set).toContain("HttpOnly");
    expect(set).toContain("SameSite=Strict");
  });
  test("pairing only takes JSON by POST", async () => {
    expect((await fetch(`${base}/api/pair`)).status).toBe(405);
    expect((await fetch(`${base}/api/pair`, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ pin: pairing.pin }) })).status).toBe(415);
  });
  test("a made-up token, or none, can't open the socket or read anything", async () => {
    const fake = { cookie: `${COOKIE}=${"a".repeat(64)}` };
    expect((await fetch(`${base}/api/layout`.replace("localhost", "127.0.0.1"), { headers: fake })).status).toBe(200); // loopback: the PC editor
    expect((await fetch(`${base}/api/media/art`, { headers: fake })).status).toBe(401);
    expect((await fetch(`${base}/ws`, { headers: { ...fake, upgrade: "websocket", connection: "upgrade", "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==", "sec-websocket-version": "13" } })).status).toBe(401);
  });
  test("another site can't open the socket, even with the phone's cookie", async () => {
    const r = await fetch(`${base}/api/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: pairing.pin }) });
    const cookie = r.headers.get("set-cookie")!.split(";")[0]!;
    const upgrade = (origin: string) =>
      fetch(`${base}/ws`, { headers: { cookie, origin, upgrade: "websocket", connection: "upgrade", "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==", "sec-websocket-version": "13" } });
    expect((await upgrade("http://evil.example")).status).toBe(403);
    expect((await upgrade(base)).status).toBe(101); // the panel itself still connects
  });
  const lan = lanAddresses()[0];
  test.skipIf(!lan)("from another device on the Wi-Fi, PC-only pages and unpaired calls are refused", async () => {
    const other = `http://${lan}:${server.port}`;
    expect((await fetch(`${other}/pair`)).status).toBe(403); // the PIN stays on the PC
    expect((await fetch(`${other}/edit`)).status).toBe(403);
    expect((await fetch(`${other}/spotify`)).status).toBe(403);
    expect((await fetch(`${other}/api/layout`)).status).toBe(401);
    expect((await fetch(`${other}/api/layout`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(defaultLayout(true)) })).status).toBe(401);
    const hook = await fetch(`${other}/api/claude/hook`, { method: "POST", headers: { "content-type": "application/json", "x-oldeck-token": "secret" }, body: "{}" });
    expect(hook.status).toBe(403); // the right secret, but not from this PC
  });
  test("ten wrong PINs pause pairing, and the PC page says so", async () => {
    const pin = (p: string) => fetch(`${base}/api/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: p }) });
    for (let i = 0; i < MAX_TRIES; i++) expect((await pin(pairing.pin === "000000" ? "111111" : "000000")).status).toBe(401);
    const locked = await pin(pairing.pin);
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBe(LOCK_MIN / 1000);
    expect(await (await fetch(`${base}/pair`)).text()).toContain("emparejar está en pausa");
    const later = Date.now() + LOCK_MIN;
    pairing.now = () => later;
    expect((await pin(pairing.pin)).status).toBe(200);
    pairing.now = () => Date.now();
  });
  test("/pair is for the computer only", async () => {
    // fetch from this process is loopback, so the page renders and carries the PIN
    const page = await (await fetch(`${base}/pair`)).text();
    expect(page).toContain(pairing.pin);
    expect(page).toContain("se conectó ahora mismo"); // the phone paired in the test above
  });
});

describe("editor ops", () => {
  // the Web page with only two keys: room to move things around
  const full = defaultLayout(true);
  const key = (id: string, col: number) => ({ id, kind: "key", col, row: 3, label: id, icon: "world", category: "app", action: { type: "open", target: `https://${id}.com` } });
  const l = { ...full, pages: full.pages.map((p) => (p.id === "web" ? { ...p, items: [key("github", 1), key("gmail", 2)] } : p)) } as typeof full;
  const web = l.pages.findIndex((p) => p.id === "web");
  test("moves only into free cells inside the grid", () => {
    expect(place(l, 0, "claude", { col: 1, row: 1, w: 1, h: 1 })).toBeNull(); // the clock is there
    expect(place(l, 0, "claude", { col: 9, row: 1, w: 1, h: 1 })).toBeNull();
    const moved = place(l, web, "github", { col: 5, row: 2, w: 2, h: 1 })!;
    expect(moved.pages[web]!.items.find((i) => i.id === "github")).toMatchObject({ col: 5, row: 2, w: 2 });
    const dragged = place(l, web, "gmail", { col: 6, row: 3, w: 1, h: 1, ok: true } as any)!; // the drag ghost carries extra fields
    expect(dragged.pages[web]!.items.find((i) => i.id === "gmail")).not.toHaveProperty("ok");
    expect(validateLayout(moved)).toEqual([]);
  });
  test("adds keys with fresh ids and keeps the grid big enough", () => {
    const r = addKey(l, web, 8, 3, "Nueva")!;
    expect(r.id).toBe("key-1");
    expect(validateLayout(r.layout)).toEqual([]);
    expect(addKey(l, 0, 1, 1, "x")).toBeNull();
    expect(minGrid(l)).toEqual({ cols: 8, rows: 3 });
    expect(removePage({ ...l, pages: [l.pages[0]!] }, 0).pages).toHaveLength(1); // never removes the last page
  });
});

describe("context and security", () => {
  test("locks only after the last phone has been gone long enough", async () => {
    let locks = 0;
    const away = createAwayLock(async () => void locks++, () => 30);
    away.connected();
    away.connected();
    away.disconnected();
    await Bun.sleep(50);
    expect(locks).toBe(0); // one phone still there
    away.disconnected();
    away.connected(); // came back in time
    await Bun.sleep(50);
    expect(locks).toBe(0);
    away.disconnected();
    await Bun.sleep(50);
    expect(locks).toBe(1);
    const never = createAwayLock(async () => void locks++, () => 0);
    never.connected();
    never.disconnected();
    await Bun.sleep(10);
    expect(locks).toBe(1);
  });
  test("names the apps behind the microphone and camera registry keys", () => {
    expect(consentApp("C:#Program Files#Zoom#bin#Zoom.exe")).toBe("Zoom");
    expect(consentApp("MSTeams_8wekyb3d8bbwe")).toBe("MSTeams");
  });
  test("page apps must be lowercase process names", () => {
    const l = defaultLayout(true);
    l.pages[0]!.apps = ["Code"];
    expect(validateLayout(l)[0]).toContain("apps");
    l.pages[0]!.apps = ["code", "windowsterminal"];
    expect(validateLayout(l)).toEqual([]);
  });
});

describe("claude code", () => {
  const bash = { session_id: "s", cwd: "C:/code/oldeck", tool_name: "Bash", tool_input: { command: "rm -rf dist", description: "Remove dist" } };
  const question = {
    tool_name: "AskUserQuestion",
    tool_input: { questions: [{ question: "Which?", header: "Pick", multiSelect: false, options: [{ label: "A" }, { label: "B" }] }] },
  };
  test("a phone answers a permission prompt, and only once", async () => {
    let shown: unknown[] = [];
    const asks = createAsks((l) => (shown = l), "Denied", 1000);
    const waiting = asks.wait(bash);
    expect(shown).toMatchObject([{ project: "oldeck", tool: "Bash", detail: "Bash · Remove dist" }]);
    const id = (shown[0] as any).id;
    expect(asks.answer(id, { behavior: "maybe" })).toBeFalse();
    expect(asks.answer(id, { behavior: "deny" })).toBeTrue();
    expect(await waiting).toEqual({ behavior: "deny", message: "Denied" });
    expect(asks.answer(id, { behavior: "allow" })).toBeFalse();
    expect(shown).toEqual([]);
  });
  test("questions need one of their own options, and the PC can take over", async () => {
    let shown: any[] = [];
    const asks = createAsks((l) => (shown = l), "Denied", 1000);
    const q = asks.wait(question);
    expect(asks.answer(shown[0].id, { behavior: "allow", answers: { "Which?": ["C"] } })).toBeFalse();
    expect(asks.answer(shown[0].id, { behavior: "allow", answers: { "Which?": ["A", "B"] } })).toBeFalse(); // single choice
    expect(asks.answer(shown[0].id, { behavior: "allow", answers: { "Which?": ["B"] } })).toBeTrue();
    expect(await q).toEqual({ behavior: "allow", updatedInput: { ...question.tool_input, answers: { "Which?": "B" } } });
    const pc = asks.wait(bash);
    asks.answer(shown[0].id, { behavior: "pc" });
    expect(await pc).toBeNull();
    expect(await createAsks(() => {}, "x", 20).wait(bash)).toBeNull(); // nobody answered
  });
  test("a prompt answered on the PC leaves the phone", async () => {
    const use = (id: string, input: object) => JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id, name: "Bash", input }] } });
    const result = (id: string) => JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content: "ok" }] } });
    const input = bash.tool_input;
    // the newest unanswered call with the same input, keys in any order; an old identical one that was answered doesn't count
    expect(callIn([use("old", input), result("old")], "Bash", input, null)).toEqual({ id: null, answered: false });
    expect(callIn([use("old", input), result("old"), '{"cut', use("t1", { description: input.description, command: input.command })], "Bash", input, null)).toEqual({ id: "t1", answered: false });
    expect(callIn([use("t1", input), result("t1")], "Bash", input, "t1")).toEqual({ id: "t1", answered: true });
    expect(callIn([use("t2", { command: "ls" })], "Bash", input, null).id).toBeNull();

    let lines = [use("t1", input)];
    let shown: unknown[] = [];
    const asks = createAsks((l) => (shown = l), "Denied", 10_000, async () => lines);
    const waiting = asks.wait({ ...bash, transcript_path: "x.jsonl" });
    await asks.sweep();
    expect(shown).toHaveLength(1); // still waiting
    lines = [...lines, result("t1")];
    await asks.sweep();
    expect(await waiting).toBeNull();
    expect(shown).toEqual([]);
    // Claude stopped in that session: anything it asked there is settled
    const other = asks.wait({ ...bash, session_id: "s1" });
    asks.endSession("s1");
    expect(await other).toBeNull();
    expect(await transcriptTail("C:/Windows/win.ini")).toBeNull(); // only Claude's own transcripts
  });
  test("installs and removes only its own hook", () => {
    const mine = { type: "command", command: "bun", args: ["C:/x/src/agent/claude-hook.ts"] };
    const other = { matcher: "Bash", hooks: [{ type: "command", command: "audit.sh" }] };
    const on = withHook({ model: "opus", hooks: { PermissionRequest: [other] } }, true);
    expect(on.model).toBe("opus");
    expect(on.hooks.PermissionRequest).toHaveLength(2);
    expect(on.hooks.Stop).toHaveLength(1);
    expect(on.hooks.Stop[0].hooks[0].args[0]).toEndWith("claude-hook.ts");
    expect(withHook(withHook(on, true), true).hooks.PermissionRequest).toHaveLength(2); // never twice
    expect(withHook(withHook(on, true), true).hooks.Stop).toHaveLength(1);
    expect(withHook(on, false)).toEqual({ model: "opus", hooks: { PermissionRequest: [other] } });
    expect(withHook({ hooks: { PermissionRequest: [{ matcher: "*", hooks: [mine] }], Stop: [{ hooks: [mine] }] } }, false)).toEqual({});
  });
  test("no \"Claude finished\" while Claude or its terminal is in front", () => {
    expect(lookingAtClaude("Claude")).toBe(true);
    expect(lookingAtClaude("WindowsTerminal")).toBe(true);
    expect(lookingAtClaude("chrome")).toBe(false);
    expect(lookingAtClaude(null)).toBe(false);
  });
  test("usage falls into 5-hour windows that start on the hour", () => {
    const h = 3_600_000;
    const at = (hours: number, tokens = 10) => ({ t: Date.UTC(2026, 0, 1) + hours * h, tokens });
    // 9:30 opens 9:00-14:00; 15:10 opens 15:00-20:00
    const u = usageFrom([at(9.5), at(13), at(15.2, 5), at(16, 7)], Date.UTC(2026, 0, 1) + 17 * h);
    expect(u.block).toEqual({ start: Date.UTC(2026, 0, 1) + 15 * h, resetAt: Date.UTC(2026, 0, 1) + 20 * h, tokens: 12, messages: 2 });
    expect(u.week).toEqual({ tokens: 32, messages: 4 });
    expect(usageFrom([at(9.5)], Date.UTC(2026, 0, 1) + 15 * h).block).toBeNull();
  });
  test("reads a transcript as a chat and names it", () => {
    const lines = [
      { type: "user", uuid: "u1", cwd: "C:/code/oldeck", message: { content: "<command-name>/review</command-name>" } },
      { type: "user", uuid: "u2", message: { content: "arregla el bug" } },
      { type: "user", uuid: "u3", isMeta: true, message: { content: [{ type: "text", text: "skill text" }] } },
      { type: "assistant", uuid: "a1", message: { content: [{ type: "thinking" }, { type: "text", text: "Listo." }, { type: "tool_use", name: "Bash", input: { command: "bun test" } }] } },
      { type: "user", uuid: "u4", message: { content: [{ type: "tool_result", content: "ok" }] } },
      { type: "custom-title", customTitle: "Bug del panel" },
    ].map((o) => JSON.stringify(o));
    expect(chatFrom(lines).map((l) => [l.role, l.text])).toEqual([["user", "/review"], ["user", "arregla el bug"], ["assistant", "Listo."], ["tool", "Bash · bun test"]]);
    expect(describeSession(lines, [])).toEqual({ title: "Bug del panel", project: "oldeck", app: "", decision: null, last: 0 });
    // ordered by the last message: the Claude app rewrites old transcripts, so the file date lies
    expect(describeSession([JSON.stringify({ type: "user", timestamp: "2026-10-01T10:00:00Z", message: { content: "hola" } }), JSON.stringify({ type: "last-prompt", timestamp: "2026-12-05T10:00:00Z" })], []).last).toBe(Date.parse("2026-10-01T10:00:00Z"));
    expect(describeSession(lines.slice(1, 2), []).title).toBe("arregla el bug");
  });
  test("the desktop app's closing question waits until you answer it", () => {
    const wrap = { type: "assistant", entrypoint: "claude-desktop", timestamp: "2026-12-05T20:00:00.000Z", message: { content: [{ type: "tool_use", id: "w1", name: "mcp__ccd_turn__wrap_up", input: { recap: "r", ask: "¿Lo aplico?", actions: [{ label: "Sí" }, { action: "commit" }] } }] } };
    const result = { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "w1", content: "ok" }] } };
    const reply = { type: "user", message: { content: "Sí" } };
    const asked = describeSession([wrap, result].map((o) => JSON.stringify(o)), []);
    expect(asked.app).toBe("claude-desktop");
    // wrap_up's own result is not an answer: only what you say is
    expect(asked.decision).toEqual({ id: "w1", ask: "¿Lo aplico?", options: ["Sí", "commit"], at: Date.parse("2026-12-05T20:00:00.000Z") });
    expect(describeSession([wrap, result, reply].map((o) => JSON.stringify(o)), []).decision).toBeNull();
  });
  test("a question with options waits until it has its answer", () => {
    const q = (n: number) => ({ question: `¿Pregunta ${n}?`, header: "h", multiSelect: false, options: [{ label: "A", description: "" }, { label: "B", description: "" }] });
    const ask = { type: "assistant", timestamp: "2026-12-05T20:00:00.000Z", message: { content: [{ type: "tool_use", id: "q1", name: "AskUserQuestion", input: { questions: [q(1), q(2)] } }] } };
    const other = { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "zz", content: "ok" }] } };
    const answered = { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "q1", content: "Your questions have been answered" }] } };
    expect(describeSession([ask, other].map((o) => JSON.stringify(o)), []).decision).toEqual({ id: "q1", ask: "¿Pregunta 1? (+1)", options: ["A", "B"], at: Date.parse("2026-12-05T20:00:00.000Z") });
    expect(describeSession([ask, answered].map((o) => JSON.stringify(o)), []).decision).toBeNull();
  });
});

describe("spotify", () => {
  test("phone commands are checked field by field", () => {
    expect(parseAction({ action: "next" })).toEqual({ action: "next" });
    expect(parseAction({ action: "repeat", mode: "track" })).toEqual({ action: "repeat", mode: "track" });
    expect(parseAction({ action: "repeat", mode: "all" })).toBeNull();
    expect(parseAction({ action: "playContext", uri: "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M" })).toMatchObject({ action: "playContext" });
    expect(parseAction({ action: "playContext", uri: "spotify:user:x" })).toBeNull();
    expect(parseAction({ action: "skip", count: 50 })).toBeNull();
    expect(parseAction({ action: "addToPlaylist", playlist: "../me" })).toBeNull();
  });
  test("reads synced lyrics", () => {
    expect(parseLrc("[ar: x]\n[00:01.50] Hola\n[01:02.00][00:30.25] Otra vez\n[00:40.00]")).toEqual([
      { t: 1500, text: "Hola" },
      { t: 30250, text: "Otra vez" },
      { t: 40000, text: "" },
      { t: 62000, text: "Otra vez" },
    ]);
  });
});

describe("discord", () => {
  test("soundboard: only usable sounds, with their server name", () => {
    const raw = [
      { name: "Hi", sound_id: "1200656054309097633", guild_id: "567209764853907466", available: true },
      { name: "quack", sound_id: "1", guild_id: "0", available: true },
      { name: "Ducky", sound_id: "1230286007060926525", guild_id: "0", available: true },
      { name: "Locked", sound_id: "1350313818819006484", guild_id: "567209764853907466", available: false },
      { name: "Bad", sound_id: "1399579607329411206", guild_id: "x" },
      { name: "Worse", sound_id: "1; drop", guild_id: "0" },
    ];
    expect(soundsFrom(raw, [{ id: "567209764853907466", name: "Blitz" }])).toEqual([
      { id: "1200656054309097633", guild: "567209764853907466", server: "Blitz", name: "Hi" },
      { id: "1", guild: "0", server: "", name: "quack" },
      { id: "1230286007060926525", guild: "0", server: "", name: "Ducky" },
    ]);
    expect(soundsFrom(null, [])).toEqual([]);
  });
  test("pipe frames survive being split and joined", () => {
    const both = Buffer.concat([encodeFrame(1, { a: 1 }), encodeFrame(3, { b: "ñ" })]);
    const first = decodeFrames(both.subarray(0, 20));
    expect(first.frames).toEqual([{ op: 1, data: { a: 1 } }]);
    const rest = decodeFrames(Buffer.concat([first.rest, both.subarray(20)]));
    expect(rest.frames).toEqual([{ op: 3, data: { b: "ñ" } }]);
    expect(rest.rest.length).toBe(0);
  });
  test("a site's icon: vector first, then the touch icon, then the biggest, then favicon.ico", () => {
    const html = `<link rel="icon" href="/16.png" sizes="16x16"><link rel="shortcut icon" href="/64.png" sizes="64x64">
      <link rel="apple-touch-icon" href="https://cdn.x.com/touch.png"><link rel="stylesheet" href="/a.css"><link rel="icon" type="image/svg+xml" href="logo.svg?a=1&amp;b=2">`;
    expect(iconLinks(html, "https://x.com/app/")).toEqual(["https://x.com/app/logo.svg?a=1&b=2", "https://cdn.x.com/touch.png", "https://x.com/64.png", "https://x.com/16.png", "https://x.com/apple-touch-icon.png", "https://x.com/favicon.ico"]);
    expect(iconLinks("", "https://x.com/a")).toEqual(["https://x.com/apple-touch-icon.png", "https://x.com/favicon.ico"]);
  });
  test("the browser page: tab titles without the browser's name, and only its own shortcuts", async () => {
    expect(tabTitle("Inicio - YouTube - Google Chrome")).toBe("Inicio - YouTube");
    expect(tabTitle("Bandeja de entrada — Mozilla Firefox")).toBe("Bandeja de entrada");
    expect(tabTitle("Nueva pestaña - Personal - Microsoft​ Edge")).toBe("Nueva pestaña - Personal");
    expect(tabTitle("Notas de Google Chrome")).toBe("Notas de Google Chrome");
    expect(tabName("Uso de memoria de Wikipedia: 39,2 MB")).toBe("Wikipedia");
    expect(tabName("tira luz - Temu Colombia: reproducción de audio")).toBe("tira luz - Temu Colombia");
    expect(tabName("Vídeo: cómo hacer pan")).toBe("Vídeo: cómo hacer pan");
    // each tab with its site (from the history, by title) and whether it plays sound
    const hosts = hostsByTitle([
      { title: "Wikipedia", url: "https://es.wikipedia.org/" },
      { title: "Wikipedia", url: "https://old.example/" }, // older visit: the newest wins
      { title: "oldeck", url: "http://192.168.20.25:7420/" }, // the panel itself is no site
      { title: "", url: "https://x.com/" },
    ]);
    expect([...hosts]).toEqual([["Wikipedia", "es.wikipedia.org"]]);
    const raw = { id: "42.1", app: "chrome", win: 1 };
    expect(toTab({ ...raw, name: "Uso de memoria de Wikipedia: 39,2 MB", window: "", active: false }, hosts)).toEqual({ ...raw, title: "Wikipedia", active: false, audio: false, host: "es.wikipedia.org" });
    expect(toTab({ ...raw, name: "Lofi: reproducción de audio", window: "Lofi - YouTube - Google Chrome", active: true }, hosts)).toEqual({ ...raw, title: "Lofi - YouTube", active: true, audio: true });
    const did: string[] = [];
    const live = { browser: async (a: string) => void did.push(a), refresh: async () => {} };
    expect(await runCommand({ live } as any, { type: "browser", action: "close" })).toEqual({ ok: true });
    expect(await runCommand({ live } as any, { type: "browser", action: "ctrl+alt+del" })).toEqual({ ok: false, error: "bad-request" });
    expect(did).toEqual(["close"]);
  });

  test("tabs and most visited: a tab by its id, and only sites from your own list", async () => {
    const did: string[] = [];
    const live = {
      tab: async (id: string, op: string) => (did.push(`${op}:${id}`), id !== "42.1.9"),
      sites: async () => [{ host: "x.com", visits: 3 }],
      refresh: async () => {},
    };
    const run = async (a: any) => void did.push(`open:${a.target}`);
    const o = { live, run } as any;
    expect(await runCommand(o, { type: "browser.tab", id: "42.67532.4.0.0.655", op: "close" })).toEqual({ ok: true });
    expect(await runCommand(o, { type: "browser.tab", id: "42.1.9", op: "select" })).toEqual({ ok: false, error: "no-tab" });
    expect(await runCommand(o, { type: "browser.tab", id: "../x", op: "select" })).toEqual({ ok: false, error: "bad-request" });
    expect(await runCommand(o, { type: "browser.tab", id: "42.1.9", op: "kill" })).toEqual({ ok: false, error: "bad-request" });
    expect(await runCommand(o, { type: "browser.site", host: "x.com" })).toEqual({ ok: true });
    expect(await runCommand(o, { type: "browser.site", host: "evil.example" })).toEqual({ ok: false, error: "no-site" });
    expect(await runCommand(o, { type: "browser.site", host: "a.com\" calc" })).toEqual({ ok: false, error: "bad-request" });
    expect(did).toEqual(["close:42.67532.4.0.0.655", "select:42.1.9", "open:https://x.com/"]);
    // by host, local addresses and non-web schemes left out
    const rows = [
      { url: "https://www.youtube.com/watch?v=1", n: 2 },
      { url: "https://www.youtube.com/", n: 3 },
      { url: "https://x.com/home", n: 4 },
      { url: "http://localhost:7420/", n: 50 },
      { url: "http://192.168.1.1/", n: 40 },
      { url: "chrome://settings/", n: 30 },
      { url: "file:///C:/a.pdf", n: 30 },
    ];
    expect(rankSites(rows)).toEqual([
      { host: "www.youtube.com", visits: 5 },
      { host: "x.com", visits: 4 },
    ]);
    expect(rankSites(rows, 1)).toHaveLength(1);
  });
  test("\"conéctame a Blitz\" finds the server and the channel with people", () => {
    const guilds = [{ name: "Blitz AD" }, { name: "Blitz" }, { name: "Música Ñandú" }];
    expect(findGuild(guilds, "blitz")?.name).toBe("Blitz"); // the exact name first
    expect(findGuild(guilds, "blitz ad")?.name).toBe("Blitz AD");
    expect(findGuild(guilds, "musica nandu")?.name).toBe("Música Ñandú");
    expect(findGuild(guilds, "  ")).toBeNull();
    expect(findGuild(guilds, "valorant")).toBeNull();
    expect(pickVoiceChannel([{ name: "General", people: 0 }, { name: "Ranked", people: 3 }, { name: "AFK", people: 1 }])?.name).toBe("Ranked");
    expect(pickVoiceChannel([{ name: "General", people: 0 }, { name: "Otro", people: 0 }])?.name).toBe("General");
    expect(pickVoiceChannel([])).toBeNull();
  });
  test("a voice state becomes a call member", () => {
    const m = memberFrom({ nick: "", user: { id: "80351110224678912", username: "nelly", global_name: "Nelly", avatar: "abc" }, voice_state: { self_mute: true, deaf: false } });
    expect(m).toEqual({ id: "80351110224678912", name: "Nelly", avatar: "https://cdn.discordapp.com/avatars/80351110224678912/abc.png?size=64", speaking: false, mute: true, deaf: false });
    expect(memberFrom({ user: { id: "80351110224678912", username: "x" } }).avatar).toMatch(/embed\/avatars\/\d\.png$/);
    expect(isDiscordId("80351110224678912") && !isDiscordId("80351110224678912&x")).toBe(true);
  });
});

describe("monitor", () => {
  test("CPU use and network speed come from two readings", () => {
    // [idle, kernel (includes idle), user, RAM total, RAM free, uptime ms, rx, tx]
    const a = [1000, 2000, 500, 16e9, 4e9, 10_000, 1_000, 500];
    const b = [1600, 3000, 1000, 16e9, 4e9, 12_000, 3_001_000, 1_000_500];
    expect(systemFrom(null, a)).toMatchObject({ cpu: 0, net: { down: 0, up: 0 } });
    // busy = 1000 kernel + 500 user, idle 600 → 60 % busy
    expect(systemFrom(a, b)).toEqual({ cpu: 0.6, ram: { used: 12e9, total: 16e9 }, net: { down: 1_500_000, up: 500_000 }, uptime: 12 });
  });
  test("reads the CPU package temperature from LibreHardwareMonitor's tree", () => {
    const tree = { Text: "Sensor", Children: [{ Text: "mini-ies", Children: [{ Text: "Intel Core 5 210H", Children: [
      { Text: "Temperatures", Children: [{ Text: "Core #1", Value: "51,0 °C" }, { Text: "CPU Package", Value: "57,5 °C" }] },
      { Text: "Load", Children: [{ Text: "CPU Total", Value: "12,0 %" }] },
    ] }] }] };
    expect(cpuTempFrom(tree)).toBe(57.5);
    expect(cpuTempFrom({ Text: "Sensor", Children: [] })).toBeNull();
  });
  test("reads the GPU's temperature, load and video memory from nvidia-smi", () => {
    expect(gpuFrom("56, 12, 1210, 8151")).toEqual({ temp: 56, load: 12, mem: { used: 1210 * 1024 ** 2, total: 8151 * 1024 ** 2 } });
    expect(gpuFrom("56, 12, [N/A], [N/A]")).toEqual({ temp: 56, load: 12, mem: null });
    expect(gpuFrom("")).toBeNull();
  });
});

describe("network", () => {
  test("latency, jitter and loss over the last minute", () => {
    const s = statsFrom("1.1.1.1", [10, 20, null, 30]);
    expect(s).toMatchObject({ last: 30, avg: 20, jitter: 10, loss: 0.25 });
    expect(statsFrom("x", [null])).toMatchObject({ last: null, avg: null, jitter: null, loss: 1 });
  });
  test("reads the Wi-Fi from netsh in any language", () => {
    const es = ["    Nombre  : Wi-Fi", "    BSSID   : aa:bb", "    SSID    : Casa 5G", "    Banda   : 5 GHz", "    Velocidad de recepción (Mbps)   : 650", "    Señal   : 95% "].join(String.fromCharCode(13, 10));
    expect(wifiFrom(es)).toEqual({ ssid: "Casa 5G", signal: 95, band: "5 GHz", rate: 650 });
    expect(wifiFrom("There is no wireless interface on the system.")).toBeNull();
  });
});

describe("storage", () => {
  test("drive speeds come from two reads", () => {
    const a = { at: 1000, drives: [{ name: "C:", label: "OS", removable: false, total: 100, free: 40, read: 1000, written: 500 }], bin: [0, 0] };
    const b = { ...a, at: 3000, drives: [{ ...a.drives[0]!, read: 5000, written: 500 }], bin: [2048, 3] };
    expect(storageFrom(null, a).drives[0]).toMatchObject({ read: 0, write: 0 });
    expect(storageFrom(a, b)).toEqual({ drives: [{ name: "C:", label: "OS", removable: false, total: 100, free: 40, read: 2000, write: 0 }], bin: { bytes: 2048, items: 3 } });
    expect(storageFrom(a, { ...b, drives: [{ ...b.drives[0]!, read: -1 }] }).drives[0]!.read).toBe(-1);
  });
});

describe("steam", () => {
  test("reads Valve's key-value files", () => {
    const v = parseVdf(String.raw`"libraryfolders" { "0" { "path"  "C:\\Program Files (x86)\\Steam" } }`);
    expect(v.libraryfolders["0"].path).toBe("C:/Program Files (x86)/Steam".replaceAll("/", String.fromCharCode(92)));
  });
  test("only games with work left are downloads", () => {
    const m = (flags: number) => ({ AppState: { appid: "730", name: "CS2", StateFlags: String(flags), BytesDownloaded: "50", BytesToDownload: "200" } });
    expect(downloadFrom(m(4))).toBeNull();
    expect(downloadFrom(m(1026))).toMatchObject({ appid: "730", done: 50, total: 200, active: true });
    expect(downloadFrom(m(6))).toMatchObject({ active: false });
  });
  test("online friends, the ones playing first", () => {
    const f = friendsFrom([
      { steamid: "1", personaname: "Zoe", personastate: 1 },
      { steamid: "2", personaname: "Ana", personastate: 0 },
      { steamid: "3", personaname: "Bea", personastate: 3, gameextrainfo: "Rocket League" },
    ]);
    expect(f.map((x) => [x.name, x.state, x.game])).toEqual([["Bea", "away", "Rocket League"], ["Zoe", "online", ""]]);
  });
  test("a volume widget can follow one app", () => {
    const l = defaultLayout(true);
    expect(l.pages.find((p) => p.id === "spotify")!.items.find((i) => i.id === "sp-mixer")!.app).toBe("spotify");
    l.pages[0]!.items[0]!.app = "Spotify.exe";
    expect(validateLayout(l).join()).toContain("app must be");
  });
});

describe("league of legends", () => {
  test("reads OP.GG's text answers", () => {
    const text = ["class A: name,data", "class D: wins,list", "", 'A("Twisted Fate",D(0.51,[D(1,null),D(-2,[\"x\",true])]))'].join(String.fromCharCode(10));
    expect(parseOpgg(text)).toEqual({ name: "Twisted Fate", data: { wins: 0.51, list: [{ wins: 1, list: null }, { wins: -2, list: ["x", true] }] } });
  });
  test("a live match: my team, lane rival and dragon timer", () => {
    const g = gameFrom({
      activePlayer: { riotId: "Willy#LAN", currentGold: 1234.5 },
      allPlayers: [
        { riotId: "Willy#LAN", team: "CHAOS", rawChampionName: "game_character_displayname_Ahri", position: "MIDDLE", level: 6, scores: { kills: 2, deaths: 1, assists: 3, creepScore: 80 }, items: [{ itemID: 1056, slot: 0 }] },
        { riotId: "Zed#1", team: "ORDER", rawChampionName: "game_character_displayname_Zed", position: "MIDDLE", scores: {}, items: [] },
      ],
      events: { Events: [{ EventName: "DragonKill", EventTime: 400 }] },
      gameData: { gameTime: 500.7 },
    });
    expect(g).toMatchObject({ time: 500, gold: 1234, dragon: 200, baron: null });
    expect(g.allies[0]).toMatchObject({ key: "Ahri", name: "Willy", position: "mid", kills: 2, cs: 80, items: [1056], me: true });
    expect(g.enemies[0]).toMatchObject({ key: "Zed", position: "mid", me: false });
  });
  test("champion select follows role swaps", () => {
    const keys: Record<number, string> = { 103: "Ahri", 238: "Zed" };
    const s = selectFrom(
      { localPlayerCellId: 2, timer: { adjustedTimeLeftInPhase: 25_400 }, myTeam: [{ cellId: 1, championId: 0, assignedPosition: "top" }, { cellId: 2, championId: 0, championPickIntent: 103, assignedPosition: "utility" }], theirTeam: [{ cellId: 5, championId: 238 }] },
      (id) => keys[id] ?? "",
    );
    expect(s).toMatchObject({ champion: "Ahri", position: "support", timeLeft: 25 });
    expect(s.enemies[0]!.key).toBe("Zed");
  });
  test("the loading screen reads both teams and finds you on either side", () => {
    const keys: Record<number, string> = { 103: "Ahri", 238: "Zed", 1: "Annie" };
    const g = { gameData: { teamOne: [{ puuid: "x", championId: 238, selectedPosition: "MIDDLE" }], teamTwo: [{ puuid: "me", championId: 103, selectedPosition: "MIDDLE" }, { puuid: "y", championId: 1, selectedPosition: "UTILITY" }] } };
    const l = loadingFrom(g, "me", (id) => keys[id] ?? "");
    expect(l).toMatchObject({ champion: "Ahri", position: "mid", timeLeft: 0 });
    expect(l.allies.map((p) => p.key)).toEqual(["Ahri", "Annie"]);
    expect(l.enemies[0]).toMatchObject({ key: "Zed", position: "mid", me: false });
  });
});

describe("my league stats", () => {
  // 20 games, 30 min each, OP.GG's season totals
  const totals = { play: 20, win: 13, lose: 7, game_length_second: 36_000, kill: 100, death: 140, assist: 160, minion_kill: 2_800, neutral_minion_kill: 200, damage_dealt_to_champions: 360_000, vision_wards_bought_in_game: 10 };
  test("season totals become per-game numbers", () => {
    expect(myChampionFrom(totals)).toEqual({ games: 20, winRate: 0.65, kills: 5, deaths: 7, assists: 8, kda: 1.86, csPerMin: 5, damagePerMin: 600, controlWards: 0.5 });
  });
  test("advice follows the numbers and the role", () => {
    const me = myChampionFrom(totals);
    expect(adviceFrom(me, "mid", 0.5).map((a) => a.code)).toEqual(["comfort", "deaths", "cs"]);
    expect(adviceFrom(me, "support", 0.75).map((a) => a.code)).toEqual(["struggling", "deaths", "wards"]);
    expect(adviceFrom(null, "mid", 0.5)).toEqual([{ code: "few", value: 0 }]);
    expect(adviceFrom({ ...me, games: 3 }, "mid", 0.5)).toEqual([{ code: "few", value: 3 }]);
  });
  test("the client's server becomes OP.GG's region", () => {
    expect(opggRegion("LA1")).toBe("LAN");
    expect(opggRegion("euw1")).toBe("EUW");
    expect(opggRegion("XX9")).toBeNull();
  });
});

describe("PC studio templates and library", () => {
  const names = Object.fromEntries(WIDGETS.map((w) => [w, w])) as any;
  test("every template becomes a valid page with all its items", () => {
    for (const spanish of [true, false])
      for (const tpl of templates(spanish)) {
        const l = addTemplatePage(defaultLayout(spanish), tpl.name, tpl.icon, tpl.items);
        expect(validateLayout(l)).toEqual([]);
        expect(l.pages.at(-1)!.items.length).toBe(tpl.items.length);
      }
  });
  test("every library item is valid on an empty page", () => {
    for (const it of library(true, names)) {
      const l = { version: 1 as const, cols: 8, rows: 3, pages: [{ id: "p", name: "P", items: [] }] };
      const at = firstFree(l, 0, it.w ?? 1, it.h ?? 1)!;
      const r = addItem(l, 0, it, at.col, at.row)!;
      expect(validateLayout(r.layout)).toEqual([]);
    }
  });
  test("a full page has no free spot", () => {
    const l = defaultLayout(true);
    expect(firstFree(l, 0, 3, 3)).toBeNull();
  });
});

describe("league coach", () => {
  const player = (o: object) => ({ key: "X", name: "x", riotId: "x#1", position: null, level: 6, kills: 0, deaths: 0, assists: 0, cs: 0, items: [], dead: false, respawn: 0, itemGold: 0, me: false, ...o });
  test("dragon, a dead rival and an item lead become alerts; only timing ones pop up", () => {
    const me = player({ key: "Veigar", me: true, position: "mid", level: 7, itemGold: 3000 });
    const rival = player({ key: "Yasuo", position: "mid", dead: true, respawn: 20, deaths: 2, itemGold: 2000 });
    const jungler = player({ key: "Vi", position: "jungle" });
    const a = alertsFrom({ time: 600, gold: 0, allies: [me], enemies: [rival, jungler], dragon: 25, baron: null }, rival);
    expect(a.map((x) => x.code)).toEqual(["dragon", "rivalDead", "ahead"]);
    expect(a[0]).toMatchObject({ id: "dragon-625-30", popup: true });
    expect(a[1]).toMatchObject({ id: "dead-Yasuo-2", seconds: 20, popup: true });
    expect(a[2]).toMatchObject({ gold: 1000, levels: 1, popup: false });
    // the same dragon a minute out is a different pop-up than at 30 s
    expect(alertsFrom({ time: 565, gold: 0, allies: [me], enemies: [], dragon: 60, baron: null }, undefined)[0]!.id).toBe("dragon-625-60");
  });
  test("a Flash you marked counts down for five minutes", () => {
    const foe = player({ key: "Yasuo" });
    const a = alertsFrom({ time: 400, gold: 0, allies: [], enemies: [foe], dragon: null, baron: null }, foe, { Yasuo: 200 });
    expect(a).toEqual([{ id: "flash-Yasuo-200", code: "flash", champ: "Yasuo", seconds: 100, popup: false }]);
  });
  test("a rival who dies a lot and skips control wards is tagged that way", () => {
    const champ = myChampionFrom({ play: 2, win: 1, game_length_second: 3600, kill: 10, death: 16, assist: 8, vision_wards_bought_in_game: 1 });
    const other = myChampionFrom({ play: 20, win: 8, game_length_second: 36_000, kill: 100, death: 140, assist: 100, vision_wards_bought_in_game: 10 });
    const overall = overallFrom([champ, other])!;
    expect(overall.games).toBe(22);
    expect(rivalTagsFrom(champ, overall, "mid").map((x) => x.code)).toEqual(["new", "wards", "deaths", "losing"]);
  });
});

test("lane lists become champion keys per role, by name, skipping off-role picks", () => {
  const champions = [{ id: 62, key: "MonkeyKing", name: "Wukong" }, { id: 64, key: "LeeSin", name: "Lee Sin" }, { id: 145, key: "Kaisa", name: "Kai'Sa" }];
  const d = { data: { positions: { jungle: [{ champion: "Wukong", role_rate: 0.6 }, { champion: "Lee Sin", role_rate: 0.9 }, { champion: "Kai'Sa", role_rate: 0.02 }], adc: [{ champion: "Kai'Sa", role_rate: 0.95 }] } } };
  const r = rolesFrom(d, champions);
  expect(r.jungle).toEqual(["MonkeyKing", "LeeSin"]);
  expect(r.adc).toEqual(["Kaisa"]);
  expect(r.top).toEqual([]);
});

describe("Alexa answers over ntfy", () => {
  const key = Buffer.alloc(32, 7);
  test("opens what the skill sealed", () => {
    expect(openVoice(sealVoice("Una API conecta dos programas.", key), key)).toEqual({ text: "Una API conecta dos programas.", open: false, detail: "", search: null, power: null, music: null, ask: null });
    expect(openVoice(sealVoice("¿Algo más?", key, Date.now(), true), key)).toEqual({ text: "¿Algo más?", open: true, detail: "", search: null, power: null, music: null, ask: null });
    expect(openVoice(sealVoice("", key), key)).toEqual({ text: "", open: false, detail: "", search: null, power: null, music: null, ask: null });
  });

  test("power orders from Alexa: only known ones, only fresh, and a shutdown can be cancelled", async () => {
    const key = Buffer.alloc(32, 7);
    expect(openVoice(sealVoice("", key, Date.now(), false, undefined, "shutdown"), key)?.power).toBe("shutdown");
    expect(openVoice(sealVoice("", key, Date.now(), false, undefined, "format c:"), key)?.power).toBeNull();
    // waited in ntfy while the PC was off: never acted on later
    expect(openVoice(sealVoice("", key, Date.now() - VOICE_MAX_AGE_MS - 1000, false, undefined, "shutdown"), key)).toBeNull();
    const did: string[] = [];
    let cancelOnPc = () => {};
    const sys = {
      shutdown: () => did.push("shutdown"), sleep: () => did.push("sleep"), hibernate: () => did.push("hibernate"),
      warn: (t: string, _b: string, onCancel: () => void) => (did.push(`warn ${t}`), (cancelOnPc = onCancel), () => did.push("closed")),
    };
    const told: (number | null)[] = [];
    const p = createPower(sys as any, 30, (at) => told.push(at));
    p.run("shutdown");
    expect(p.waiting).toBe(true);
    expect(p.shutdownAt).toBe(told[0]!); // the phones count down to it
    expect(await runCommand({ power: p } as any, { type: "shutdown.cancel" })).toEqual({ ok: true });
    expect(told.at(-1)).toBeNull();
    expect(await runCommand({ power: p } as any, { type: "shutdown.cancel" })).toEqual({ ok: false, error: "gone" });
    p.run("shutdown");
    p.run("cancel"); // by voice: the warning closes
    await Bun.sleep(60);
    expect(did).toEqual(["warn El PC se apaga en 1 minuto", "closed", "warn El PC se apaga en 1 minuto", "closed"]);
    p.run("shutdown");
    cancelOnPc(); // Cancel pressed on the PC
    await Bun.sleep(60);
    expect(p.waiting).toBe(false);
    expect(did.at(-1)).toBe("closed");
    p.run("shutdown");
    await Bun.sleep(60);
    expect(did.at(-1)).toBe("shutdown");
    const before = did.length;
    // "pasa la canción a mi celular": a valid id only; our own replies are never taken as orders
    const key2 = Buffer.alloc(32, 7);
    expect(openVoice(sealVoice("", key2, Date.now(), false, undefined, undefined, { m: "phone", q: "a1b2c3" }), key2)?.music).toEqual({ to: "phone", id: "a1b2c3" });
    expect(openVoice(sealVoice("", key2, Date.now(), false, undefined, undefined, { m: "tv", q: "a1b2c3" }), key2)?.music).toBeNull();
    expect(openVoice(sealVoice("", key2, Date.now(), false, undefined, undefined, { m: "pc", q: "../x" }), key2)?.music).toBeNull();
    expect(openVoice(sealVoice("ok", key2, Date.now(), false, undefined, undefined, { r: "a1b2c3" }), key2)).toBeNull();
    p.run("cancel"); // nothing waiting: nothing to close
    expect(did.length).toBe(before);
  });

  test("a search from Alexa: only web links, kept up to 12 h for the PC, shown escaped", () => {
    const key = Buffer.alloc(32, 7);
    const w = (c: unknown[]) => ({ p: "cuánto vale un control", r: "Unos 200 mil pesos.", s: "Resumen <b>", c });
    const urls = ["https://example.com/a b", "javascript:alert(1)", "file:///C:/Windows/system32/cmd.exe", 'http://x.co/"&calc', 42];
    const got = openVoice(sealVoice("", key, Date.now(), false, w(urls.map((u) => ({ t: "T", u, x: "x" })))), key)?.search;
    expect(got?.sources.map((s) => s.url)).toEqual(["https://example.com/a%20b", "http://x.co/%22&calc"]);
    expect(got?.answer).toBe("Unos 200 mil pesos.");
    expect(openVoice(sealVoice("", key, Date.now() - 3600_000, false, w([])), key)?.search?.question).toBe("cuánto vale un control");
    expect(openVoice(sealVoice("", key, Date.now() - SEARCH_MAX_AGE_MS - 1000, false, w([])), key)).toBeNull();
    // an answer without a search still expires after a minute; an empty search is no search
    expect(openVoice(sealVoice("hola", key, Date.now() - 3600_000, false, { c: [{ u: "notaurl" }] }), key)).toBeNull();
    expect(webLink("ms-settings:display")).toBeNull();
    const page = searchPage({ question: "<script>alert(1)</script>", answer: "a & b", summary: "", sources: [{ title: '"><img onerror=x>', url: "https://e.co/?q=%22", snippet: "s" }] });
    expect(page).not.toContain("<script>alert");
    expect(page).not.toContain("<img");
    expect(page).toContain("a &#38; b");
  });
  test("refuses another key, a changed message and an old one", () => {
    const msg = sealVoice("hola", key);
    expect(openVoice(msg, Buffer.alloc(32, 8))).toBeNull();
    const raw = Buffer.from(msg, "base64");
    raw[raw.length - 1]! ^= 1;
    expect(openVoice(raw.toString("base64"), key)).toBeNull();
    expect(openVoice(sealVoice("hola", key, Date.now() - VOICE_MAX_AGE_MS - 1000), key)).toBeNull();
    expect(openVoice("not base64 at all", key)).toBeNull();
  });
});

describe("Alexa as one more phone", () => {
  test("requests are checked field by field", () => {
    expect(alexaAskFrom({ k: "ver", q: "ab12" })).toEqual({ kind: "ver", id: "ab12" });
    expect(alexaAskFrom({ k: "ver", q: "../x" })).toBeNull();
    expect(alexaAskFrom({ k: "borrar", q: "ab12" })).toBeNull();
    expect(alexaAskFrom({ k: "hacer", q: "ab12", c: [] })).toBeNull();
    expect(alexaAskFrom({ k: "hacer", q: "ab12", c: Array(11).fill({ type: "speedtest" }) })).toBeNull();
    expect(alexaAskFrom({ k: "pedir", q: "ab12", p: "/api/pair" })).toBeNull();
    expect(alexaAskFrom({ k: "pedir", q: "ab12", p: "/api/spotify/list", a: { what: "queue", x: 5 } })).toEqual({ kind: "pedir", id: "ab12", path: "/api/spotify/list", params: { what: "queue" } });
  });

  test("it runs the phones' own commands, and refuses what a phone could not do", async () => {
    const did: unknown[] = [];
    const o: any = {
      getLayout: () => ({ pages: [{ name: "Inicio", items: [{ id: "k1", label: "Chrome", kind: "key", action: { type: "open", target: "chrome" } }, { id: "w1", label: "Reloj", kind: "widget", widget: "clock" }] }] }),
      run: async (a: unknown) => void did.push(a),
      live: { volume: async (t: unknown, c: unknown) => void did.push({ t, c }), refresh() {}, state: () => ({ master: { volume: 0.5, mute: false } }) },
      settings: () => ({ followApp: true, lockAfter: 0, theme: "oro" }),
      pcName: "PC",
    };
    const r = await alexaAnswer(o, { kind: "hacer", id: "1", cmds: [{ type: "press", itemId: "k1" }, { type: "volume", target: "master", volume: 0.3 }, { type: "volume", target: "master", volume: 9 }, { type: "format" }] });
    expect(r).toEqual([{ ok: true }, { ok: true }, { ok: false, error: "bad-request" }, { ok: false, error: "unknown-command" }]);
    expect(did).toEqual([{ type: "open", target: "chrome" }, { t: "master", c: { volume: 0.3 } }]);
    const st: any = alexaState(o);
    expect(st.botones).toEqual([{ id: "k1", pagina: "Inicio", nombre: "Chrome", hace: "abre chrome" }]);
    expect(st.estado.master.volume).toBe(0.5);
  });

  test("it opens the known folders by name, and nothing else", async () => {
    const did: unknown[] = [];
    const o: any = { run: async (a: unknown) => void did.push(a) };
    const r = await alexaAnswer(o, { kind: "hacer", id: "1", cmds: [{ type: "folder", name: "downloads" }, { type: "folder", name: "constructor" }, { type: "folder", name: "C:/Windows" }] });
    expect(r).toEqual([{ ok: true }, { ok: false, error: "bad-request" }, { ok: false, error: "bad-request" }]);
    expect(did).toEqual([{ type: "open", target: "shell:Downloads" }]);
  });

  test("the phone sees a rebuilt panel by the script index.html loads", () => {
    const html = (h: string) => `<head><script type="module" crossorigin src="/assets/index-${h}.js"></script></head>`;
    const base = "http://192.168.1.5:7420/";
    expect(newerScript(html("NEW"), "http://192.168.1.5:7420/assets/index-OLD.js", base)).toBe(true);
    expect(newerScript(html("OLD"), "http://192.168.1.5:7420/assets/index-OLD.js", base)).toBe(false);
    // where a phone looks for the PC after its address changed: every host of its networks, at the panel's port
    const hosts = scanHosts(["192.168.20.55", "192.168.20.80", "fe80::1", "10.0.0.7"], "7420");
    expect(hosts).toHaveLength(508);
    expect(hosts).toContain("192.168.20.25:7420");
    expect(hosts).toContain("10.0.0.254:7420");
    expect(hosts).not.toContain("192.168.20.0:7420");
    expect(newerScript("", "http://192.168.1.5:7420/assets/index-OLD.js", base)).toBe(false); // the PC didn't answer
  });

  test("it sends the image to the PC, the TV or both, and nothing else", async () => {
    const got: unknown[] = [];
    const o: any = { display: async (m: unknown) => void got.push(m) };
    const r = await alexaAnswer(o, { kind: "hacer", id: "1", cmds: [{ type: "display", mode: "tv" }, { type: "display", mode: "pc" }, { type: "display", mode: "constructor" }, { type: "display" }] });
    expect(r).toEqual([{ ok: true }, { ok: true }, { ok: false, error: "bad-request" }, { ok: false, error: "bad-request" }]);
    expect(got).toEqual(["tv", "pc"]);
  });

  test("it changes the screen brightness to a level or by a step, and refuses anything else", async () => {
    const got: unknown[] = [];
    const o: any = { brightness: async (b: unknown) => void got.push(b) };
    const bad = [{ level: 101 }, { level: 50, change: 10 }, { change: 0 }, { change: "20" }, { level: 2.5 }, {}];
    const r = await alexaAnswer(o, { kind: "hacer", id: "1", cmds: [{ type: "brightness", level: 70 }, { type: "brightness", change: -20 }, ...bad.map((b) => ({ type: "brightness", ...b }))] });
    expect(r).toEqual([{ ok: true }, { ok: true }, ...bad.map(() => ({ ok: false, error: "bad-request" }))]);
    expect(got).toEqual([{ level: 70 }, { change: -20 }]);
    expect(brightnessScript({ change: -20 })).toContain("CurrentBrightness + (-20)");
  });

  test("it brings up a page on the phones by its spoken name, and pins it", async () => {
    const went: unknown[] = [];
    const o: any = { getLayout: () => ({ pages: [{ id: "p1", name: "Inicio", items: [] }, { id: "p2", name: "Música", items: [] }] }), goto: (id: string, pin?: boolean) => void went.push([id, pin]) };
    const r = await alexaAnswer(o, { kind: "hacer", id: "1", cmds: [{ type: "page", page: "musica", pin: true }, { type: "page", page: "p1" }, { type: "page", page: "Juegos" }, { type: "page", page: "Inicio", pin: "sí" }, { type: "page", pin: false }, { type: "page" }, { type: "page", page: "", pin: false }, { type: "page", page: null, pin: true }] });
    expect(r).toEqual([{ ok: true }, { ok: true }, { ok: false, error: "no-page" }, { ok: false, error: "bad-request" }, { ok: true }, { ok: false, error: "no-page" }, { ok: true }, { ok: true }]);
    expect(went).toEqual([["p2", true], ["p1", undefined], [null, false], [null, false], [null, true]]);
  });

  test("it carries something to read on the panel, cut to size", () => {
    const key = Buffer.alloc(32, 2);
    expect(openVoice(sealVoice("Ahí está la letra.", key, Date.now(), false, undefined, undefined, { d: "  verso\n".repeat(400) }), key)?.detail.length).toBe(2000);
  });

  test("it answers the read-only queries a phone can make", async () => {
    const o: any = { spotify: { search: async (q: string) => [{ name: q }] } };
    expect(await alexaAnswer(o, { kind: "pedir", id: "1", path: "/api/spotify/list", params: { what: "search", q: "rick" } })).toEqual({ items: [{ name: "rick" }] });
    expect(await alexaAnswer(o, { kind: "pedir", id: "1", path: "/api/spotify/list", params: { what: "nada" } })).toEqual({ error: "bad-request" });
  });

  test("replies shrink and come back whole", () => {
    expect(compact({ art: "/x", a: null, b: "", h: [1, 2, 3, 4, 5, 6, 7], n: 0.12345 })).toEqual({ h: [3, 4, 5, 6, 7], n: 0.12 });
    const big = { list: Array.from({ length: 400 }, (_, i) => ({ i, name: "x" + Math.random() })) };
    const parts = replyParts(big);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 2900)).toBe(true);
    const key = Buffer.alloc(32, 1);
    const sealed = sealVoice("", key, Date.now(), false, undefined, undefined, { r: "ffffffffffff", i: 99, n: 99, z: parts[0] });
    expect(Buffer.byteLength(sealed)).toBeLessThanOrEqual(4096); // ntfy turns anything bigger into an attachment
    expect(JSON.parse(inflateRawSync(Buffer.from(parts.join(""), "base64")).toString())).toEqual(big);
  });
});

test("isOldeck only matches an oldeck process", () => {
  const bun = String.raw`C:\Users\a\AppData\Roaming\npm\node_modules\bun\bin\bun.exe`;
  expect(isOldeck(bun, String.raw`"${bun}" "C:\x\oldeck\src\agent\index.ts"`, bun)).toBe(true);
  expect(isOldeck(bun, `${bun} src/agent/index.ts`, bun)).toBe(true);
  expect(isOldeck(bun, `${bun} other/server.ts`, bun)).toBe(false);
  expect(isOldeck(bun, `${bun} src/agent/index.ts.bak --x`, bun)).toBe(false);
  expect(isOldeck(String.raw`C:\Program Files\x\node.exe`, "node server.js", bun)).toBe(false);
  const exe = String.raw`C:\Apps\oldeck.exe`;
  expect(isOldeck(String.raw`c:\apps\OLDECK.exe`, exe, exe)).toBe(true);
  expect(isOldeck(bun, `${bun} x.ts`, exe)).toBe(false);
});

test("rankPicks weighs the matchup and your own record, without trusting a few games", () => {
  const mine = (games: number, winRate: number) => ({ games, winRate }) as MyChampion;
  const meta = new Map([["Ahri", { winRate: 0.5, tier: 2 }], ["Viktor", { winRate: 0.5, tier: 1 }], ["Lux", { winRate: 0.5, tier: 3 }]]);
  const picks = rankPicks(
    [{ key: "Ahri", mine: mine(40, 0.5) }, { key: "Viktor", mine: mine(40, 0.5) }, { key: "Lux", mine: mine(2, 1) }],
    meta,
    new Map([["Ahri", { win: 40, play: 100 }], ["Viktor", { win: 60, play: 100 }], ["Lux", null]]),
  );
  expect(picks.map((p) => p.key)).toEqual(["Viktor", "Lux", "Ahri"]);
  expect(picks[0]).toMatchObject({ vsWinRate: 0.6, vsGames: 100, tier: 1 });
  // 2 wins in 2 games is a small bump, not 100%
  expect(picks[1]!.score).toBeLessThan(0.6);
  expect(picks[1]!.vsWinRate).toBeNull();
  // no enemy chosen: your record and the lane decide
  expect(rankPicks([{ key: "Ahri", mine: mine(30, 0.6) }, { key: "Lux", mine: mine(30, 0.4) }], meta, new Map()).map((p) => p.key)).toEqual(["Ahri", "Lux"]);
});

test("metaFrom maps OP.GG's lane list to champion keys", () => {
  const m = metaFrom({ data: { positions: { mid: [{ champion: "Twisted Fate", win_rate: 0.52, tier: 1 }, { champion: "Nadie", win_rate: 0.5, tier: 2 }] } } }, [{ id: 4, key: "TwistedFate", name: "Twisted Fate" }], "mid");
  expect([...m]).toEqual([["TwistedFate", { winRate: 0.52, tier: 1 }]]);
});

test("poolFrom counts your Rift games per champion and lane, skipping ARAM and remakes", () => {
  const game = (queueId: number, championId: number, lane: string, role: string, win: boolean, gameDuration = 1800) => ({
    queueId,
    gameDuration,
    participants: [{ championId, stats: { win, kills: 5, deaths: 2, assists: 4, totalMinionsKilled: 150, neutralMinionsKilled: 10, totalDamageDealtToChampions: 15000, visionWardsBoughtInGame: 2 }, timeline: { lane, role } }],
  });
  const pool = poolFrom([
    game(400, 131, "MIDDLE", "SOLO", true),
    game(420, 131, "MIDDLE", "SOLO", false),
    game(440, 131, "JUNGLE", "NONE", true),
    game(400, 89, "BOTTOM", "SUPPORT", true),
    game(400, 89, "NONE", "SUPPORT", false),
    game(400, 45, "BOTTOM", "CARRY", true),
    game(450, 131, "MIDDLE", "SOLO", true), // ARAM
    game(400, 131, "MIDDLE", "SOLO", true, 200), // remake
    game(400, 131, "NONE", "DUO", true), // lane unknown
  ]);
  expect(Object.keys(pool).sort()).toEqual(["131", "45", "89"]);
  expect(Object.keys(pool["131"]!).sort()).toEqual(["jungle", "mid"]);
  expect(pool["131"]!.mid).toMatchObject({ play: 2, win: 1, kill: 10, death: 4, game_length_second: 3600, minion_kill: 300 });
  expect(pool["89"]!.support).toMatchObject({ play: 2, win: 1 });
  expect(pool["45"]!.adc).toMatchObject({ play: 1, win: 1 });
  // the same averages as OP.GG's season totals: 2 games of 30 min, 160 CS each
  expect(myChampionFrom(pool["131"]!.mid)).toMatchObject({ games: 2, winRate: 0.5, kills: 5, deaths: 2, kda: 4.5, csPerMin: 5.3, damagePerMin: 500, controlWards: 2 });
});

describe("VS Code page", () => {
  test("git status: branch, uncommitted files, commits to push and pull", () => {
    expect(statusFrom("## main...origin/main [ahead 2, behind 1]\n M src/a.ts\n?? b.ts\n")).toEqual({ branch: "main", changes: 2, ahead: 2, behind: 1 });
    expect(statusFrom("## feat/x")).toEqual({ branch: "feat/x", changes: 0, ahead: 0, behind: 0 });
    expect(statusFrom("## No commits yet on main\n?? a")).toEqual({ branch: "main", changes: 1, ahead: 0, behind: 0 });
  });
  test("netstat: listening ports in any language, IPv4 and IPv6", () => {
    const text = [
      "  Proto  Dirección local          Dirección remota        Estado           PID",
      "  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1720",
      "  TCP    127.0.0.1:5173         0.0.0.0:0              ESCUCHANDO      88",
      "  TCP    192.168.1.5:50000      20.1.2.3:443           ESTABLISHED     99",
      "  TCP    [::1]:3000             [::]:0                 LISTENING       77",
    ].join("\r\n");
    expect(listenersFrom(text)).toEqual([[135, 1720], [5173, 88], [3000, 77]]);
  });
  test("a script's result: tests passed and failed, TypeScript errors", () => {
    expect(resultOf("test", true, " 91 pass\n 0 fail\n")).toEqual({ state: "ok", pass: 91, fail: 0 });
    expect(resultOf("test", false, "\x1b[32m 90 pass\x1b[0m\n 1 fail")).toEqual({ state: "fail", pass: 90, fail: 1 });
    expect(resultOf("typecheck", false, "a.ts(1,1): error TS2322: x\nb.ts(2,2): error TS2741: y")).toEqual({ state: "fail", errors: 2 });
    expect(resultOf("build", true, "done")).toEqual({ state: "ok" });
  });
  test("a server's project and kind, from its command line", () => {
    const vite = String.raw`C:\Users\me\AppData\Roaming\npm\node_modules\bun\bin\bun.exe C:\code\mi web\node_modules\vite\bin\vite.js`;
    expect(projectOf(vite)).toBe("mi web");
    expect(kindOf(vite, "bun")).toBe("Vite");
    expect(projectOf(String.raw`"C:\Program Files\nodejs\node.exe" C:\code\api\src\index.js`)).toBe("api");
    expect(projectOf(String.raw`C:\Users\me\AppData\Roaming\npm\node_modules\bun\bin\bun.exe server.js`)).toBe("");
    expect(kindOf("python -m http.server 8000", "python")).toBe("Python HTTP");
    expect(kindOf("node server.js", "node")).toBe("Node");
  });
  test("the project open in VS Code: the folder its window title names", () => {
    const folders = [String.raw`C:\code\web`, String.raw`C:\code\oldeck`];
    expect(projectFrom("● dev.ts - oldeck - Visual Studio Code", folders)).toBe(folders[1]!);
    expect(projectFrom("Welcome - Visual Studio Code", folders)).toBe(folders[0]!);
    expect(projectFrom("x", [])).toBeNull();
  });
});

test("branch graph: every dot on the card, the ring on the branch you are on", async () => {
  const { branchGraph } = await import("../web/src/dev");
  const g = branchGraph("main", [
    { name: "feat/a", ahead: 5, merged: false, current: true },
    { name: "fix/b", ahead: 0, merged: true, current: false },
  ], "feat/a");
  expect(g.dots.every((d) => d.x >= 0 && d.x <= 100 && d.y >= 0 && d.y <= 100)).toBe(true);
  expect(g.dots.filter((d) => d.cls.includes("head"))).toHaveLength(1);
  expect(g.dots.find((d) => d.cls.includes("head"))!.cls).toContain("mine");
  expect(branchGraph("main", [], "main").dots.find((d) => d.cls.includes("head"))!.cls).toContain("base");
});

describe("Windows helper recovers", () => {
  // stand-ins for PowerShell: one that never says it is ready, one that is ready and then never answers
  const stuck = [process.execPath, "-e", "setInterval(() => {}, 1000)"];
  const deaf = (log: string) => [process.execPath, "-e", `require("fs").appendFileSync(${JSON.stringify(log)}, "x"); console.log(JSON.stringify({ id: 0, ok: true })); setInterval(() => {}, 1000)`];

  test("one stuck while starting is replaced on the next call, not waited on forever", async () => {
    const h = new WinHelper(stuck, 300);
    await expect(h.call("state")).rejects.toThrow("did not start");
    await Bun.sleep(100);
    const t = Date.now();
    await expect(h.call("state")).rejects.toThrow("did not start");
    expect(Date.now() - t).toBeGreaterThanOrEqual(250); // it really started a new one and waited again
    h.stop();
  });

  test("one that stops answering three times in a row is closed and started again", async () => {
    const log = join(dir, "helper-starts.txt");
    const h = new WinHelper(deaf(log));
    for (let i = 0; i < 3; i++) await expect(h.call("state", {}, 60)).rejects.toThrow("in time");
    await Bun.sleep(300);
    await expect(h.call("state", {}, 60)).rejects.toThrow("in time");
    expect(await Bun.file(log).text()).toBe("xx");
    h.stop();
  });
});
