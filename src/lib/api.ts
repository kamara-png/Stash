import { invoke } from "./invoke";
import type {
  Game,
  GameInput,
  GamePatch,
  LaunchResult,
  PlaytimeStats,
  ProcessInfo,
  Settings,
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

  getSettings: () => invoke<Settings>("get_settings"),
  updateSettings: (patch: Settings) =>
    invoke<void>("update_settings", { patch }),
  getAppVersion: () => invoke<string>("get_app_version"),
};
