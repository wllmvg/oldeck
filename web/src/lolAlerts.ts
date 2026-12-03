import type { LolGame, LolPlayer } from "./types";

export type LolAlertCode = "dragon" | "baron" | "rivalDead" | "junglerDead" | "flash" | "ahead" | "behind";
export interface LolAlert {
  /** stable for one event, so a pop-up shows once */
  id: string;
  code: LolAlertCode;
  /** the champion it is about */
  champ?: string;
  seconds?: number;
  /** gold in items over or under the rival */
  gold?: number;
  levels?: number;
  /** worth interrupting the game for */
  popup: boolean;
}

const FLASH = 300;
const WARN = 60; // objectives show up in the feed this far ahead
const GAP = 700; // item gold that makes a fight one-sided

const bucket = (s: number) => (s <= 30 ? 30 : 60);

/** What matters right now, most urgent first. `flashAt` holds the game time you saw each enemy use Flash. */
export function alertsFrom(g: LolGame, rival: LolPlayer | undefined, flashAt: Record<string, number> = {}): LolAlert[] {
  const out: LolAlert[] = [];
  const me = g.allies.find((p) => p.me);
  for (const [code, s] of [["dragon", g.dragon], ["baron", g.baron]] as const)
    if (s !== null && s <= WARN) out.push({ id: `${code}-${g.time + s}-${bucket(s)}`, code, seconds: s, popup: true });
  if (rival?.dead) out.push({ id: `dead-${rival.key}-${rival.deaths}`, code: "rivalDead", champ: rival.key, seconds: rival.respawn, popup: true });
  const jungler = g.enemies.find((p) => p.position === "jungle");
  if (jungler?.dead && jungler !== rival) out.push({ id: `dead-${jungler.key}-${jungler.deaths}`, code: "junglerDead", champ: jungler.key, seconds: jungler.respawn, popup: true });
  for (const p of g.enemies) {
    const left = flashAt[p.key] !== undefined ? flashAt[p.key]! + FLASH - g.time : 0;
    if (left > 0) out.push({ id: `flash-${p.key}-${flashAt[p.key]}`, code: "flash", champ: p.key, seconds: left, popup: false });
  }
  if (me && rival) {
    const gold = me.itemGold - rival.itemGold;
    const levels = me.level - rival.level;
    if ((gold >= GAP && levels >= 0) || (levels >= 2 && gold >= 0)) out.push({ id: `ahead-${rival.key}`, code: "ahead", champ: rival.key, gold, levels, popup: false });
    else if ((gold <= -GAP && levels <= 0) || (levels <= -2 && gold <= 0)) out.push({ id: `behind-${rival.key}`, code: "behind", champ: rival.key, gold, levels, popup: false });
  }
  return out;
}
