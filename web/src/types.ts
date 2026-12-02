// The phone's view of the agent's layout (src/agent/layout.ts owns the source of truth and its validation).
export type { Item, Layout, Page } from "../../src/agent/layout";

export interface Me {
  paired: boolean;
  pcName: string;
  lang: string;
}
export type { AudioSession, LiveState, MediaInfo } from "../../src/agent/live";
