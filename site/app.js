// oldeck's public page: language, the hero race, small demos, copy buttons and the "open the panel" check.
const PANEL = "http://localhost:7420/";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- language: Spanish is in the HTML, English lives here ---------- */
const EN = {
  skip: "Skip to content",
  navHow: "How it works", navFeatures: "Features", navSec: "Security", navInstall: "Install",
  openPanel: "Open the panel",
  heroTitle: "Seven windows.<br>Or <em>one tap.</em>",
  heroLead: "Oldeck turns an old phone into the control panel of your Windows PC. Shortcuts, music, Claude Code and your PC's status, one tap away without switching windows.",
  factWin: "Windows 10 and 11", factPhone: "Any phone with a browser", factLocal: "No app, no account, no cloud", factLight: "Light: about 180 MB of RAM and no mobile data",
  raceLabel: "Animated comparison",
  beforeCap: "Without Oldeck: skipping a song while you code", afterCap: "With Oldeck: the same thing on the phone",
  home: "Home", playing: "Now playing", kSnip: "Snip", kFiles: "Files", kSettings: "Settings", kBrowser: "Browser", kTasks: "Tasks", kVolume: "Volume", kMaster: "Master", kDisk: "Disk", clockDate: "Sat, Dec 5", done: "Done",
  sample: "Simulation with sample data.",
  howTitle: "Three steps and the phone is your panel",
  howLead: "A small program runs on your PC. The phone just opens a web page on your Wi‑Fi: nothing to install on it.",
  tReady: "ready at",
  s1t: "Start Oldeck on the PC", s1p: "The console shows the address, a PIN and a QR code. It can start with Windows.",
  pairWith: "Connect to mi-pc", pairGo: "Connect",
  s2t: "Scan the QR with the phone", s2p: "On the same Wi‑Fi. The PIN pairs the phone once and it stays paired.",
  s3t: "Tap", s3p: "Every key tells you whether it worked. The panel jumps to the page of the app you have in front.",
  featTitle: "What it does",
  fClaudeT: "Answer Claude Code without dropping what you're doing",
  fClaudeP: "Claude Code's permission requests and questions show up on the phone: Allow, Deny or pick an option. You also see recent sessions, the tokens of the 5-hour window and a heads-up when Claude finishes while you are in another app.",
  askTitle: "Claude asks for permission", askWhat: "Run a command", deny: "Deny", allow: "Allow",
  fFollowT: "The panel follows the app in front",
  fFollowP: "Each page can have its apps. Switch to VS Code and your code shortcuts appear; open League of Legends and the match shows up. You can turn it off.",
  fSysT: "Your PC's status, always in sight",
  fSysP: "CPU, RAM, GPU, network and temperatures live; free disk space, internet latency and a speed test whenever you ask.",
  fLolT: "Your League of Legends match",
  fLolP: "Pick a champion and see builds, matchups and your own stats with it, with tips based on your numbers.",
  lolYou: "You with", lolWin: "Win rate", lolTip: "You die 6.8 times per game: play safer before minute 15.",
  fVoiceT: "Alexa runs your PC too",
  fVoiceP: "With your own Alexa skill, what Alexa answers shows up on the phone over the open page. Ask it to press a key, change the volume, move Spotify to the phone or show you the lyrics, and it reaches the PC encrypted, with no port opened.",
  voiceListen: "Listening", voiceSay: "Done, I moved the music to your phone. Anything else?",
  fThemeT: "Eleven themes for your panel",
  fThemeP: "Midnight, Synthwave, Paper, Terminal and more. Change it from the phone and the wallpaper, keys and accent change together on all your devices.",
  th_medianoche: "Midnight", th_grafito: "Graphite", th_oceano: "Ocean", th_bosque: "Forest", th_atardecer: "Sunset", th_synthwave: "Synthwave",
  th_papel: "Paper", th_artico: "Arctic", th_terminal: "Terminal", th_carmesi: "Crimson", th_oro: "Gold",
  mMusic: "Music, cover art and per-app volume", mSpotify: "Spotify with lyrics and playlists", mDiscord: "Discord and calls",
  mSteam: "Steam friends and downloads", mOnAir: "On Air: who is using your mic", mKeys: "Shortcuts, text and macros",
  mWeather: "Your city's weather", mLock: "Locks Windows when you walk away",
  studioTitle: "Make it yours from the PC",
  studioLead: "Open Oldeck in your PC's browser and the phone shows up as a canvas. You change everything there, on your PC; this page only shows you how.",
  mk1t: "Drag", mk1p: "Bring keys and widgets from the library to any free cell and stretch them from the corner.",
  mk2t: "Start from a template", mk2p: "Gamer, Music, Work or Stream: a full page in one click, ready to tweak.",
  mk3t: "It arrives instantly", mk3p: "When you save, the phone updates on its own. No reloading, no pairing again.",
  privTitle: "Secure and yours",
  secLead: "A panel that can press keys on your PC has to be hard for anyone else to use. Here's how we protect it:",
  g1t: "Only your phones", g1p: "Each phone pairs once with a PIN that only shows on your PC. Unpaired, the panel doesn't answer.",
  g2t: "Impossible to guess", g2p: "After 10 wrong PINs, pairing pauses, and the pause grows up to 15 minutes. Trying every PIN would take about two years.",
  g3t: "Other sites can't use it", g3p: "A malicious page open on your phone or PC can't send it commands, or trick it with another domain name.",
  g4t: "Sensitive things stay on the PC", g4p: "The PIN, the full editor and the Spotify, Discord or Steam connections only open on the PC itself.",
  p1t: "No cloud, no accounts", p1p: "Everything runs on your PC. Nothing leaves it unless a feature needs it, like the weather.",
  g6t: "Open and tested", g6p: "Open source under the MIT license, with automated tests for every one of these protections.",
  atkT: "We attacked it ourselves, from another device on the same Wi‑Fi:",
  atk1: "PINs tried in 20 seconds", atk2: "hits: the lock stopped 7,793", atk3: "unauthorized accesses refused",
  secNote: "Use it on your home Wi‑Fi. Inside your network the connection isn't encrypted, so on shared networks (cafés, campus) close Oldeck or mark that network as Public in Windows.",
  lightTitle: "Genuinely light",
  lightLead: "Oldeck stays in the background without you noticing. Measured on a Windows 11 PC with the panel open on the phone:",
  l1: "of RAM on the PC, counting the agent and the Windows helper. Less than one Chrome tab.",
  l2: "of a single CPU core, with live data updating.",
  l3: "of mobile data: the phone talks to the PC over your Wi‑Fi, not the internet.",
  l4: "is all the phone downloads from the PC, once.",
  lightNote: "Only what a feature needs goes online: the weather, the ping and, if you connect them, Spotify, Discord and League of Legends stats. The speed test uses data only when you run it.",
  instTitle: "Install it on your PC",
  instLead: "You need Windows 10 or 11 and about five minutes. Commands go in PowerShell.",
  i1t: "Install Bun", i1p: "It's the runtime Oldeck runs on.",
  i2t: "Download Oldeck", i2p: "With Git, or download the ZIP from GitHub and unzip it.",
  i3t: "Install and start", i3p: "The console shows the address for the phone, the PIN and the QR.",
  i4t: "Connect the phone",
  i4p: "Scan it with the phone on the same Wi‑Fi. If it doesn't load, set your network to <b>Private</b> in Settings → Network & internet and allow Bun through the firewall when Windows asks.",
  i5t: "Start with Windows (optional)",
  i5p: "It runs with no window: its icon stays in the notification area. One click opens the QR; right-click for the editor or to quit Oldeck.",
  readme: "Full guide and troubleshooting", license: "Open source, MIT license",
  close: "Close",
  noAgentT: "We couldn't reach Oldeck on this PC",
  noAgentP: "The panel lives on your PC, not on this page. If you don't have it yet, install it and start it once. If it's already running, your browser may be blocking access to localhost: open it directly.",
  d1: "Install Bun and download Oldeck.",
  d2: "In the Oldeck folder, run <code>bun install</code> and <code>bun run start</code>.",
  d3: "Come back here and press Try again.",
  seeSteps: "See the full steps", retry: "Try again", anyway: "It's running: open it",
};
const RUNTIME = {
  es: {
    before: (n, s) => `Alt+Tab ×${n} · ${s} s`, after: (n) => (n ? "1 toque · 0,3 s" : "0 toques"),
    copied: "Copiado", copyFail: "No se pudo copiar", copy: "Copiar", checking: "Buscando Oldeck…", lang: "English", langShort: "EN",
    phoneT: "Abre el panel desde el QR del PC",
    phoneP: "El panel corre en tu PC, no en internet. Arranca Oldeck en el PC y escanea con este teléfono el QR que muestra la consola (o la página localhost:7420/pair en el PC).",
    pages: ["Código", "Música", "Partida"],
  },
  en: {
    before: (n, s) => `Alt+Tab ×${n} · ${s.replace(",", ".")} s`, after: (n) => (n ? "1 tap · 0.3 s" : "0 taps"),
    copied: "Copied", copyFail: "Couldn't copy", copy: "Copy", checking: "Looking for Oldeck…", lang: "Español", langShort: "ES",
    phoneT: "Open the panel from the PC's QR",
    phoneP: "The panel runs on your PC, not on the internet. Start Oldeck on the PC and scan the QR its console shows (or the localhost:7420/pair page on the PC) with this phone.",
    pages: ["Code", "Music", "Match"],
  },
};
const ES = {};
$$("[data-i18n]").forEach((el) => (ES[el.dataset.i18n] = el.textContent));
$$("[data-i18n-html]").forEach((el) => (ES[el.dataset.i18nHtml] = el.innerHTML));
$$("[data-i18n-aria]").forEach((el) => (ES[el.dataset.i18nAria] = el.getAttribute("aria-label")));
const ES_TITLE = document.title;

