import { parseCombo } from "./keys";

/** How to find each call app's window and its own mute and deafen shortcuts. */
export const CALL_APPS = {
  discord: { procs: ["Discord"], prefer: "", strict: false, keys: { mute: "ctrl+shift+m", deafen: "ctrl+shift+d" } },
} as const;
export type CallKey = "mute" | "deafen";
export const isCallKey = (v: unknown): v is CallKey => v === "mute" || v === "deafen";
export type CallApp = keyof typeof CALL_APPS;
export const isCallApp = (v: unknown): v is CallApp => typeof v === "string" && Object.hasOwn(CALL_APPS, v);
export const callArgs = (app: CallApp, what: CallKey = "mute") => {
  const { keys, ...find } = CALL_APPS[app];
  return { ...find, vks: parseCombo(keys[what])! };
};

/**
 * A registry key under ConsentStore → an app name.
 * "C:#Program Files#Zoom#bin#Zoom.exe" → "Zoom", "MSTeams_8wekyb3d8bbwe" → "MSTeams".
 */
export function consentApp(key: string) {
  return key.includes("#") ? key.split("#").pop()!.replace(/\.exe$/i, "") : key.split("_")[0]!;
}
