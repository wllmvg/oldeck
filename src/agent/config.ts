import { homedir } from "node:os";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** Where layout, settings and paired phones live: %APPDATA%\oldeck (OLDECK_DATA overrides it, for tests). */
export const dataDir = () => process.env.OLDECK_DATA ?? join(process.env.APPDATA ?? join(homedir(), ".config"), "oldeck");

/** A missing file gives `fallback`; a broken one throws, so nothing ever overwrites a file the user is editing. */
export async function readJson<T>(name: string, fallback: T): Promise<T> {
  const path = join(dataDir(), name);
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (e: any) {
    if (e?.code === "ENOENT") return fallback;
    throw e;
  }
  try {
    return JSON.parse(text) as T;
  } catch (e: any) {
    throw new Error(`${path} is not valid JSON: ${e.message}`);
  }
}

/** Writes through a temp file so a crash mid-write never leaves half a file. */
export async function writeJson(name: string, data: unknown): Promise<void> {
  await mkdir(dataDir(), { recursive: true });
  const path = join(dataDir(), name);
  await writeFile(`${path}.tmp`, JSON.stringify(data, null, 2) + "\n");
  await rename(`${path}.tmp`, path);
}

export type Lang = "auto" | "es" | "en";
export interface Place {
  name: string;
  lat: number;
  lon: number;
}
/** What the phone can change from its settings sheet. */
export interface PhoneSettings {
  /** switch to the page whose apps include the app in front on the PC */
  followApp: boolean;
  /** lock Windows this many seconds after the last phone disconnects; 0 = never */
  lockAfter: number;
  /** the panel's look, one of THEMES */
  theme: string;
}
export interface Settings extends PhoneSettings {
  port: number;
  lang: Lang;
  /** where the weather widget looks */
  weather: Place;
}
export const LOCK_CHOICES = [0, 15, 30, 60, 300];
export const THEMES = ["medianoche", "grafito", "oceano", "bosque", "atardecer", "synthwave", "papel", "artico", "terminal", "carmesi", "oro"];

/** The problem with a phone's settings change, or null. */
export function phoneSettingsProblem(p: any): string | null {
  if (p?.followApp !== undefined && typeof p.followApp !== "boolean") return "followApp must be true or false";
  if (p?.lockAfter !== undefined && !LOCK_CHOICES.includes(p.lockAfter)) return `lockAfter must be one of ${LOCK_CHOICES.join(", ")}`;
  if (p?.theme !== undefined && !THEMES.includes(p.theme)) return `theme must be one of ${THEMES.join(", ")}`;
  return null;
}

/** Stores a phone's settings change in settings.json, keeping whatever else the user wrote there. */
export async function savePhoneSettings(patch: Partial<PhoneSettings>): Promise<void> {
  const raw = await readJson<Record<string, unknown>>("settings.json", {});
  await writeJson("settings.json", { ...raw, ...patch });
}

export async function loadSettings(): Promise<Settings> {
  const s: Settings = {
    port: 7420,
    lang: "auto",
    weather: { name: "Sogamoso", lat: 5.7143, lon: -72.9339 },
    followApp: true,
    lockAfter: 0,
    theme: "medianoche",
    ...(await readJson<Partial<Settings>>("settings.json", {})),
  };
  if (!Number.isInteger(s.port) || s.port < 1 || s.port > 65535) throw new Error(`settings.json: invalid port ${s.port}`);
  if (!["auto", "es", "en"].includes(s.lang)) throw new Error(`settings.json: lang must be "auto", "es" or "en"`);
  const w = s.weather;
  if (typeof w?.name !== "string" || !(Math.abs(w.lat) <= 90) || !(Math.abs(w.lon) <= 180)) throw new Error("settings.json: weather needs name, lat and lon");
  const problem = phoneSettingsProblem(s);
  if (problem) throw new Error(`settings.json: ${problem}`);
  return s;
}
