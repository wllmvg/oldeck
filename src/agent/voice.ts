// What the Alexa skill says, shown on the phone. The skill posts each answer encrypted (AES-256-GCM) to a private
// ntfy.sh topic and this agent listens there, so no port opens on the PC and ntfy only ever sees ciphertext.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readJson, writeJson } from "./config";

export interface VoiceConfig {
  /** the ntfy.sh topic; random, so nobody else posts to it by chance */
  topic: string;
  /** 32 bytes, base64 */
  key: string;
}
const FILE = "voice.json";
/** older messages are a replay or a late delivery: the moment has passed */
export const VOICE_MAX_AGE_MS = 60_000;
export const VOICE_MAX_TEXT = 600;
/** text "" means Alexa stopped listening; open means it is still waiting for the next command */
export interface VoiceMsg {
  text: string;
  open: boolean;
}

/** The topic and key, made once; the skill needs the same two values. */
export async function voiceSetup(): Promise<VoiceConfig> {
  const now = await readJson<VoiceConfig | null>(FILE, null);
  if (now) return now;
  const made = { topic: `oldeck-${randomBytes(12).toString("hex")}`, key: randomBytes(32).toString("base64") };
  await writeJson(FILE, made);
  return made;
}

export const loadVoice = () => readJson<VoiceConfig | null>(FILE, null);

/** base64(iv 12 | tag 16 | ciphertext of {"t": text, "at": ms, "o": 0|1}): the same layout the skill writes. Tests use it. */
export function sealVoice(text: string, key: Buffer, at = Date.now(), open = false): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(JSON.stringify({ t: text, at, o: open ? 1 : 0 })), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}

/** The message, or null when it is not ours, was changed on the way, or is too old. */
export function openVoice(msg: string, key: Buffer, now = Date.now()): VoiceMsg | null {
  try {
    const raw = Buffer.from(msg, "base64");
    if (raw.length < 29) return null;
    const d = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    const j = JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8"));
    if (typeof j?.t !== "string" || typeof j.at !== "number" || Math.abs(now - j.at) > VOICE_MAX_AGE_MS) return null;
    return { text: j.t.trim().slice(0, VOICE_MAX_TEXT), open: j.o === 1 };
  } catch {
    return null; // wrong key or tampered: GCM refuses it
  }
}

/** Follows the topic's live stream, reconnecting with backoff; returns a stop function. */
export function listenVoice(cfg: VoiceConfig, onMsg: (m: VoiceMsg) => void): () => void {
  const key = Buffer.from(cfg.key, "base64");
  let stop = false;
  let ctl: AbortController | null = null;
  let delay = 2000;
  (async () => {
    while (!stop) {
      ctl = new AbortController();
      try {
        const r = await fetch(`https://ntfy.sh/${encodeURIComponent(cfg.topic)}/json`, { signal: ctl.signal });
        if (!r.ok || !r.body) throw new Error(`ntfy ${r.status}`);
        delay = 2000;
        const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += value;
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl);
            buf = buf.slice(nl + 1);
            let m: any;
            try {
              m = JSON.parse(line);
            } catch {
              continue;
            }
            if (m?.event !== "message" || typeof m.message !== "string") continue;
            const v = openVoice(m.message, key);
            if (v) onMsg(v);
          }
        }
      } catch (e: any) {
        if (!stop) console.error(`voice: ${e?.message ?? e}`);
      }
      if (stop) break;
      await Bun.sleep(delay);
      delay = Math.min(delay * 2, 60_000);
    }
  })();
  return () => {
    stop = true;
    ctl?.abort();
  };
}
