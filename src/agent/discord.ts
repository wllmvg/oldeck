import net from "node:net";
import { randomUUID } from "node:crypto";
import { readJson, writeJson } from "./config";

const FILE = "discord.json";
const TOKEN_URL = "https://discord.com/api/oauth2/token";
const RETRY_MS = 10_000;
const REPLY_MS = 10_000;
/** Discord shows its own "Authorize" window; the person has this long to accept it. */
const AUTHORIZE_MS = 120_000;
/** Without voice control the mute and deafen buttons fall back to Discord's shortcuts. */
const SCOPE_SETS = [
  ["rpc", "rpc.voice.write"],
  ["rpc"],
];

/** The OAuth redirect Discord needs registered on the app; RPC never actually opens it. */
export const discordRedirect = (port: number) => `http://127.0.0.1:${port}/discord`;
export const isDiscordId = (v: unknown): v is string => typeof v === "string" && /^\d{17,21}$/.test(v);
export const isDiscordSecret = (v: unknown): v is string => typeof v === "string" && /^[\w-]{20,64}$/.test(v);

interface Saved {
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  accessToken?: string;
  expires?: number;
  scopes?: string[];
  user?: string;
}
export interface DiscordMember {
  id: string;
  name: string;
  avatar: string;
  speaking: boolean;
  mute: boolean;
  deaf: boolean;
}
export interface DiscordState {
  configured: boolean;
  /** linked to the Discord app running on this PC */
  connected: boolean;
  user: string;
  /** mute and deafen go through Discord itself, not its shortcuts */
  canControl: boolean;
  channel: { name: string; guild: string; guildId: string } | null;
  members: DiscordMember[];
  mute: boolean;
  deaf: boolean;
}

/** A soundboard sound you can play in the call; `guild` "0" is one of Discord's own. */
export interface DiscordSound {
  id: string;
  guild: string;
  server: string;
  name: string;
}

/** Discord's soundboard list → the sounds you can use, with their server's name. */
export function soundsFrom(raw: any, guilds: { id: string; name: string }[]): DiscordSound[] {
  if (!Array.isArray(raw)) return [];
  const names = new Map(guilds.map((g) => [g.id, g.name]));
  return raw
    // Discord's own sounds have short ids ("1" quack, "2" airhorn…) and guild "0"
    .filter((s) => s && s.available !== false && /^\d{1,21}$/.test(String(s.sound_id)) && (s.guild_id === "0" || isDiscordId(String(s.guild_id))))
    .map((s) => ({ id: String(s.sound_id), guild: String(s.guild_id), server: names.get(String(s.guild_id)) ?? "", name: String(s.name ?? "").slice(0, 60) }));
}

/** IPC frames: opcode and length as little-endian int32, then JSON. */
export function encodeFrame(op: number, data: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(data));
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}
/** Splits whole frames off the front of `buf`; the unfinished tail is returned to wait for more bytes. */
export function decodeFrames(buf: Buffer): { frames: { op: number; data: any }[]; rest: Buffer } {
  const frames: { op: number; data: any }[] = [];
  while (buf.length >= 8) {
    const len = buf.readInt32LE(4);
    if (buf.length < 8 + len) break;
    frames.push({ op: buf.readInt32LE(0), data: JSON.parse(buf.subarray(8, 8 + len).toString()) });
    buf = buf.subarray(8 + len);
  }
  return { frames, rest: buf };
}

/** A voice state from Discord → what the panel shows. */
export function memberFrom(v: any): DiscordMember {
  const u = v.user ?? {};
  const id = String(u.id ?? "");
  const avatar = u.avatar
    ? `https://cdn.discordapp.com/avatars/${id}/${u.avatar}.png?size=64`
    : `https://cdn.discordapp.com/embed/avatars/${/^\d+$/.test(id) ? Number((BigInt(id) >> 22n) % 6n) : 0}.png`;
  const s = v.voice_state ?? {};
  return {
    id,
    name: v.nick || u.global_name || u.username || "?",
    avatar,
    speaking: false,
    mute: !!(s.self_mute || s.mute || s.suppress),
    deaf: !!(s.self_deaf || s.deaf),
  };
}

export type Discord = ReturnType<typeof createDiscord>;

