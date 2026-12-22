import { check } from "@tauri-apps/plugin-updater";
import type { Update } from "@tauri-apps/plugin-updater";
import { exit, relaunch } from "@tauri-apps/plugin-process";
import { create } from "zustand";

import { api } from "./api";

export type UpdateStatus =
  | "idle"
  | "checking"
  | "available"
  | "uptodate"
  | "installing"
  | "error";

/** "restart" reopens Stash on the new version; "close" installs then exits. */
export type InstallMode = "restart" | "close";

const SEEN_VERSION_KEY = "stash-update-seen-version";

function readSeenVersion(): string | null {
  try {
    return window.localStorage.getItem(SEEN_VERSION_KEY);
  } catch {
    return null;
  }
}

function writeSeenVersion(version: string): void {
  try {
    window.localStorage.setItem(SEEN_VERSION_KEY, version);
  } catch {
    // Storage unavailable (private mode etc.); the dot/badge just reappear.
  }
}

function errorText(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (
    typeof cause === "object" &&
    cause !== null &&
    "message" in cause &&
    typeof (cause as { message: unknown }).message === "string"
  ) {
    return (cause as { message: string }).message;
  }
  return String(cause);
}

interface UpdateState {
  status: UpdateStatus;
  /** Version announced by the update server, when one is available. */
  version: string | null;
  /** Release notes for the available update, when the server sent any. */
  body: string | null;
  /** 0–1 while installing. */
  progress: number;
  error: string | null;
  /** The pending update resource; installs consume it. */
  pending: Update | null;
  /** Version the user has already seen in the notification panel. */
  seenVersion: string | null;
  /** Whether the "Update available?" popup is open. */
  promptOpen: boolean;

  /** True when an update is known and has not been marked read yet. */
  hasUnreadUpdate: () => boolean;
  checkForUpdates: (options?: { silent?: boolean }) => Promise<UpdateStatus>;
  installUpdate: (mode: InstallMode) => Promise<boolean>;
  markUpdateRead: () => void;
  setPromptOpen: (open: boolean) => void;
}

let inFlightCheck: Promise<UpdateStatus> | null = null;

export const useUpdateStore = create<UpdateState>((set, get) => ({
  status: "idle",
  version: null,
  body: null,
  progress: 0,
  error: null,
  pending: null,
  seenVersion: readSeenVersion(),
  promptOpen: false,

  hasUnreadUpdate: () => {
    const state = get();
    return state.status === "available" && state.version !== null && state.version !== state.seenVersion;
  },

  checkForUpdates: async ({ silent = false } = {}) => {
    if (inFlightCheck) return inFlightCheck;
    if (get().status === "installing") return "installing";
    inFlightCheck = (async () => {
      const previousStatus = get().status;
      set({ status: "checking", error: null });
      try {
        const update = await check();
        const previous = get().pending;
        if (previous && previous !== update) {
          void previous.close().catch(() => undefined);
        }
        if (update) {
          set({
            status: "available",
            version: update.version,
            body: update.body ?? null,
            pending: update,
            progress: 0,
          });
          return "available" as const;
        }
        set({ status: "uptodate", version: null, body: null, pending: null });
        return "uptodate" as const;
      } catch (cause) {
        if (silent) {
          // Background checks (on startup) fail quietly: offline, dev builds
          // without an updater endpoint, etc. Keep any known update state.
          set({ status: previousStatus === "checking" ? "idle" : previousStatus });
          return previousStatus === "checking" ? ("idle" as const) : previousStatus;
        }
        set({ status: "error", error: errorText(cause) });
        return "error" as const;
      } finally {
        inFlightCheck = null;
      }
    })();
    return inFlightCheck;
  },

  installUpdate: async (mode) => {
    const update = get().pending;
    if (!update || get().status === "installing") return false;
    set({ status: "installing", progress: 0, error: null });
    try {
      let total = 0;
      let downloaded = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === "Started" && event.data.contentLength) {
          total = event.data.contentLength;
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          if (total > 0) set({ progress: Math.min(1, downloaded / total) });
        }
      });
    } catch (cause) {
      // Back to "available" so the user can retry from the popup/settings.
      set({ status: "available", error: errorText(cause) });
      return false;
    }
    // The update is installed. Stop Stash Input first (unhook, zero pad,
    // restore HidHide), like the other quit paths, then restart or exit.
    // On Windows the installer may already be exiting the app, so failures
    // to relaunch/exit afterwards are not install failures.
    await api.inputStop().catch(() => undefined);
    set({ promptOpen: false });
    if (mode === "restart") {
      await relaunch().catch(() => undefined);
    } else {
      await exit(0).catch(() => undefined);
    }
    return true;
  },

  markUpdateRead: () => {
    const version = get().version;
    if (version) {
      writeSeenVersion(version);
      set({ seenVersion: version });
    }
  },

  setPromptOpen: (promptOpen) => set({ promptOpen }),
}));
