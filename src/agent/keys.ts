// Windows virtual-key codes by the names layout.json uses ("ctrl+shift+esc", "win+alt+g").
const NAMES: Record<string, number> = {
  ctrl: 0x11, control: 0x11, shift: 0x10, alt: 0x12, win: 0x5b, meta: 0x5b,
  enter: 0x0d, return: 0x0d, esc: 0x1b, escape: 0x1b, tab: 0x09, space: 0x20, backspace: 0x08,
  delete: 0x2e, del: 0x2e, insert: 0x2d, home: 0x24, end: 0x23, pageup: 0x21, pagedown: 0x22,
  up: 0x26, down: 0x28, left: 0x25, right: 0x27, printscreen: 0x2c, capslock: 0x14, menu: 0x5d,
  playpause: 0xb3, next: 0xb0, prev: 0xb1, stop: 0xb2, mute: 0xad, volumedown: 0xae, volumeup: 0xaf,
};
for (let i = 0; i < 26; i++) NAMES[String.fromCharCode(97 + i)] = 0x41 + i;
for (let i = 0; i < 10; i++) NAMES[String(i)] = 0x30 + i;
for (let i = 1; i <= 24; i++) NAMES[`f${i}`] = 0x6f + i;
// shortcut: punctuation keys (, . - ...) move with the keyboard layout, so they are left out; add OEM codes if a shortcut needs one

export const MEDIA_COMMANDS = ["playpause", "next", "prev", "stop", "mute", "volumeup", "volumedown"] as const;
export type MediaCommand = (typeof MEDIA_COMMANDS)[number];

/** "ctrl+shift+esc" → [0x11, 0x10, 0x1b], or null when a name is unknown. */
export function parseCombo(combo: string): number[] | null {
  const parts = combo.toLowerCase().split("+").map((p) => p.trim());
  if (parts.length === 0 || parts.length > 5 || parts.some((p) => !Object.hasOwn(NAMES, p))) return null;
  return parts.map((p) => NAMES[p]!);
}

export const mediaKey = (c: MediaCommand) => NAMES[c]!;
