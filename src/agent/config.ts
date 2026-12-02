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
export interface Settings {
  port: number;
  lang: Lang;
}

export async function loadSettings(): Promise<Settings> {
  const s: Settings = { port: 7420, lang: "auto", ...(await readJson<Partial<Settings>>("settings.json", {})) };
  if (!Number.isInteger(s.port) || s.port < 1 || s.port > 65535) throw new Error(`settings.json: invalid port ${s.port}`);
  if (!["auto", "es", "en"].includes(s.lang)) throw new Error(`settings.json: lang must be "auto", "es" or "en"`);
  return s;
}