let lang = localStorage.getItem("oldeck.lang") || (navigator.language.toLowerCase().startsWith("es") ? "es" : "en");
const t = () => RUNTIME[lang];
function applyLang() {
  const d = lang === "es" ? ES : EN;
  document.documentElement.lang = lang;
  $$("[data-i18n]").forEach((el) => (el.textContent = d[el.dataset.i18n] ?? ES[el.dataset.i18n]));
  $$("[data-i18n-html]").forEach((el) => (el.innerHTML = d[el.dataset.i18nHtml] ?? ES[el.dataset.i18nHtml]));
  $$("[data-i18n-aria]").forEach((el) => el.setAttribute("aria-label", d[el.dataset.i18nAria] ?? ES[el.dataset.i18nAria]));
  $$(".copy").forEach((b) => b.setAttribute("aria-label", t().copy));
  document.title = lang === "es" ? ES_TITLE : "Oldeck: your old phone, your PC's panel";
  const b = $("#lang");
  b.textContent = t().langShort;
  b.setAttribute("aria-label", t().lang);
  b.lang = lang === "es" ? "en" : "es";
}
$("#lang").addEventListener("click", () => {
  lang = lang === "es" ? "en" : "es";
  localStorage.setItem("oldeck.lang", lang);
  applyLang();
  resetRace();
});
applyLang();

