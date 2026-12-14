import { invoke } from "./invoke";
import type {
  ArtworkOptions,
  ArtworkSource,
  Game,
  GameInput,
  GamePatch,
  KeyStatus,
  LaunchResult,
  NewsResponse,
  NowPlaying,
  PlaytimeStats,
  ProcessInfo,
  Settings,
  SpotifyStatus,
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
  launchGame: (id: string) => invoke<LaunchResult>("launch_game", { id }),
  forceQuit: (id: string) => invoke<void>("force_quit", { id }),
  runningGames: () => invoke<string[]>("running_games"),
  listProcesses: () => invoke<ProcessInfo[]>("list_processes"),
  getPlaytimeStats: (id: string) =>
    invoke<PlaytimeStats>("get_playtime_stats", { id }),
  /** Copy any new in-game screenshots for this game into Stash's folder. */
  syncGameScreenshots: (id: string) =>
    invoke<number>("sync_game_screenshots", { gameId: id }),
  listGameScreenshots: (id: string) =>
    invoke<string[]>("list_game_screenshots", { gameId: id }),

  spotifyStatus: () => invoke<SpotifyStatus>("spotify_status"),
  spotifySetClientId: (clientId: string) =>
    invoke<void>("spotify_set_client_id", { clientId }),
  spotifyDisconnect: () => invoke<void>("spotify_disconnect"),
  spotifyAuthUrl: () => invoke<string>("spotify_auth_url"),
  spotifyFinishLogin: () => invoke<void>("spotify_finish_login"),
  spotifyNowPlaying: () => invoke<NowPlaying | null>("spotify_now_playing"),
  spotifyPlay: () => invoke<void>("spotify_play"),
  spotifyPause: () => invoke<void>("spotify_pause"),
  spotifyNext: () => invoke<void>("spotify_next"),
  spotifyPrevious: () => invoke<void>("spotify_previous"),
  spotifySetVolume: (percent: number) =>
    invoke<void>("spotify_set_volume", { percent }),

  wifiStatus: () => invoke<WifiStatus>("wifi_status"),
  wifiNetworks: () => invoke<string[]>("wifi_networks"),
  wifiConnect: (ssid: string) => invoke<void>("wifi_connect", { ssid }),
  wifiOpenSettings: () => invoke<void>("wifi_open_settings"),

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
