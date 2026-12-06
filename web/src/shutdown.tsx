import { useEffect, useState } from "react";
import type { PressResult } from "./agent";
import type { Strings } from "./i18n";

/** "Alexa, apaga el PC": the seconds left, and Cancel. Stays until the PC goes off or the shutdown is cancelled. */
export function ShutdownPopup({ at, t, send }: { at: number | null; t: Strings; send: (msg: object) => Promise<PressResult> }) {
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!at) return;
    setBusy(false);
    navigator.vibrate?.([200, 100, 200]);
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [at]);
  if (!at) return null;
  const left = Math.max(0, Math.ceil((at - now) / 1000));
  const cancel = async () => {
    setBusy(true);
    if (!(await send({ type: "shutdown.cancel" })).ok) setBusy(false);
  };
  return (
    <div className="lol-popup shutdown" role="alertdialog" aria-labelledby="shutdown-title">
      <i className="ti ti-power" aria-hidden="true" />
      <span>
        <b id="shutdown-title">{t.shutdownIn(left)}</b>
        <small>{t.shutdownHelp}</small>
      </span>
      <button className="shutdown-cancel" onClick={cancel} disabled={busy}>
        {t.shutdownCancel}
      </button>
    </div>
  );
}
