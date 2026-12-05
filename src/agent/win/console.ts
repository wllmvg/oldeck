// A click in a console window starts a text selection ("Seleccionar …" in its title) and pauses every write to that
// console until Esc. console.log then blocks the whole agent: phones, Claude's hooks, everything. Turn that mode off.
import { dlopen, FFIType } from "bun:ffi";

const QUICK_EDIT = 0x40;
const EXTENDED_FLAGS = 0x80; // needed for the QUICK_EDIT bit to take effect

/** The console's input mode after the change, or null when there is no console (autostart runs headless). */
export function noQuickEdit(): number | null {
  if (process.platform !== "win32") return null;
  const k = dlopen("kernel32.dll", {
    GetStdHandle: { args: [FFIType.i32], returns: FFIType.ptr },
    GetConsoleMode: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.bool },
    SetConsoleMode: { args: [FFIType.ptr, FFIType.u32], returns: FFIType.bool },
  });
  try {
    const input = k.symbols.GetStdHandle(-10); // STD_INPUT_HANDLE
    const mode = new Uint32Array(1);
    if (!input || !k.symbols.GetConsoleMode(input, mode)) return null; // not a console: a pipe or a file
    k.symbols.SetConsoleMode(input, (mode[0]! & ~QUICK_EDIT) | EXTENDED_FLAGS);
    k.symbols.GetConsoleMode(input, mode);
    return mode[0]!;
  } finally {
    k.close();
  }
}
