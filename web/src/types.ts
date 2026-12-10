// The phone's view of the agent's layout (src/agent/layout.ts owns the source of truth and its validation).
export type { Action, Category, Item, Layout, Page, Step, WidgetKind } from "../../src/agent/layout";

export interface Me {
  paired: boolean;
  /** the browser runs on the PC itself */
  local: boolean;
  pcName: string;
  lang: string;
}
export type { AudioSession, LiveState, MediaInfo } from "../../src/agent/live";
export type { PhoneSettings } from "../../src/agent/config";
export type { ChatLine, ClaudeSummary, SessionInfo, Usage } from "../../src/agent/claude";
export type { Ask } from "../../src/agent/asks";
export type { DiscordMember, DiscordSound, DiscordState } from "../../src/agent/discord";
export type { SteamDownload, SteamFriend, SteamState } from "../../src/agent/steam";
export type { Drive, Storage } from "../../src/agent/live";
export type { NetState, PingStats, Wifi } from "../../src/agent/net";
export type { LolGame, LolPick, LolPlayer, LolSelect, LolState } from "../../src/agent/lol";
export type { Advice as LolAdvice, Champion as LolChampion, LolBuild, MyChampion as LolMine, PickOption as LolPickOption, Position as LolPosition, RivalTag as LolRivalTag } from "../../src/agent/opgg";
export type { Lyrics, Playing, PlaylistInfo, SpotifyState, Track as SpotifyTrack } from "../../src/agent/spotify";
