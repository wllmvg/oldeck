import { join, normalize, sep } from "node:path";
import QRCode from "qrcode";
import { hostAllowed, isLoopback, lanAddresses } from "./guard";
import { MEDIA_COMMANDS } from "./keys";
import { findItem, type Action, type Layout } from "./layout";
import type { Live, VolumeChange, VolumeTarget } from "./live";
import { COOKIE, readCookie, type Pairing } from "./pairing";

export interface AgentOptions {
  port: number;
  webDir: string;
  pairing: Pairing;
  getLayout: () => Layout;
  pcName: string;
  spanish: boolean;
  lang: string;
  run: (a: Action) => Promise<void>;
  live?: Live;
}

/** Turns an untrusted phone message into a volume change, or null. */
export function parseVolume(msg: any): { target: VolumeTarget; change: VolumeChange } | null {
  const target = msg?.target === "master" ? "master" : Number.isInteger(msg?.target) && msg.target >= 0 ? (msg.target as number) : null;
  if (target === null) return null;
  const change: VolumeChange = {};
  if (msg.volume !== undefined) {
    if (typeof msg.volume !== "number" || !Number.isFinite(msg.volume) || msg.volume < 0 || msg.volume > 1) return null;
    change.volume = msg.volume;
  }
  if (msg.mute !== undefined) {
    if (typeof msg.mute !== "boolean") return null;
    change.mute = msg.mute;
  }
  return change.volume === undefined && change.mute === undefined ? null : { target, change };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const text = (body: string, status: number) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export const phoneUrl = (port: number) => `http://${lanAddresses()[0] ?? "localhost"}:${port}`;

export function startServer(o: AgentOptions) {
  return Bun.serve<{ deviceId: string }>({
    port: o.port,
    hostname: "0.0.0.0",
    async fetch(req, server) {
      if (!hostAllowed(req.headers.get("host"))) return text("forbidden: unknown host", 403);
      const path = new URL(req.url).pathname;
      const device = o.pairing.find(readCookie(req.headers.get("cookie")));

      if (path === "/pair") {
        if (!isLoopback(server.requestIP(req)?.address)) return text("forbidden: open this page on the computer", 403);
        return new Response(await pairPage(o), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
      }
      if (path === "/api/pair") {
        if (req.method !== "POST") return json({ error: "method" }, 405);
        if (!/^application\/json\b/i.test(req.headers.get("content-type") ?? "")) return json({ error: "json only" }, 415);
        const body = (await req.json().catch(() => null)) as { pin?: unknown; name?: unknown } | null;
        const token = await o.pairing.pair(body?.pin, body?.name);
        if (!token) return json({ error: "bad-pin" }, 401);
        return json({ ok: true }, 200, { "set-cookie": `${COOKIE}=${token}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict` });
      }
      if (path === "/api/me") return json({ paired: !!device, pcName: o.pcName, lang: o.lang });
      if (path.startsWith("/api/") || path === "/ws") {
        if (!device) return json({ error: "not-paired" }, 401);
        if (path === "/api/layout") return json(o.getLayout());
        if (path === "/api/media/art") {
          const art = o.live?.art();
          // the URL carries a version, so a cover can be cached for good
          return art ? new Response(art.bytes, { headers: { "content-type": art.type, "cache-control": "private, max-age=86400" } }) : json({ error: "no-art" }, 404);
        }
        if (path === "/ws") return server.upgrade(req, { data: { deviceId: device.id } }) ? undefined : text("websocket expected", 400);
        return json({ error: "not-found" }, 404);
      }
      return serveStatic(o.webDir, path);
    },
    websocket: {
      open(ws) {
        ws.subscribe("all");
        const state = o.live?.state();
        if (state) ws.send(JSON.stringify({ type: "state", state }));
        o.live?.refresh();
      },
      async message(ws, raw) {
        let msg: any;
        try {
          msg = JSON.parse(String(raw));
        } catch {
          return;
        }
        const reply = (ok: boolean, error?: string) => void ws.send(JSON.stringify({ type: "result", reqId: msg?.reqId, ok, error }));
        const attempt = async (work: () => Promise<void>) => {
          try {
            await work();
            reply(true);
          } catch (e: any) {
            reply(false, e?.message ?? String(e));
          }
          o.live?.refresh(); // show the effect without waiting for the next poll
        };
        // the phone only names an item or a fixed control; what runs is decided here
        switch (msg?.type) {
          case "press": {
            const item = findItem(o.getLayout(), msg.itemId);
            return item?.action ? attempt(() => o.run(item.action!)) : reply(false, "no-action");
          }
          case "media":
            if (!o.live || !MEDIA_COMMANDS.includes(msg.command)) return reply(false, "bad-request");
            return attempt(() => o.live!.media(msg.command));
          case "volume": {
            const v = parseVolume(msg);
            if (!o.live || !v) return reply(false, "bad-request");
            return attempt(() => o.live!.volume(v.target, v.change));
          }
        }
      },
    },
  });
}

async function serveStatic(dir: string, path: string): Promise<Response> {
  const root = normalize(dir);
  let file: string;
  try {
    file = normalize(join(root, decodeURIComponent(path)));
  } catch {
    return text("bad path", 400);
  }
  if (file.startsWith(root + sep) && (await Bun.file(file).exists())) {
    const hashed = path.startsWith("/assets/");
    return new Response(Bun.file(file), { headers: { "cache-control": hashed ? "public, max-age=31536000, immutable" : "no-cache" } });
  }
  const index = Bun.file(join(root, "index.html"));
  if (await index.exists()) return new Response(index, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
  return text("The web app is not built yet. Run: bun run build", 503);
}

async function pairPage(o: AgentOptions): Promise<string> {
  const url = phoneUrl(o.port);
  const qr = await QRCode.toString(`${url}/?pin=${o.pairing.pin}`, { type: "svg", margin: 1, color: { dark: "#000000", light: "#ffffff" } });
  const s = (es: string, en: string) => (o.spanish ? es : en);
  return `<!doctype html><html lang="${o.spanish ? "es" : "en"}"><head><meta charset="utf-8"><meta http-equiv="refresh" content="5">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>oldeck · ${s("Conectar teléfono", "Pair a phone")}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#000;color:#EDEDED;font:16px/1.5 system-ui,sans-serif}
main{display:flex;gap:40px;align-items:center;padding:32px}.qr{width:240px;border-radius:16px;overflow:hidden;background:#fff}
h1{font-size:24px;font-weight:600;margin:0 0 8px}p{margin:0 0 16px;color:#9A9A9A;max-width:32ch}
.pin{font-size:44px;font-weight:600;letter-spacing:.12em;font-variant-numeric:tabular-nums;color:#EDEDED}code{color:#EDEDED}</style></head>
<body><main><div class="qr">${qr}</div><div><h1>${s("Conecta tu teléfono", "Pair your phone")}</h1>
<p>${s("Escanea el código con la cámara del teléfono, o abre", "Scan the code with the phone's camera, or open")} <code>${url}</code> ${s("y escribe este PIN:", "and type this PIN:")}</p>
<div class="pin">${o.pairing.pin}</div><p>${s("El teléfono debe estar en el mismo Wi‑Fi. El PIN cambia después de cada conexión.", "The phone must be on the same Wi‑Fi. The PIN changes after every pairing.")}</p></div></main></body></html>`;
}
