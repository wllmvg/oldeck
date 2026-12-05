import { useEffect, useState } from "react";
import type { Voice } from "./agent";
import type { Strings } from "./i18n";

/** Alexa listens ~8 s, says "¿Algo más?", listens ~8 s more; past this the skill's "stopped listening" got lost. */
const OPEN_MAX_MS = 30_000;
/** Something to read ("muéstrame la letra en el oldeck") stays this long, or until a tap. */
const DETAIL_MS = 120_000;
/** A last answer stays about as long as Alexa takes to say it (~2.5 words/s), and never less than 4 s. */
const readMs = (text: string) => Math.min(15_000, Math.max(4000, 2000 + text.split(/\s+/).length * 400));

/** Alexa's answer over whatever page is open. It stays while Alexa waits for the next command and leaves when Alexa
 * stops listening; a last answer leaves once said, and one with something to read stays for two minutes. A tap closes
 * it; the page stays put. */
export function VoicePopup({ voice, t }: { voice: Voice | null; t: Strings }) {
  const [shown, setShown] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const [last, setLast] = useState<Voice | null>(null); // keeps the text on screen while the popup fades out
  const ms = voice ? (voice.detail ? DETAIL_MS : voice.open ? OPEN_MAX_MS : readMs(voice.text)) : 0;
  useEffect(() => {
    if (!voice) return;
    let wait = ms;
    if (!voice.text && !voice.detail) {
      // Alexa stopped listening: the answer goes, unless it has something to read, which stays for the rest of its time
      if (!last?.detail || shown !== last.id) return setShown(null);
      setLast({ ...last, open: false });
      wait = left * 1000;
    } else {
      setLast(voice);
      setShown(voice.id);
      setLeft(Math.round(ms / 1000));
    }
    const tick = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    const end = setTimeout(() => setShown(null), wait);
    return () => {
      clearInterval(tick);
      clearTimeout(end);
    };
  }, [voice?.id]);
  const on = !!last && shown === last.id;
  const listening = on && last.open;
  return (
    <button className={`voice ${on ? "" : "off"} ${listening ? "listen" : ""} ${last && last.text.length > 110 ? "long" : ""}`} role="status" aria-label={t.voiceClose} aria-hidden={!on} tabIndex={on ? 0 : -1} onClick={() => setShown(null)}>
      <span className="vo-ring" aria-hidden="true">
        <i className="ti ti-microphone" />
      </span>
      <span className="vo-cap">
        {t.voiceFrom}
        <span>{!on ? "" : listening ? t.voiceListening : `${left} s`}</span>
      </span>
      <p>{last?.text}</p>
      {last?.detail && <span className="vo-more">{last.detail}</span>}
      {/* restarts with each last answer: the bar empties while Alexa says it */}
      {on && !listening && !last.detail && <span key={last.id} className="vo-time" style={{ animationDuration: `${ms}ms` }} aria-hidden="true" />}
    </button>
  );
}
