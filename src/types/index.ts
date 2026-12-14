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
  artwork: Artwork[];
  unreadNews: boolean;
}

export type ArtworkKind = "grid" | "wide" | "hero" | "logo" | "icon";

export interface Artwork {
  kind: ArtworkKind;
  source: "sgdb" | "local";
  remoteId: number | null;
  remoteUrl: string | null;
  localPath: string;
  thumbPath: string | null;
  width: number | null;
  height: number | null;
  updatedAt: number;
}

export interface SgdbGame {
  id: number;
  name: string;
  releaseDate: number | null;
  year: number | null;
  thumb: string | null;
}

export interface ArtworkOption {
  id: number;
  thumb: string;
  url: string;
  width: number;
  height: number;
  style: string | null;
  score: number;
  mime: string | null;
}

export interface ArtworkOptions {
  items: ArtworkOption[];
  hasMore: boolean;
  sgdbGameId: number;
}

export type ArtworkSource =
  | { type: "sgdb"; remoteId: number; remoteUrl: string }
  | { type: "local"; path: string };

export interface KeyStatus {
  hasKey: boolean;
  source: "keyring" | "settings" | null;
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

export interface NewsItem {
  id: string;
  gameId: string;
  title: string;
  url: string;
  author: string | null;
  sourceLabel: string | null;
  isOfficial: boolean;
  summary: string | null;
  imageUrl: string | null;
  publishedAt: number;
  fetchedAt: number;
  read: boolean;
}

export interface NewsResponse {
  items: NewsItem[];
  lastFetchedAt: number | null;
}

export interface SpotifyStatus {
  connected: boolean;
  clientId: string | null;
}

export interface NowPlaying {
  isPlaying: boolean;
  title: string;
  artists: string[];
  albumArt: string | null;
  progressMs: number;
  durationMs: number;
  volumePercent: number | null;
  deviceName: string | null;
  deviceType: string | null;
}

export interface WifiStatus {
  connected: boolean;
  ssid: string | null;
  signalPercent: number | null;
  state: string | null;
}

export interface AppErrorPayload {
  code: string;
  message: string;
}

export type Settings = Record<string, string | number | boolean | null>;
