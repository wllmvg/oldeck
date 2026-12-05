import { watch } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import QRCode from "qrcode";
import { runAction } from "./actions";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { createAsks } from "./asks";
import { setAutostart } from "./autostart";
import { setClaudeHooks } from "./claude-hooks";
import { createAwayLock } from "./away";
import { openTarget } from "./actions";
import { createLive } from "./live";
import { createSpotify } from "./spotify";
import { createDiscord } from "./discord";
import { createSteam } from "./steam";
import { createOpgg } from "./opgg";
import { createLol } from "./lol";
import { WinHelper } from "./win/helper";
import { dataDir, loadSettings, savePhoneSettings, type PhoneSettings } from "./config";
import { loadLayout, saveLayout, type Layout } from "./layout";
import { Pairing } from "./pairing";
import { phoneUrl, startServer } from "./server";
import { listenVoice, loadVoice, voiceSetup } from "./voice";

const arg = process.argv[2];
if (arg === "--autostart-on" || arg === "--autostart-off") {
  await setAutostart(arg === "--autostart-on");
  console.log(arg === "--autostart-on" ? "oldeck starts at sign-in." : "oldeck no longer starts at sign-in.");
  process.exit(0);
}

if (arg === "--claude-hooks-on" || arg === "--claude-hooks-off") {
  const path = await setClaudeHooks(arg === "--claude-hooks-on");
  console.log(arg === "--claude-hooks-on" ? `Claude Code now asks the phone first (${path}).` : `Claude Code no longer asks the phone (${path}).`);
  process.exit(0);
}

if (arg === "--voice-setup") {
  const v = await voiceSetup();
  // printed only here, in the user's own terminal: these two go into the skill's code, nowhere else
  console.log(`Paste these two into the Alexa skill (OLDECK_TOPIC and OLDECK_KEY), then restart oldeck:\n  OLDECK_TOPIC = '${v.topic}'\n  OLDECK_KEY   = '${v.key}'\nThey are saved in ${join(dataDir(), "voice.json")}.`);
  process.exit(0);
}

const settings = await loadSettings();
let phoneSettings: PhoneSettings = { followApp: settings.followApp, lockAfter: settings.lockAfter, theme: settings.theme };
const spanish = settings.lang === "es" || (settings.lang === "auto" && Intl.DateTimeFormat().resolvedOptions().locale.startsWith("es"));
const report = (errors: string[]) => console.error(`layout.json has problems, serving the default layout instead:\n  ${errors.join("\n  ")}`);

let { layout, errors } = await loadLayout(spanish);
if (errors.length) report(errors);
const pairing = await Pairing.load();

// a fresh secret each start: the hook script reads it from the data folder, a web page can't
const hookToken = randomBytes(24).toString("hex");
await mkdir(dataDir(), { recursive: true });
await writeFile(join(dataDir(), "hook-token"), hookToken);
const asks = createAsks((list) => server.publish("all", JSON.stringify({ type: "asks", asks: list })), spanish ? "Denegado desde el teléfono." : "Denied from the phone.");

const helper = new WinHelper();
const spotify = createSpotify(settings.port);
await spotify.loaded;
const opgg = createOpgg(spanish);
let items: Promise<Map<number, number>> | null = null;
const lol = createLol(async () => {
  const byId = new Map((await opgg.champions()).map((c) => [c.id, c.key]));
  return (id) => byId.get(id) ?? "";
}, async () => {
  // shortcut: consumables count by their price too; good enough to compare two players
  items ??= opgg.ddragon().then(async (v) => {
    const r = await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/en_US/item.json`, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`Data Dragon ${r.status}`);
    const d: any = await r.json();
    return new Map(Object.entries(d.data ?? {}).map(([id, it]: [string, any]) => [Number(id), Number(it.gold?.total) || 0]));
  });
  items.catch(() => (items = null)); // asked again next time
  const gold = await items;
  return (id) => gold.get(id) ?? 0;
});
const steam = createSteam();
await steam.loaded;
const discord = createDiscord(settings.port, () => server.publish("all", JSON.stringify({ type: "discord", discord: discord.state() })));
await discord.loaded;
const { live, start: startLive } = createLive(helper, settings.weather, spotify, steam, lol);
const server = startServer({
  port: settings.port,
  webDir: join(import.meta.dir, "../../dist/web"),
  pairing,
  getLayout: () => layout,
  pcName: hostname(),
  spanish,
  lang: settings.lang,
  run: (a) => runAction(a, live),
  saveLayout: async (next) => {
    const errors = await saveLayout(next);
    if (!errors.length) {
      layout = next as Layout;
      server.publish("all", JSON.stringify({ type: "layout" }));
    }
    return errors;
  },
  live,
  settings: () => phoneSettings,
  setSettings: async (patch) => {
    await savePhoneSettings(patch);
    phoneSettings = { ...phoneSettings, ...patch };
    server.publish("all", JSON.stringify({ type: "settings", settings: phoneSettings }));
  },
  spotify,
  discord,
  steam,
  opgg,
  lol,
  claude: { asks, hookToken, chat: live.chat },
  phones: createAwayLock(() => live.lock(), () => phoneSettings.lockAfter * 1000),
});
let front = "";
startLive(
  (state) => {
    // Rocket League brings Spotify along: opened minimized so the game keeps the focus
    const now = state.foreground?.toLowerCase() ?? "";
    if (now !== front && (front = now) === "rocketleague") void openSpotifyIfClosed();
    server.publish("all", JSON.stringify({ type: "state", state }));
  },
  () => server.subscriberCount("all") > 0,
);
discord.start();
process.on("exit", () => helper.stop());

async function openSpotifyIfClosed() {
  const p = Bun.spawn(["tasklist", "/FI", "IMAGENAME eq Spotify.exe", "/NH"], { stdout: "pipe", stderr: "ignore", windowsHide: true });
  if ((await new Response(p.stdout).text()).toLowerCase().includes("spotify.exe")) return;
  await openTarget("spotify:", true).catch((e) => console.error(`[spotify] ${e.message}`));
}

// hand edits to layout.json reach the phones without a restart
let timer: Timer | undefined;
watch(dataDir(), (_e, file) => {
  if (file !== "layout.json") return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      const next = await loadLayout(spanish);
      if (next.errors.length) return report(next.errors);
      layout = next.layout;
      server.publish("all", JSON.stringify({ type: "layout" }));
      console.log("layout.json reloaded");
    } catch (e: any) {
      console.error(e.message);
    }
  }, 150);
});

const url = phoneUrl(settings.port);
console.log(`\noldeck is running.\n  Phone:   ${url}\n  PIN:     ${pairing.pin}\n  QR page: http://localhost:${settings.port}/pair\n  Editor:  http://localhost:${settings.port}/edit\n  Data:    ${dataDir()}\n`);
console.log(await QRCode.toString(`${url}/?pin=${pairing.pin}`, { type: "terminal", small: true }));

// Alexa's answers pop up on the phones; set up once with `bun run voice:setup`
const voice = await loadVoice().catch((e) => (console.error(e.message), null));
if (voice) {
  listenVoice(voice, (v) => server.publish("all", JSON.stringify({ type: "voice", ...v })));
  console.log("Listening for Alexa's answers.");
}
