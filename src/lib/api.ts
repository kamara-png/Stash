import { invoke } from "./invoke";
import type {
  AchievementSummary,
  ArtworkOptions,
  ArtworkSource,
  Collection,
  DetectedGame,
  Game,
  GameInput,
  GamePatch,
  InputPreflight,
  InputProfile,
  InputStatus,
  KeyStatus,
  LaunchResult,
  LibraryHealth,
  NewsResponse,
  PlaytimeStats,
  ProcessInfo,
  RuntimeKind,
  RuntimeStatus,
  Settings,
  SteamKeyStatus,
  WifiStatus,
  SgdbGame,
  ShortcutInfo,
} from "../types";

export const api = {
  listGames: () => invoke<Game[]>("list_games"),
  getGame: (id: string) => invoke<Game>("get_game", { id }),
  addGame: (input: GameInput) => invoke<Game>("add_game", { input }),
  updateGame: (id: string, patch: GamePatch) =>
    invoke<Game>("update_game", { id, patch }),
  removeGame: (id: string) => invoke<void>("remove_game", { id }),
  setFavorite: (id: string, value: boolean) =>
    invoke<void>("set_favorite", { id, value }),
  setHidden: (id: string, value: boolean) =>
    invoke<void>("set_hidden", { id, value }),
  resolveShortcut: (path: string) =>
    invoke<ShortcutInfo>("resolve_shortcut", { path }),
  suggestTitle: (exePath: string) =>
    invoke<string>("suggest_title", { exePath }),
  openInstallFolder: (id: string) =>
    invoke<void>("open_install_folder", { id }),
  launchGame: (
    id: string,
    argsOverride?: string,
    inputLaunchAnyway?: boolean | null,
    inputAnticheatConfirmed?: boolean | null,
  ) =>
    invoke<LaunchResult>("launch_game", {
      id,
      argsOverride: argsOverride ?? null,
      inputLaunchAnyway: inputLaunchAnyway ?? null,
      inputAnticheatConfirmed: inputAnticheatConfirmed ?? null,
    }),
  inputStatus: () => invoke<InputStatus>("input_status"),
  inputPreflight: (gameId: string) =>
    invoke<InputPreflight>("input_preflight", { gameId }),
  inputGetProfile: (gameId: string) =>
    invoke<InputProfile>("input_get_profile", { gameId }),
  inputSetProfile: (gameId: string, profile: InputProfile) =>
    invoke<InputProfile>("input_set_profile", { gameId, profile }),
  inputStartTest: () => invoke<InputStatus>("input_start_test"),
  inputStop: () => invoke<void>("input_stop"),
  inputInstallUsbip: () => invoke<void>("input_install_usbip"),
  inputDetectPads: () => invoke<string[]>("input_detect_pads"),
  inputPadCaptureStart: (device: string) =>
    invoke<void>("input_pad_capture_start", { device }),
  inputPadCapturePoll: () => invoke<string | null>("input_pad_capture_poll"),
  inputHidhideCloak: (devicePaths: string[]) =>
    invoke<void>("input_hidhide_cloak", { devicePaths }),
  inputHidhideRestore: () => invoke<void>("input_hidhide_restore"),
  listCollections: () => invoke<Collection[]>("list_collections"),
  createCollection: (name: string) => invoke<Collection>("create_collection", { name }),
  setGameCollections: (id: string, collectionIds: string[]) =>
    invoke<void>("set_game_collections", { id, collectionIds }),
  scanFolder: (path: string) => invoke<DetectedGame[]>("scan_folder", { path }),
  scanSteam: () => invoke<DetectedGame[]>("scan_steam"),
  scanEpic: () => invoke<DetectedGame[]>("scan_epic"),
  libraryHealth: () => invoke<LibraryHealth>("library_health"),
  backupSave: (id: string) => invoke<string>("backup_save", { id }),
  systemPower: (action: "sleep" | "restart" | "shutdown" | "cancel_shutdown") =>
    invoke<void>("system_power", { action }),
  getGameTrailer: (id: string) => invoke<string | null>("get_game_trailer", { id }),
  getGameAchievements: (id: string) =>
    invoke<AchievementSummary | null>("get_game_achievements", { id }),
  steamKeyStatus: () => invoke<SteamKeyStatus>("steam_key_status"),
  setSteamKey: (key: string) => invoke<string>("set_steam_key", { key }),
  exportBundle: (folder: string) => invoke<number>("export_bundle", { folder }),
  importBundle: (folder: string) => invoke<number>("import_bundle", { folder }),
  forceQuit: (id: string) => invoke<void>("force_quit", { id }),
  /** Ask the running game to close gracefully (save prompt gets its chance). */
  closeGame: (id: string) => invoke<void>("close_game", { id }),
  listProcesses: () => invoke<ProcessInfo[]>("list_processes"),
  getPlaytimeStats: (id: string) =>
    invoke<PlaytimeStats>("get_playtime_stats", { id }),
  /** Copy any new in-game screenshots for this game into Stash's folder. */
  syncGameScreenshots: (id: string) =>
    invoke<number>("sync_game_screenshots", { gameId: id }),
  listGameScreenshots: (id: string) =>
    invoke<string[]>("list_game_screenshots", { gameId: id }),

  wifiStatus: () => invoke<WifiStatus>("wifi_status"),
  wifiNetworks: () => invoke<string[]>("wifi_networks"),
  wifiConnect: (ssid: string) => invoke<void>("wifi_connect", { ssid }),
  wifiOpenSettings: () => invoke<void>("wifi_open_settings"),
  wifiForget: (ssid: string) => invoke<void>("wifi_forget", { ssid }),
  wifiSetRadio: (enabled: boolean) => invoke<void>("wifi_set_radio", { enabled }),
  wifiPassword: (ssid: string) => invoke<string | null>("wifi_password", { ssid }),
  wifiOpenDatetimeSettings: () => invoke<void>("wifi_open_datetime_settings"),

  sgdbSearch: (query: string) => invoke<SgdbGame[]>("sgdb_search", { query }),
  refreshMetadata: (id: string) => invoke<void>("refresh_metadata", { id }),
  fixMissingArtwork: () => invoke<number>("fix_missing_artwork"),
  listArtworkOptions: (id: string, kind: string, page: number) =>
    invoke<ArtworkOptions>("list_artwork_options", { id, kind, page }),
  setArtwork: (id: string, kind: string, source: ArtworkSource) =>
    invoke<void>("set_artwork", { id, kind, source }),
  resetArtwork: (id: string, kind: string) =>
    invoke<void>("reset_artwork", { id, kind }),
  setSgdbKey: (key: string) => invoke<string>("set_sgdb_key", { key }),
  testSgdbKey: (key?: string) => invoke<boolean>("test_sgdb_key", { key }),
  sgdbKeyStatus: () => invoke<KeyStatus>("sgdb_key_status"),

  getNews: (gameId: string | null, officialOnly: boolean, unreadOnly: boolean) =>
    invoke<NewsResponse>("get_news", { gameId, officialOnly, unreadOnly }),
  refreshNews: (gameId?: string) => invoke<number>("refresh_news", { gameId }),
  /** Resolve a feed image to a locally cached path (null when unavailable). */
  getNewsImage: (url: string) => invoke<string | null>("get_news_image", { url }),
  markNewsRead: (ids: string[]) => invoke<void>("mark_news_read", { ids }),

  runtimeStatus: () => invoke<RuntimeStatus>("runtime_status"),
  installRuntime: (kind: RuntimeKind) => invoke<void>("runtime_install", { kind }),

  getSettings: () => invoke<Settings>("get_settings"),
  updateSettings: (patch: Settings) =>
    invoke<void>("update_settings", { patch }),
  getAppVersion: () => invoke<string>("get_app_version"),

  exportLibrary: (path: string) => invoke<number>("export_library", { path }),
  importLibrary: (path: string) => invoke<number>("import_library", { path }),
  openDataFolder: () => invoke<void>("open_data_folder"),
  openLogsFolder: () => invoke<void>("open_logs_folder"),
  clearNewsCache: () => invoke<void>("clear_news_cache"),
};
