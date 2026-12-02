import { useEffect, useState } from "react";
import type { Strings } from "./i18n";

type State = "idle" | "busy" | "format" | "bad" | "net";

const deviceName = () => {
  const ua = navigator.userAgent;
  return /iPad/.test(ua) ? "iPad" : /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : "Phone";
};

export function Pair({ t, onDone }: { t: Strings; onDone: () => void }) {
  const fromQr = new URLSearchParams(location.search).get("pin") ?? "";
  const [pin, setPin] = useState(fromQr);
  const [state, setState] = useState<State>("idle");

  const submit = async (p: string) => {
    if (!/^\d{6}$/.test(p)) return setState("format");
    setState("busy");
    try {
      const r = await fetch("/api/pair", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pin: p, name: deviceName() }),
      });
      if (!r.ok) return setState("bad");
      history.replaceState(null, "", "/"); // the PIN is spent; keep it out of history
      onDone();
    } catch {
      setState("net");
    }
  };

  // the QR code carries the PIN, so scanning it pairs with no typing
  useEffect(() => {
    if (/^\d{6}$/.test(fromQr)) submit(fromQr);
  }, []);

  const message = { idle: "", busy: t.connecting, format: t.pinFormat, bad: t.badPin, net: t.netError }[state];
  return (
    <main className="pair">
      <h1>{t.pairTitle}</h1>
      <p>{t.pairHelp}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(pin);
        }}
      >
        <label htmlFor="pin">{t.pin}</label>
        <div className="pair-row">
          <input
            id="pin"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, ""));
              setState("idle");
            }}
            aria-invalid={state === "bad" || state === "format"}
            aria-describedby="pin-msg"
          />
          <button type="submit">{t.connect}</button>
        </div>
        <p id="pin-msg" className={state === "busy" ? "msg" : "msg err"} role="alert">
          {message}
        </p>
      </form>
    </main>
  );
}
