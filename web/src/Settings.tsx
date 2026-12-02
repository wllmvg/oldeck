import { useId } from "react";
import type { PressResult } from "./agent";
import type { Strings } from "./i18n";
import type { PhoneSettings } from "./types";

const LOCK_CHOICES = [0, 15, 30, 60, 300];

/** The phone's settings sheet; changes go to the PC, which stores them and tells every phone. */
export function Settings({ t, settings, send }: { t: Strings; settings: PhoneSettings | null; send: (msg: object) => Promise<PressResult> }) {
  const id = useId();
  if (!settings) return <p className="center">{t.loading}</p>;
  const set = (patch: Partial<PhoneSettings>) => send({ type: "settings", settings: patch });
  const lockText = (s: number) => (s === 0 ? t.lockNever : s < 60 ? `${s} s` : `${s / 60} min`);
  return (
    <div className="inspector">
      <fieldset className="seg">
        <legend>{t.followApp}</legend>
        {[true, false].map((v) => (
          <label key={String(v)} className={settings.followApp === v ? "on" : ""}>
            <input type="radio" name={`${id}-follow`} checked={settings.followApp === v} onChange={() => set({ followApp: v })} />
            {v ? t.on : t.off}
          </label>
        ))}
        <p className="w-sub hint">{t.followAppHelp}</p>
      </fieldset>
      <fieldset className="seg">
        <legend>{t.lockAfter}</legend>
        {LOCK_CHOICES.map((s) => (
          <label key={s} className={settings.lockAfter === s ? "on" : ""}>
            <input type="radio" name={`${id}-lock`} checked={settings.lockAfter === s} onChange={() => set({ lockAfter: s })} />
            {lockText(s)}
          </label>
        ))}
        <p className="w-sub hint">{t.lockHelp}</p>
      </fieldset>
    </div>
  );
}
