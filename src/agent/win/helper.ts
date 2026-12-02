import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Subprocess } from "bun";
import { dataDir } from "../config";
import script from "./helper.ps1" with { type: "text" };

type Pending = { resolve: (v: any) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> };

/**
 * One long-lived Windows PowerShell process that does the native work (SendInput, Core Audio, media session).
 * Started on first use; restarted on the next call if it dies.
 */
export class WinHelper {
  private proc?: Subprocess<"pipe", "pipe", "pipe">;
  private ready?: Promise<void>;
  private pending = new Map<number, Pending>();
  private lastId = 0;

  private start(): Promise<void> {
    const dir = dataDir();
    mkdirSync(dir, { recursive: true });
    const path = join(dir, "helper.ps1");
    // the BOM makes Windows PowerShell 5.1 read the file as UTF-8
    writeFileSync(path, "﻿" + script);
    // -MTA: in the default single-threaded apartment Windows refuses ISimpleAudioVolume on audio sessions
    const proc = Bun.spawn(["powershell.exe", "-MTA", "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      windowsHide: true,
    });
    this.proc = proc;
    let markReady!: () => void;
    const ready = new Promise<void>((ok) => (markReady = ok));
    this.pending.set(0, { resolve: () => markReady(), reject: () => {}, timer: setTimeout(() => {}, 0) });
    this.read(proc);
    proc.exited.then((code) => {
      if (this.proc === proc) {
        this.proc = undefined;
        this.ready = undefined;
      }
      for (const p of this.pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error(`Windows helper stopped (exit code ${code}).`));
      }
      this.pending.clear();
    });
    new Response(proc.stderr).text().then((t) => t.trim() && console.error(`[helper] ${t.trim()}`));
    // compiling the C# part takes a moment on first start
    return Promise.race([ready, Bun.sleep(20_000).then(() => Promise.reject(new Error("Windows helper did not start.")))]);
  }

  private async read(proc: Subprocess<"pipe", "pipe", "pipe">) {
    const decoder = new TextDecoder();
    let buf = "";
    for await (const chunk of proc.stdout) {
      buf += decoder.decode(chunk, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let msg: { id: number; ok: boolean; result?: unknown; error?: string };
        try {
          msg = JSON.parse(line);
        } catch {
          console.error(`[helper] ${line}`);
          continue;
        }
        const p = this.pending.get(msg.id);
        if (!p) continue;
        this.pending.delete(msg.id);
        clearTimeout(p.timer);
        msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error ?? "Windows helper error"));
      }
    }
  }

  async call<T = unknown>(cmd: string, args: Record<string, unknown> = {}, timeoutMs = 5000): Promise<T> {
    if (!this.proc) this.ready = this.start();
    await this.ready;
    const proc = this.proc!;
    const id = ++this.lastId;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Windows helper did not answer "${cmd}" in time.`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      proc.stdin.write(JSON.stringify({ id, cmd, ...args }) + "\n");
      proc.stdin.flush();
    });
  }

  stop() {
    this.proc?.kill();
  }
}