/* ---------- the hero race: seven Alt+Tabs against one tap ---------- */
const TRACKS = ["Lofi beats · Chillhop", "Midnight drive · Synthwave", "Rain on glass · Ambient"];
let track = 0;
const race = $("#race");
function resetRace() {
  $("#tally-before").textContent = t().before(0, "0");
  $("#tally-after").textContent = t().after(0);
}
function show(finalState) {
  // reduced motion: the outcome, no race
  $("#tally-before").textContent = t().before(7, "9,1");
  $("#tally-after").textContent = t().after(1);
  if (finalState) $("#ph-ok").classList.add("show");
}
async function runRace() {
  const wins = $$(".win", race);
  const tabs = $$("#switcher i");
  const cursor = $("#cursor");
  for (;;) {
    while (document.hidden || !inView) await sleep(400);
    resetRace();
    wins.forEach((w) => w.classList.remove("front"));
    $("#ph-ok").classList.remove("show");
    cursor.style.left = "70%";
    cursor.style.top = "70%";
    await sleep(700);
    // the phone: one tap and it's done
    const next = $("#ph-next");
    next.classList.add("pressed");
    await sleep(200);
    next.classList.remove("pressed");
    track = (track + 1) % TRACKS.length;
    $("#ph-track").textContent = TRACKS[track];
    $(".np .art").classList.toggle("swap");
    $("#tally-after").textContent = t().after(1);
    $("#ph-ok").classList.add("show");
    // the PC: hunt for the music window
    $("#switcher").classList.add("show");
    for (let i = 1; i <= 7; i++) {
      tabs.forEach((x, j) => x.classList.toggle("on", j === i % tabs.length));
      wins.forEach((w, j) => w.classList.toggle("front", j === i % (wins.length - 1)));
      $("#tally-before").textContent = t().before(i, (i * 1.3).toFixed(1).replace(".", ","));
      await sleep(620);
    }
    $("#switcher").classList.remove("show");
    wins.forEach((w) => w.classList.toggle("front", w.classList.contains("w-music")));
    cursor.style.left = "88%";
    cursor.style.top = "56%";
    await sleep(700);
    $("#mon-next").classList.add("flash");
    $("#mon-track").textContent = TRACKS[track];
    await sleep(300);
    $("#mon-next").classList.remove("flash");
    await sleep(2600);
  }
}
let inView = true;
new IntersectionObserver(([e]) => (inView = e.isIntersecting)).observe(race);
resetRace();
if (still) show(true);
else runRace();

