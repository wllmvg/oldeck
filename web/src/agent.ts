import { useEffect, useRef, useState } from "react";
import type { Ask, DiscordState, LiveState, PhoneSettings } from "./types";

/** text "" = Alexa stopped listening; open = still waiting for the next command; detail = longer text to read ("muéstrame la letra") */
export type Voice = { id: number; text: string; open: boolean; detail: string };
/** Alexa asked for a page; pin undefined leaves the pin as it is */
export type Goto = { id: number; page: string; pin?: boolean };
/** Claude Code finished answering while you were looking at something else */
export type ClaudeDone = { id: number; sessionId: string; project: string };
export type PressResult = { ok: boolean; error?: string };
const TIMEOUT_MS = 6000;
let lastReqId = 0;

/** True when the PC's index.html now loads another script than `mine` (a rebuilt panel). */
export function newerScript(html: string, mine: string, base: string): boolean {
  const theirs = /<script[^>]*src="([^"]*\/assets\/[^"]+\.js)"/.exec(html)?.[1];
  return !!theirs && new URL(theirs, base).href !== new URL(mine, base).href;
}
/** The agent restarted with a rebuilt panel while this phone kept the old one loaded. */
async function rebuilt(): Promise<boolean> {
  const mine = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')?.src;
  if (!mine) return false; // the vite dev server reloads by itself
  const html = await fetch("/", { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).catch(() => "");
  return newerScript(html, mine, location.href);
}

/** One WebSocket to the agent, reconnecting with backoff. `onLayout` fires when layout.json changed on the PC. */
export function useAgent(onLayout: () => void, onUnpaired: () => void) {
  const [online, setOnline] = useState(false);
  const [live, setLive] = useState<LiveState | null>(null);
  const [settings, setSettings] = useState<PhoneSettings | null>(null);
  const [asks, setAsks] = useState<Ask[]>([]);
  // undefined until the agent says; null when Discord is not set up on the PC
  const [discord, setDiscord] = useState<DiscordState | null | undefined>(undefined);
  // Alexa's latest answer; the id tells a repeated sentence apart from the same one still on screen
  const [voice, setVoice] = useState<Voice | null>(null);
  const [goto, setGoto] = useState<Goto | null>(null);
  const [done, setDone] = useState<ClaudeDone | null>(null);
  // the PC has a newer panel; Deck reloads once nothing unsaved is open
  const [stale, setStale] = useState(false);
  // when the PC shuts down (Alexa ordered it), or null
  const [shutdownAt, setShutdownAt] = useState<number | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const pending = useRef(new Map<number, (r: PressResult) => void>());
  const cb = useRef({ onLayout, onUnpaired });
  cb.current = { onLayout, onUnpaired };

  useEffect(() => {
    let stop = false;
    let delay = 500;
    let retry: ReturnType<typeof setTimeout>;
    let reconnect = false;
    const open = () => {
      const s = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
      ws.current = s;
      s.onopen = () => {
        delay = 500;
        setOnline(true);
        // back after a drop: the agent may have restarted with a new build
        if (reconnect) void rebuilt().then((n) => n && setStale(true));
        reconnect = true;
      };
      s.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.type === "result") {
          pending.current.get(msg.reqId)?.({ ok: msg.ok, error: msg.error });
          pending.current.delete(msg.reqId);
        } else if (msg.type === "state") setLive(msg.state);
        else if (msg.type === "settings") setSettings(msg.settings);
        else if (msg.type === "asks") setAsks(msg.asks);
        else if (msg.type === "discord") setDiscord(msg.discord);
        else if (msg.type === "voice") setVoice({ id: Date.now(), text: String(msg.text ?? ""), open: !!msg.open, detail: String(msg.detail ?? "") });
        else if (msg.type === "claudeDone") setDone({ id: Date.now(), sessionId: String(msg.sessionId ?? ""), project: String(msg.project ?? "") });
        else if (msg.type === "goto") setGoto({ id: Date.now(), page: typeof msg.page === "string" ? msg.page : "", pin: typeof msg.pin === "boolean" ? msg.pin : undefined });
        else if (msg.type === "shutdown") setShutdownAt(typeof msg.at === "number" ? msg.at : null);
        else if (msg.type === "layout") cb.current.onLayout();
      };
      s.onclose = async () => {
        setOnline(false);
        setAsks([]); // the agent sends the current ones again on reconnect
        setShutdownAt(null); // and the shutdown, if one is still counting down
        for (const resolve of pending.current.values()) resolve({ ok: false, error: "offline" });
        pending.current.clear();
        if (stop) return;
        // a refused upgrade looks like any close; ask whether this phone is still paired
        const me = await fetch("/api/me").then((r) => r.json()).catch(() => null);
        if (me && !me.paired) return cb.current.onUnpaired();
        retry = setTimeout(open, delay);
        delay = Math.min(delay * 2, 5000);
      };
    };
    open();
    return () => {
      stop = true;
      clearTimeout(retry);
      ws.current?.close();
    };
  }, []);

  /** Sends one request (`press`, `media` or `volume`) and waits for its result. */
  const send = (msg: object) =>
    new Promise<PressResult>((resolve) => {
      const s = ws.current;
      if (!s || s.readyState !== WebSocket.OPEN) return resolve({ ok: false, error: "offline" });
      const reqId = ++lastReqId;
      const timer = setTimeout(() => {
        pending.current.delete(reqId);
        resolve({ ok: false, error: "timeout" });
      }, TIMEOUT_MS);
      pending.current.set(reqId, (r) => {
        clearTimeout(timer);
        resolve(r);
      });
      s.send(JSON.stringify({ ...msg, reqId }));
    });

  // the theme lives on <html> so sheets and overlays outside the deck wear it too
  useEffect(() => {
    if (!settings?.theme) return;
    document.documentElement.dataset.theme = settings.theme;
    localStorage.setItem("oldeck-theme", settings.theme); // main.tsx paints with it before the agent answers
  }, [settings?.theme]);

  return { online, live, settings, asks, discord, send, voice, goto, done, stale, shutdownAt };
}
