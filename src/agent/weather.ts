import type { Place } from "./config";

export interface Weather {
  place: string;
  temp: number;
  feels: number;
  humidity: number;
  wind: number;
  /** WMO weather code, as Open-Meteo gives it */
  code: number;
  day: boolean;
  max: number;
  min: number;
}

const EVERY_MS = 10 * 60_000;
const RETRY_MS = 60_000;

/** Current weather from Open-Meteo (free, no key). `get()` returns the cached value and refreshes it in the background when old. */
export function createWeather(place: Place) {
  let current: Weather | null = null;
  let nextAt = 0;
  let lastError = "";

  async function load() {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day` +
      `&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`Open-Meteo answered ${r.status}`);
      const j: any = await r.json();
      const c = j.current;
      current = {
        place: place.name,
        temp: c.temperature_2m,
        feels: c.apparent_temperature,
        humidity: c.relative_humidity_2m,
        wind: c.wind_speed_10m,
        code: c.weather_code,
        day: c.is_day === 1,
        max: j.daily.temperature_2m_max[0],
        min: j.daily.temperature_2m_min[0],
      };
      lastError = "";
    } catch (e: any) {
      nextAt = Date.now() + RETRY_MS;
      if (e.message !== lastError) console.error(`[weather] ${(lastError = e.message)}`);
    }
  }

  return {
    get(): Weather | null {
      if (Date.now() >= nextAt) {
        nextAt = Date.now() + EVERY_MS;
        void load();
      }
      return current;
    },
  };
}