/* ---------- the follow-the-app demo ---------- */
const FOLLOW = [
  { icon: "brand-vscode", app: "VS Code", cats: ["sys", "ai", "", "sys", "", "ai"] },
  { icon: "brand-spotify", app: "Spotify", cats: ["med", "med", "med", "med", "", "med"] },
  { icon: "sword", app: "League of Legends", cats: ["game", "game", "", "game", "sys", ""] },
];
const follow = $("#follow");
let f = 0;
function paintFollow() {
  const s = FOLLOW[f];
  $(".f-mon use", follow).setAttribute("href", `assets/icons.svg#${s.icon}`);
  $(".f-mon span", follow).textContent = s.app;
  $(".f-phone b", follow).textContent = t().pages[f];
  $$(".f-phone .mini i", follow).forEach((el, i) => (el.className = s.cats[i]));
  follow.classList.remove("swap");
  void follow.offsetWidth; // restart the animation
  follow.classList.add("swap");
}
paintFollow();
if (!still) setInterval(() => !document.hidden && ((f = (f + 1) % FOLLOW.length), paintFollow()), 2600);

/* ---------- a QR-looking pattern for the console shot (decorative) ---------- */
(() => {
  const n = 21;
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const finder = (r, c) => {
    for (const [fr, fc] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      const y = r - fr, x = c - fc;
      if (y >= 0 && y < 7 && x >= 0 && x < 7) return y === 0 || y === 6 || x === 0 || x === 6 || (y >= 2 && y <= 4 && x >= 2 && x <= 4) ? 1 : 0;
      if (y >= -1 && y <= 7 && x >= -1 && x <= 7) return 0;
    }
    return null;
  };
  let html = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const fv = finder(r, c);
    html += (fv ?? (rnd() > 0.52 ? 1 : 0)) ? "<i></i>" : '<i class="o"></i>';
  }
  $("#qr").innerHTML = html;
})();

/* ---------- copy buttons ---------- */
const toast = (msg) => {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("show"), 1800);
};
$$(".copy").forEach((b) =>
  b.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(b.previousElementSibling.textContent);
      b.classList.add("done");
      $("use", b).setAttribute("href", "assets/icons.svg#check");
      toast(t().copied);
      setTimeout(() => (b.classList.remove("done"), $("use", b).setAttribute("href", "assets/icons.svg#copy")), 1600);
    } catch {
      toast(t().copyFail);
    }
  }),
);

/* ---------- "Open the panel": go to the local agent, or explain how to set it up ---------- */
const dialog = $("#setup");
const onPhone = () => matchMedia("(pointer: coarse)").matches && innerWidth < 1024;
// shortcut: assumes the default port 7420; a custom port needs the "open anyway" link
async function agentRunning() {
  try {
    // no-cors: the answer is opaque, but it only resolves when something is listening on the PC
    await fetch(`${PANEL}api/me`, { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(1500) });
    return true;
  } catch {
    return false;
  }
}
async function openPanel(e) {
  e?.preventDefault();
  const btn = $("#open-panel");
  if (onPhone()) return explain(true);
  btn.setAttribute("aria-busy", "true");
  const ok = await agentRunning();
  btn.removeAttribute("aria-busy");
  if (ok) location.href = PANEL;
  else explain(false);
}
function explain(phone) {
  const d = lang === "es" ? ES : EN;
  $("#setup-title").textContent = phone ? t().phoneT : d.noAgentT;
  $("#setup-msg").textContent = phone ? t().phoneP : d.noAgentP;
  $("#setup-retry").hidden = phone;
  $("#setup-anyway").hidden = phone;
  $$(".setup-steps li")[2].hidden = phone; // "come back and try again" only applies on the PC
  if (!dialog.open) dialog.showModal();
}
$("#open-panel").addEventListener("click", openPanel);
$("#setup-retry").addEventListener("click", async () => {
  const b = $("#setup-retry");
  b.setAttribute("aria-busy", "true");
  const ok = await agentRunning();
  b.removeAttribute("aria-busy");
  if (ok) location.href = PANEL;
  else toast(lang === "es" ? "Todavía no responde en localhost:7420" : "Still no answer on localhost:7420");
});
$("#setup-steps").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (e) => e.target === dialog && dialog.close());
