import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { readJson, writeJson } from "./config";

export interface Device {
  id: string;
  name: string;
  /** sha256 of the token; the token itself only lives in the phone's cookie */
  tokenHash: string;
  createdAt: string;
}

export const COOKIE = "oldeck_token";
export const MAX_TRIES = 10;
const FILE = "devices.json";

const sha = (s: string) => createHash("sha256").update(s).digest();
const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);
const newPin = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

export class Pairing {
  pin = newPin();
  private tries = 0;
  private devices: Device[] = [];

  static async load(): Promise<Pairing> {
    const p = new Pairing();
    p.devices = await readJson<Device[]>(FILE, []);
    return p;
  }

  regenerate(): void {
    this.pin = newPin();
    this.tries = 0;
  }

  /** Returns a new device token, or null for a wrong PIN. Too many wrong tries, or a success, retire the PIN. */
  async pair(pin: unknown, name: unknown): Promise<string | null> {
    if (typeof pin !== "string" || !same(sha(pin), sha(this.pin))) {
      if (++this.tries >= MAX_TRIES) this.regenerate();
      return null;
    }
    this.regenerate();
    const token = randomBytes(32).toString("hex");
    this.devices.push({
      id: randomBytes(6).toString("hex"),
      name: typeof name === "string" && name.trim() ? name.trim().slice(0, 40) : "Phone",
      tokenHash: sha(token).toString("hex"),
      createdAt: new Date().toISOString(),
    });
    await writeJson(FILE, this.devices);
    return token;
  }

  /** The most recently paired device, for the confirmation on the pairing page. */
  get last(): Device | undefined {
    return this.devices.at(-1);
  }

  find(token: string | undefined): Device | undefined {
    if (!token) return undefined;
    const h = sha(token);
    return this.devices.find((d) => same(Buffer.from(d.tokenHash, "hex"), h));
  }
}

export function readCookie(header: string | null): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim() || undefined;
  }
  return undefined;
}
