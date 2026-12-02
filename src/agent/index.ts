import { watch } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import QRCode from "qrcode";
import { runAction } from "./actions";
import { setAutostart } from "./autostart";
import { createAwayLock } from "./away";
import { createLive } from "./live";
import { WinHelper } from "./win/helper";
import { dataDir, loadSettings, savePhoneSettings, type PhoneSettings } from "./config";
import { loadLayout, saveLayout, type Layout } from "./layout";
import { Pairing } from "./pairing";
import { phoneUrl, startServer } from "./server";

const arg = process.argv[2];
if (arg === "--autostart-on" || arg === "--autostart-off") {
  await setAutostart(arg === "--autostart-on");
  console.log(arg === "--autostart-on" ? "oldeck starts at sign-in." : "oldeck no longer starts at sign-in.");
  process.exit(0);
}

const settings = await loadSettings();
let phoneSettings: PhoneSettings = { followApp: settings.followApp, lockAfter: settings.lockAfter };
const spanish = settings.lang === "es" || (settings.lang === "auto" && Intl.DateTimeFormat().resolvedOptions().locale.startsWith("es"));
const report = (errors: string[]) => console.error(`layout.json has problems, serving the default layout instead:\n  ${errors.join("\n  ")}`);

let { layout, errors } = await loadLayout(spanish);
if (errors.length) report(errors);
const pairing = await Pairing.load();

const helper = new WinHelper();
const { live, start: startLive } = createLive(helper, settings.weather);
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
  phones: createAwayLock(() => live.lock(), () => phoneSettings.lockAfter * 1000),
});
startLive(
  (state) => server.publish("all", JSON.stringify({ type: "state", state })),
  () => server.subscriberCount("all") > 0,
);
process.on("exit", () => helper.stop());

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
