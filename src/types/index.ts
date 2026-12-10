/** Mirrors `src-tauri/src/models.rs` (serde rename_all = "camelCase"). */
export interface Game {
  id: string;
  title: string;
  sortTitle: string | null;
  launchType: "exe" | "url";
  exePath: string | null;
  launchUrl: string | null;
  workingDir: string | null;
  launchArgs: string | null;
  trackProcess: string | null;
  runAsAdmin: boolean;
  steamAppId: number | null;
  sgdbGameId: number | null;
  newsSource: "steam" | "web" | "off";
  favorite: boolean;
  hidden: boolean;
  addedAt: number;
  lastPlayedAt: number | null;
  totalPlaytimeSecs: number;
  metadataStatus: "pending" | "done" | "not_found" | "error";
  updatedAt: number;
}

export interface GameInput {
  title: string;
  launchType: "exe" | "url";
  exePath: string | null;
  launchUrl: string | null;
  workingDir: string | null;
  launchArgs: string | null;
  trackProcess: string | null;
  runAsAdmin: boolean;
  steamAppId: number | null;
  sgdbGameId: number | null;
  newsSource: "steam" | "web" | "off";
}

export interface GamePatch {
  title?: string;
  exePath?: string;
  launchUrl?: string;
  workingDir?: string;
  launchArgs?: string;
  trackProcess?: string;
  runAsAdmin?: boolean;
  steamAppId?: number;
  sgdbGameId?: number;
  newsSource?: "steam" | "web" | "off";
}

export interface ShortcutInfo extends GameInput {}

export interface LaunchResult {
  sessionId: number | null;
  pid: number | null;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  windowTitle: string;
}

export interface DayPlaytime {
  date: string;
  secs: number;
}

export interface PlaytimeStats {
  totalSecs: number;
  sessionCount: number;
  weekSecs: number;
  last14Days: DayPlaytime[];
}

export interface AppErrorPayload {
  code: string;
  message: string;
}

export type Settings = Record<string, string | number | boolean | null>;