/** "blitz" finds "Blitz AD": case, accents and spaces don't count; an exact name wins over a partial one. */
export function findGuild<T extends { name: string }>(guilds: T[], wanted: string): T | null {
  const norm = (v: string) => v.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const w = norm(wanted);
  if (!w) return null;
  return guilds.find((g) => norm(g.name) === w) ?? guilds.find((g) => norm(g.name).includes(w)) ?? null;
}

/** The voice channel to join: the one with the most people, else the first. */
export function pickVoiceChannel<T extends { people: number }>(channels: T[]): T | null {
  return channels.reduce<T | null>((best, c) => (!best || c.people > best.people ? c : best), null);
}

/** Talks to the Discord app on this PC over its local RPC pipe: the voice channel you are in, who speaks, mute and deafen. */
export function createDiscord(port: number, onChange: () => void, onSounds: () => void = () => {}) {
  let saved: Saved = {};
  let sock: net.Socket | null = null;
  let ready = false;
  let me = "";
  let channel: { id: string; name: string; guild: string; guildId: string } | null = null;
  let sounds: DiscordSound[] = [];
  let members = new Map<string, DiscordMember>();
  let voice = { mute: false, deaf: false };
  const pending = new Map<string, { resolve: (d: any) => void; reject: (e: Error) => void }>();
  let onReady: (() => void) | null = null;
  const loaded = readJson<Saved>(FILE, {}).then((s) => void (saved = s));
  const save = () => writeJson(FILE, saved);

  // speaking flips many times a second: the panel gets them in small batches
  let queued = false;
  const changed = () => {
    if (queued) return;
    queued = true;
    setTimeout(() => ((queued = false), onChange()), 80);
  };

  const configured = () => !!(saved.clientId && saved.clientSecret);
  const canControl = () => ready && !!saved.scopes?.includes("rpc.voice.write");

  function send(cmd: string, args: object = {}, evt?: string, timeout = REPLY_MS): Promise<any> {
    if (!sock) return Promise.reject(new Error("Discord is not open"));
    const nonce = randomUUID();
    sock.write(encodeFrame(1, { cmd, args, nonce, ...(evt ? { evt } : {}) }));
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => (pending.delete(nonce), reject(new Error(`Discord did not answer ${cmd}`))), timeout);
      pending.set(nonce, {
        resolve: (d) => (clearTimeout(t), resolve(d)),
        reject: (e) => (clearTimeout(t), reject(e)),
      });
    });
  }

  function reset() {
    sock = null;
    ready = false;
    channel = null;
    if (sounds.length) (sounds = []), onSounds();
    members = new Map();
    for (const p of pending.values()) p.reject(new Error("Discord closed"));
    pending.clear();
    changed();
  }

  /** Drops the pipe right away, so a new one can open before the old one finishes closing. */
  function close() {
    if (!sock) return;
    sock.destroy();
    reset();
  }

  function onFrame(op: number, m: any) {
    if (op === 2) return sock?.destroy(); // Discord closed it, e.g. an invalid Client ID
    if (op === 3) return sock?.write(encodeFrame(4, m));
    if (op !== 1) return;
    if (m.nonce && pending.has(m.nonce)) {
      const p = pending.get(m.nonce)!;
      pending.delete(m.nonce);
      return m.evt === "ERROR" ? p.reject(new Error(m.data?.message ?? "Discord error")) : p.resolve(m.data);
    }
    if (m.cmd !== "DISPATCH") return;
    const d = m.data ?? {};
    switch (m.evt) {
      case "READY":
        onReady?.();
        return;
      case "VOICE_CHANNEL_SELECT":
        return void follow(d.channel_id ?? null).catch((e) => console.error(`[discord] ${e.message}`));
      case "VOICE_STATE_CREATE":
      case "VOICE_STATE_UPDATE": {
        const v = memberFrom(d);
        v.speaking = members.get(v.id)?.speaking ?? false;
        members.set(v.id, v);
        if (v.id === me) voice = { mute: v.mute, deaf: v.deaf };
        return changed();
      }
      case "VOICE_STATE_DELETE":
        members.delete(String(d.user?.id));
        return changed();
      case "SPEAKING_START":
      case "SPEAKING_STOP": {
        const v = members.get(String(d.user_id));
        if (v) v.speaking = m.evt === "SPEAKING_START";
        return changed();
      }
      case "VOICE_SETTINGS_UPDATE":
        voice = { mute: !!d.mute, deaf: !!d.deaf };
        return changed();
    }
  }

  /** Opens the pipe and says hello; resolves once Discord is ready for commands. */
  async function open(): Promise<void> {
    if (sock) return;
    for (let i = 0; i < 10; i++) {
      const s = await new Promise<net.Socket | null>((resolve) => {
        const c = net.connect(`\\\\?\\pipe\\discord-ipc-${i}`);
        c.once("connect", () => resolve(c));
        c.once("error", () => resolve(null));
      });
      if (!s) continue;
      sock = s;
      let buf: Buffer = Buffer.alloc(0);
      s.on("data", (chunk: Buffer) => {
        const { frames, rest } = decodeFrames(Buffer.concat([buf, chunk]));
        buf = rest;
        for (const f of frames) onFrame(f.op, f.data);
      });
      s.on("error", () => s.destroy());
      s.on("close", () => sock === s && reset());
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => (s.destroy(), reject(new Error("Discord did not answer"))), REPLY_MS);
        onReady = () => (clearTimeout(t), (onReady = null), resolve());
        s.once("close", () => (clearTimeout(t), reject(new Error("Discord refused the connection: check the Client ID"))));
        s.write(encodeFrame(0, { v: 1, client_id: saved.clientId }));
      });
      return;
    }
    throw new Error("Discord is not open on this PC");
  }

  async function tokenRequest(form: Record<string, string>) {
    const r = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: saved.clientId!, client_secret: saved.clientSecret!, ...form }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j.error === "invalid_grant") delete saved.refreshToken; // revoked: connect again from the PC page
      await save();
      throw new Error(j.error_description ?? j.error ?? `Discord token ${r.status}`);
    }
    Object.assign(saved, { accessToken: j.access_token, refreshToken: j.refresh_token ?? saved.refreshToken, expires: Date.now() + j.expires_in * 1000 });
    await save();
  }

  /** Signs in over the pipe and starts listening to the voice channel. */
  async function login() {
    if (!saved.accessToken || Date.now() > (saved.expires ?? 0) - 60_000) await tokenRequest({ grant_type: "refresh_token", refresh_token: saved.refreshToken! });
    const auth = await send("AUTHENTICATE", { access_token: saved.accessToken });
    me = String(auth?.user?.id ?? "");
    const name = auth?.user?.global_name || auth?.user?.username || "";
    if (name && name !== saved.user) (saved.user = name), await save();
    ready = true;
    await send("SUBSCRIBE", {}, "VOICE_CHANNEL_SELECT");
    if (saved.scopes?.includes("rpc.voice.write")) {
      await send("SUBSCRIBE", {}, "VOICE_SETTINGS_UPDATE").catch(() => {});
      const v = await send("GET_VOICE_SETTINGS").catch(() => null);
      if (v) voice = { mute: !!v.mute, deaf: !!v.deaf };
    }
    const c = await send("GET_SELECTED_VOICE_CHANNEL");
    await follow(c?.id ?? null, c);
    if (!c) void loadSounds();
  }

  const CHANNEL_EVENTS = ["VOICE_STATE_CREATE", "VOICE_STATE_UPDATE", "VOICE_STATE_DELETE", "SPEAKING_START", "SPEAKING_STOP"];
  /** Moves the subscriptions to the channel you joined, or drops them when you leave. */
  async function follow(id: string | null, known?: any) {
    if (channel && channel.id !== id) {
      const old = channel.id;
      for (const e of CHANNEL_EVENTS) void send("UNSUBSCRIBE", { channel_id: old }, e).catch(() => {});
    }
    if (!id) {
      channel = null;
      members = new Map();
      return changed();
    }
    const c = known ?? (await send("GET_CHANNEL", { channel_id: id }));
    const guild = c.guild_id ? ((await send("GET_GUILD", { guild_id: c.guild_id }).catch(() => null))?.name ?? "") : "";
    const fresh = channel?.id !== id;
    channel = { id, name: c.name ?? "", guild, guildId: String(c.guild_id ?? "") };
    members = new Map((c.voice_states ?? []).map((v: any) => [String(v.user?.id), memberFrom(v)]));
    const mine = members.get(me);
    if (mine && !canControl()) voice = { mute: mine.mute, deaf: mine.deaf };
    if (fresh) for (const e of CHANNEL_EVENTS) await send("SUBSCRIBE", { channel_id: id }, e);
    changed();
    if (fresh) void loadSounds(); // new sounds may have been added since
  }

  /** The soundboard sounds this account can use; Discord has no event for changes, so it is read again on each call. */
  async function loadSounds() {
    try {
      const guilds = (await send("GET_GUILDS"))?.guilds ?? [];
      sounds = soundsFrom(await send("GET_SOUNDBOARD_SOUNDS"), guilds);
      onSounds();
    } catch (e: any) {
      console.error(`[discord] sounds: ${e.message}`);
    }
  }

  /** Keeps trying in the background: Discord may open after the agent. */
  async function ensure() {
    if (sock || !configured() || !saved.refreshToken) return;
    try {
      await open();
      await login();
    } catch (e: any) {
      if (sock) console.error(`[discord] ${e.message}`);
      close();
    }
  }

  return {
    loaded,
    configured,
    clientId: () => saved.clientId ?? "",
    linked: () => !!saved.refreshToken,
    user: () => saved.user ?? "",
    start() {
      void ensure();
      setInterval(ensure, RETRY_MS).unref?.();
    },

    async setApp(clientId: string, clientSecret: string) {
      close();
      saved = { clientId, clientSecret }; // a new app means a new grant
      await save();
    },

    /** Asks Discord for access; Discord shows its own window and waits for the person to accept. */
    async authorize() {
      close();
      await open();
      let code = "";
      let lastError: Error | null = null;
      for (const scopes of SCOPE_SETS) {
        try {
          code = (await send("AUTHORIZE", { client_id: saved.clientId, scopes }, undefined, AUTHORIZE_MS))?.code;
          saved.scopes = scopes;
          break;
        } catch (e: any) {
          lastError = e;
          if (!/scope/i.test(e.message)) break; // a refusal is final; only a scope Discord won't give tries the smaller set
        }
      }
      if (!code) throw lastError ?? new Error("Discord gave no code");
      await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: discordRedirect(port) });
      await login();
    },

    async disconnect() {
      close();
      saved = { clientId: saved.clientId, clientSecret: saved.clientSecret };
      await save();
    },

    /** Joins a voice channel of the server with that name (where your friends are, if any). */
    async join(server: string): Promise<{ guild: string; channel: string }> {
      if (!canControl()) throw new Error("no-discord");
      const guilds: { id: string; name: string }[] = (await send("GET_GUILDS"))?.guilds ?? [];
      const g = findGuild(guilds, server);
      if (!g) throw new Error("no-server");
      const all: { id: string; name: string; type: number }[] = (await send("GET_CHANNELS", { guild_id: g.id }))?.channels ?? [];
      const voiceChannels = await Promise.all(
        all
          .filter((c) => c.type === 2) // GUILD_VOICE
          .map(async (c) => ({ ...c, people: (await send("GET_CHANNEL", { channel_id: c.id }).catch(() => null))?.voice_states?.length ?? 0 })),
      );
      const c = pickVoiceChannel(voiceChannels);
      if (!c) throw new Error("no-voice-channel");
      await send("SELECT_VOICE_CHANNEL", { channel_id: c.id, force: true });
      return { guild: g.name, channel: c.name };
    },

    /** Leaves the voice channel you are in. */
    async leave(): Promise<void> {
      if (!canControl()) throw new Error("no-discord");
      if (!channel) throw new Error("no-call");
      await send("SELECT_VOICE_CHANNEL", { channel_id: null, force: true });
    },

    sounds: () => sounds,

    /** Plays a soundboard sound in your call: only one from the list Discord gave. */
    async play(guild: string, id: string): Promise<void> {
      if (!canControl()) throw new Error("no-discord");
      if (!channel) throw new Error("no-call");
      if (!sounds.some((s) => s.id === id && s.guild === guild)) throw new Error("no-sound");
      await send("PLAY_SOUNDBOARD_SOUND", { guild_id: guild, sound_id: id });
    },

    /** Toggles mute or deafen inside Discord; false when that needs the shortcut instead. */
    async toggle(what: "mute" | "deaf"): Promise<boolean> {
      if (!canControl()) return false;
      const v = await send("SET_VOICE_SETTINGS", { [what]: !voice[what] });
      voice = { mute: !!v?.mute, deaf: !!v?.deaf };
      changed();
      return true;
    },

    state(): DiscordState | null {
      if (!configured()) return null;
      return {
        configured: true,
        connected: ready,
        user: saved.user ?? "",
        canControl: canControl(),
        channel: channel && { name: channel.name, guild: channel.guild, guildId: channel.guildId },
        members: [...members.values()],
        mute: voice.mute,
        deaf: voice.deaf,
      };
    },
  };
}
