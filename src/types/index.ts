/** Mirrors `src-tauri/src/models.rs` (serde rename_all = "camelCase"). */
export interface Game {
  id: string;
  title: string;
  sortTitle: string | null;
  launchType: "exe" | "url" | "rom";
  exePath: string | null;
  launchUrl: string | null;
  romPath: string | null;
  system: string | null;
  emulatorPath: string | null;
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
  description: string | null;
  developer: string | null;
  releaseYear: number | null;
  userRating: number;
  status: GameStatus;
  notes: string | null;
  tags: string[];
  savePath: string | null;
  launchPresets: string | null;
  inputEnabled: boolean;
  inputProfile: string | null;
  anticheatDetected: boolean;
  anticheatDetail: string | null;
  anticheatCheckedAt: number | null;
  collectionIds: string[];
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
  source: "keyring" | "settings" | "bundled" | null;
}

export interface GameInput {
  title: string;
  launchType: "exe" | "url" | "rom";
  exePath: string | null;
  launchUrl: string | null;
  romPath?: string | null;
  system?: string | null;
  emulatorPath?: string | null;
  workingDir: string | null;
  launchArgs: string | null;
  trackProcess: string | null;
  runAsAdmin: boolean;
  steamAppId: number | null;
  sgdbGameId: number | null;
  newsSource: "steam" | "web" | "off";
  description?: string | null;
  developer?: string | null;
  releaseYear?: number | null;
  userRating?: number;
  status?: GameStatus;
  notes?: string | null;
  tags?: string[];
  savePath?: string | null;
  launchPresets?: string | null;
  inputEnabled?: boolean;
  inputProfile?: string | null;
  anticheatDetected?: boolean;
}

export interface GamePatch {
  title?: string;
  exePath?: string;
  launchUrl?: string;
  romPath?: string | null;
  system?: string | null;
  emulatorPath?: string | null;
  workingDir?: string;
  launchArgs?: string;
  trackProcess?: string;
  runAsAdmin?: boolean;
  steamAppId?: number;
  sgdbGameId?: number;
  newsSource?: "steam" | "web" | "off";
  description?: string;
  developer?: string;
  releaseYear?: number;
  userRating?: number;
  status?: GameStatus;
  notes?: string;
  tags?: string[];
  savePath?: string;
  launchPresets?: string;
  inputEnabled?: boolean;
  inputProfile?: string | null;
  anticheatDetected?: boolean;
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

export interface WifiStatus {
  connected: boolean;
  ssid: string | null;
  signalPercent: number | null;
  band: string | null;
  channel: number | null;
  state: string | null;
}

export interface AppErrorPayload {
  code: string;
  message: string;
}

export type Settings = Record<string, string | number | boolean | null>;

export type GameStatus = "owned" | "backlog" | "playing" | "completed" | "abandoned";

export interface Collection {
  id: string;
  name: string;
  createdAt: number;
}

export interface DetectedGame {
  title: string;
  launchType: "exe" | "url";
  exePath: string | null;
  launchUrl: string | null;
  workingDir: string | null;
  launchArgs: string | null;
  steamAppId: number | null;
  source: string;
}

export interface HealthItem {
  id: string;
  title: string;
  detail: string;
}

export interface DuplicateGroup {
  title: string;
  detail: string;
  count: number;
  ids: string[];
}

export interface LibraryHealth {
  missing: HealthItem[];
  missingArtwork: HealthItem[];
  neverPlayed: HealthItem[];
  duplicates: DuplicateGroup[];
}

export interface LaunchPreset {
  name: string;
  args: string;
}

export interface AchievementSummary {
  unlocked: number;
  total: number;
  recent: string[];
}

export interface SteamKeyStatus {
  hasKey: boolean;
  source: string | null;
  steamId: string | null;
}

/** One named source (for example "key:KeyW" or "mouse:left") to one target. */
export interface InputBinding {
  source: string;
  target: string;
}

export interface InputPadMapping {
  device: string;
  bindings: InputBinding[];
}

export type InputPhysicalMode = "off" | "virtual" | "keys";

/** Mirrors the Rust InputProfile (serde rename_all = "camelCase"). */
export interface InputProfile {
  bindings: InputBinding[];
  mouseSensitivity: number;
  mouseDeadzone: number;
  mouseCurve: number;
  mouseReturnHalfLifeMs: number;
  physicalMode: InputPhysicalMode;
  padDeadzone: number;
  padMappings: InputPadMapping[];
}

export interface InputStatus {
  running: boolean;
  gameId: string | null;
  testMode: boolean;
  slot: number | null;
  elevatedWarning: boolean;
  padError: string | null;
  physicalError: string | null;
  physicalDevices: string[];
  viiperRunning: boolean;
  viiperFound: boolean;
  usbipFound: boolean;
  usbipDriverInstalled: boolean;
  hidhideInstalled: boolean;
}

export type RuntimeKind = "directx" | "vcX64" | "vcX86";

/** Installed/bundled state of the game runtimes Stash can install (Settings). */
export interface RuntimeStatus {
  directxLegacy: boolean;
  vcX64: boolean;
  vcX86: boolean;
  directxBundled: boolean;
  vcX64Bundled: boolean;
  vcX86Bundled: boolean;
}

export interface InputPreflight {
  physicalSlots: number[];
  virtualSlot: number | null;
  anticheatDetected: boolean;
  anticheatDetail: string | null;
  anticheatUnknown: boolean;
}
