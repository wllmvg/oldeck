import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { readJson, writeJson } from "./config";

export interface Device {
  id: string;
  name: string;
  /** sha256 of the token; the token itself only lives in the phone's cookie */
  tokenHash: string;
  createdAt: string;
  /** sha256 of the key the phone keeps to sign in again when the PC's address changes */
  moveHash?: string;
}

export const COOKIE = "oldeck_token";
export const MAX_TRIES = 10;
/** after MAX_TRIES wrong PINs nobody can pair for this long, doubling each time up to LOCK_MAX */
export const LOCK_MIN = 60_000;
export const LOCK_MAX = 15 * 60_000;
const FILE = "devices.json";

const sha = (s: string) => createHash("sha256").update(s).digest();
const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);
const newPin = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

export class Pairing {
  pin = newPin();
  private tries = 0;
  private lockMs = 0;
  private lockedUntil = 0;
  /** the clock, swappable in tests */
  now = () => Date.now();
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

  /** Milliseconds until pairing opens again after too many wrong PINs; 0 when open. */
  lockedFor(): number {
    return Math.max(0, this.lockedUntil - this.now());
  }

  /**
   * Returns a new device token, or null for a wrong PIN or while locked. Too many wrong tries retire the PIN
   * and lock pairing for a while, so guessing all million PINs would take months instead of minutes.
   */
  async pair(pin: unknown, name: unknown): Promise<string | null> {
    if (this.lockedFor() > 0) return null;
    if (typeof pin !== "string" || !same(sha(pin), sha(this.pin))) {
      if (++this.tries >= MAX_TRIES) {
        this.regenerate();
        this.lockMs = Math.min(LOCK_MAX, this.lockMs ? this.lockMs * 2 : LOCK_MIN);
        this.lockedUntil = this.now() + this.lockMs;
      }
      return null;
    }
    this.regenerate();
    this.lockMs = 0;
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

  /** A new key the phone keeps in its own storage, for signing in again at the PC's new address; replaces the last one. */
  async moveKey(deviceId: string): Promise<string | null> {
    const d = this.devices.find((x) => x.id === deviceId);
    if (!d) return null;
    const key = randomBytes(32).toString("hex");
    d.moveHash = sha(key).toString("hex");
    await writeJson(FILE, this.devices);
    return key;
  }

  /** The phone found the PC at another address: a new token for the device that holds this key, or null. The key works once. */
  async move(key: unknown): Promise<string | null> {
    if (typeof key !== "string" || !/^[0-9a-f]{64}$/.test(key)) return null;
    const h = sha(key);
    const d = this.devices.find((x) => x.moveHash && same(Buffer.from(x.moveHash, "hex"), h));
    if (!d) return null;
    const token = randomBytes(32).toString("hex");
    // the cookie of the old address is useless now: that address is gone
    d.tokenHash = sha(token).toString("hex");
    delete d.moveHash;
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
