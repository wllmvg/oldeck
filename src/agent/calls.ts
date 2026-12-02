import { parseCombo } from "./keys";

/** How to find each call app's window and its own mute shortcut. */
export const CALL_APPS = {
  discord: { procs: ["Discord"], prefer: "", strict: false, keys: "ctrl+shift+m" },
} as const;
export type CallApp = keyof typeof CALL_APPS;
export const isCallApp = (v: unknown): v is CallApp => typeof v === "string" && Object.hasOwn(CALL_APPS, v);
export const callArgs = (app: CallApp) => {
  const { keys, ...find } = CALL_APPS[app];
  return { ...find, vks: parseCombo(keys)! };
};

/**
 * A registry key under ConsentStore → an app name.
 * "C:#Program Files#Zoom#bin#Zoom.exe" → "Zoom", "MSTeams_8wekyb3d8bbwe" → "MSTeams".
 */
export function consentApp(key: string) {
  return key.includes("#") ? key.split("#").pop()!.replace(/\.exe$/i, "") : key.split("_")[0]!;
}
