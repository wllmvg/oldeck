import { useState } from "react";
import type { Strings } from "./i18n";

const landscape = () => matchMedia("(orientation: landscape)").matches;

/** Hides the browser bars. Browsers only allow it from a tap, so the deck calls this on touch. */
export function enterFullscreen() {
  if (!document.fullscreenEnabled || document.fullscreenElement) return Promise.resolve();
  return document.documentElement.requestFullscreen({ navigationUI: "hide" });
}

/** On a phone in landscape, the first tap makes the panel full screen. */
export function fullscreenOnTouch(e: { pointerType: string }) {
  if (e.pointerType === "touch" && landscape()) enterFullscreen().catch(() => {});
}

/** Covers the panel while a touch screen is upright (CSS decides when it shows). */
export function RotateGate({ t }: { t: Strings }) {
  const [failed, setFailed] = useState(false);
  const rotate = async () => {
    try {
      await enterFullscreen();
      // Android browsers only lock the orientation while in full screen; iPhone Safari can't do either
      await (screen.orientation as ScreenOrientation & { lock(o: string): Promise<void> }).lock("landscape");
    } catch {
      setFailed(true);
    }
  };
  return (
    <div className="rotate-gate" role="dialog" aria-modal="true" aria-labelledby="rotate-title">
      <svg className="rotate-icon" viewBox="0 0 96 96" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <g className="rotate-phone">
          <rect x="31" y="14" width="34" height="62" rx="7" />
          <line x1="44" y1="68" x2="52" y2="68" />
        </g>
        <path d="M80 30a36 36 0 0 1-4 38" />
        <path d="M70 64l6 5 5-7" />
      </svg>
      <h1 id="rotate-title">{t.rotate}</h1>
      <p>{t.rotateHelp}</p>
      <button className="btn primary big" onClick={rotate}>
        {t.rotateButton}
      </button>
      {failed && <p className="rotate-failed">{t.rotateFailed}</p>}
    </div>
  );
}
