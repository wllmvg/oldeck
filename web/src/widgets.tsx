import { useEffect, useState } from "react";
import type { Item } from "./types";

function useNow(ms: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** The quick view shown on the grid. */
export function Glance({ item, locale }: { item: Item; locale: string }) {
  const now = useNow(1000);
  if (item.widget === "clock")
    return (
      <>
        <span className="w-title">
          <i className={`ti ti-${item.icon}`} aria-hidden="true" />
          {item.label}
        </span>
        <span className="w-value">{now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}</span>
        <span className="w-sub">{now.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })}</span>
      </>
    );
  return <span className="w-title">{item.label}</span>;
}

/** The full plugin view, opened by tapping the widget. */
export function Full({ item, locale }: { item: Item; locale: string }) {
  const now = useNow(1000);
  if (item.widget === "clock")
    return (
      <div className="clock-full">
        <span className="clock-time">{now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
        <span className="clock-date">{now.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
      </div>
    );
  return null;
}
