/** Keeps the phone's screen on while the panel is open. */
let lock: { released: boolean } | null = null;
let video: HTMLVideoElement | null = null;

const native = async () => {
  if (!("wakeLock" in navigator) || (lock && !lock.released)) return;
  try {
    lock = await (navigator as Navigator & { wakeLock: { request(t: "screen"): Promise<{ released: boolean }> } }).wakeLock.request("screen");
  } catch {
    lock = null; // hidden page or a browser policy; the next tap tries again
  }
};

// shortcut: over plain http (the panel on the Wi-Fi) browsers hide the Wake Lock API, so a playing video that
// fills the screen behind the panel holds it instead; serving the panel over https would make this unnecessary
const fallback = () => {
  if (video) return void video.play().catch(() => {});
  const canvas = Object.assign(document.createElement("canvas"), { width: 2, height: 2 });
  const g = canvas.getContext("2d")!;
  let dark = false;
  // a new frame every second keeps the stream "playing"; the two shades of black can't be told apart
  setInterval(() => {
    g.fillStyle = (dark = !dark) ? "#000" : "#010101";
    g.fillRect(0, 0, 2, 2);
  }, 1000);
  const stream = canvas.captureStream(1);
  try {
    // a silent sound track too: some browsers only hold the screen for videos that have audio
    const ac = new AudioContext();
    const out = ac.createMediaStreamDestination();
    const mute = ac.createGain();
    mute.gain.value = 0;
    const osc = ac.createOscillator();
    osc.connect(mute).connect(out);
    osc.start();
    stream.addTrack(out.stream.getAudioTracks()[0]!);
  } catch {
    /* no Web Audio: the video alone */
  }
  video = Object.assign(document.createElement("video"), { className: "awake", playsInline: true, srcObject: stream });
  video.setAttribute("aria-hidden", "true");
  video.setAttribute("tabindex", "-1");
  document.body.prepend(video);
  video.play().catch(() => {});
};

/** Call from a tap: browsers only start the fallback's playback from one. */
export function keepAwake() {
  if (isSecureContext && "wakeLock" in navigator) return void native();
  fallback();
}

// the system drops the lock when the page is hidden; take it back on return
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (lock) native();
  else video?.play().catch(() => {});
});
