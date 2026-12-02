import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hostAllowed } from "../src/agent/guard";
import { defaultLayout, validateLayout, type Action } from "../src/agent/layout";
import { COOKIE, MAX_TRIES, Pairing, readCookie } from "../src/agent/pairing";
import { startServer } from "../src/agent/server";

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
    });
    base = `http://localhost:${server.port}`;
  });
  afterAll(() => server.stop(true));

  test("an unpaired phone sees nothing", async () => {
    expect((await fetch(`${base}/api/layout`)).status).toBe(401);
    expect(await (await fetch(`${base}/api/me`)).json()).toMatchObject({ paired: false, pcName: "test-pc" });
  });
  test("a foreign Host is refused", async () => {
    expect((await fetch(`${base}/api/me`, { headers: { host: "evil.example" } })).status).toBe(403);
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
    await new Promise((ok) => (ws.onopen = ok));
    const answer = (msg: object) =>
      new Promise<any>((ok) => {
        ws.onmessage = (e) => ok(JSON.parse(String(e.data)));
        ws.send(JSON.stringify(msg));
      });
    expect(await answer({ type: "press", reqId: 1, itemId: "notepad" })).toEqual({ type: "result", reqId: 1, ok: true });
    expect(ran).toEqual([{ type: "open", target: "notepad" }]);
    expect(await answer({ type: "press", reqId: 2, itemId: "clock" })).toMatchObject({ ok: false, error: "no-action" });
    ws.close();
  });
  test("/pair is for the computer only", async () => {
    // fetch from this process is loopback, so the page renders and carries the PIN
    expect(await (await fetch(`${base}/pair`)).text()).toContain(pairing.pin);
  });
});
