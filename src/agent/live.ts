import type { Input } from "./actions";
import { mediaKey, type MediaCommand } from "./keys";
import type { WinHelper } from "./win/helper";

export interface AudioSession {
  pid: number;
  name: string;
  volume: number;
  mute: boolean;
  system: boolean;
}
export interface MediaInfo {
  title: string;
  artist: string;
  album: string;
  app: string;
  playing: boolean;
  /** URL of the cover on this agent, or null */
  art: string | null;
}
export interface LiveState {
  master: { volume: number; mute: boolean };
  sessions: AudioSession[];
  media: MediaInfo | null;
}
export type VolumeTarget = "master" | number;
export interface VolumeChange {
  volume?: number;
  mute?: boolean;
}

/** What the server needs: the latest state and the controls that change it. */
export interface Live extends Input {
  state(): LiveState | null;
  art(): { type: string; bytes: Uint8Array<ArrayBuffer> } | null;
  refresh(): Promise<void>;
  media(command: MediaCommand): Promise<void>;
  volume(target: VolumeTarget, change: VolumeChange): Promise<void>;
}

const POLL_MS = 1500;
const round = (v: number) => Math.round(v * 100) / 100;
/** "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify" → "Spotify", "chrome.exe" → "chrome" */
export const appName = (id: string) => (id.split("!").pop() ?? id).replace(/\.exe$/i, "");

export function createLive(helper: WinHelper) {
  let current: LiveState | null = null;
  let art: { type: string; bytes: Uint8Array<ArrayBuffer> } | null = null;
  let artFor = "";
  let artVersion = 0;
  let running: Promise<void> | null = null;
  let lastError = "";
  let publish: (s: LiveState) => void = () => {};

  async function poll() {
    const raw = await helper.call<any>("state");
    const m = raw.media;
    const trackKey = m ? `${m.title}\n${m.artist}\n${m.app}` : "";
    if (trackKey !== artFor) {
      artFor = trackKey;
      art = null;
      if (m?.hasArt) {
        const a = await helper.call<{ type: string; data: string } | null>("art").catch(() => null);
        if (a?.data) {
          art = { type: a.type, bytes: Buffer.from(a.data, "base64") };
          artVersion++;
        }
      }
    }
    const next: LiveState = {
      master: { volume: round(raw.master.volume), mute: !!raw.master.mute },
      sessions: (raw.sessions ?? []).map((s: any) => ({ pid: s.pid, name: s.name ?? "", volume: round(s.volume), mute: !!s.mute, system: !!s.system })),
      media: m
        ? { title: m.title ?? "", artist: m.artist ?? "", album: m.album ?? "", app: appName(m.app ?? ""), playing: !!m.playing, art: art ? `/api/media/art?v=${artVersion}` : null }
        : null,
    };
    if (JSON.stringify(next) !== JSON.stringify(current)) {
      current = next;
      publish(next);
    }
  }

  const live: Live = {
    state: () => current,
    art: () => art,
    refresh() {
      // concurrent callers share one poll
      running ??= poll()
        .then(() => void (lastError = ""))
        .catch((e) => {
          if (e.message !== lastError) console.error(`[live] ${(lastError = e.message)}`);
        })
        .finally(() => (running = null));
      return running;
    },
    keys: (vks) => helper.call<void>("keys", { vks }),
    text: (text) => helper.call<void>("text", { text }),
    media: (command) => helper.call<void>("keys", { vks: [mediaKey(command)] }),
    volume: (target, change) =>
      target === "master" ? helper.call<void>("master", { ...change }) : helper.call<void>("session", { pid: target, ...change }),
  };

  /** Polls while `hasListeners()` and hands every change to `onChange`. */
  function start(onChange: (s: LiveState) => void, hasListeners: () => boolean) {
    publish = onChange;
    setInterval(() => hasListeners() && live.refresh(), POLL_MS);
  }

  return { live, start };
}
