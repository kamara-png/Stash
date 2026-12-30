import { open } from "@tauri-apps/plugin-dialog";

import { api } from "./api";
import {
  ROM_PICKER_EXTENSIONS,
  isRomPath,
  prettyRomTitle,
  systemForPath,
} from "./emulation";
import { emptyDraft, useUiStore } from "../store/uiStore";
import type { GameInput } from "../types";

export async function pathToDraft(path: string): Promise<GameInput> {
  const lower = path.toLowerCase();
  if (lower.endsWith(".lnk") || lower.endsWith(".url")) {
    return api.resolveShortcut(path);
  }
  if (isRomPath(path)) {
    // Working folder stays null: the backend defaults it from the emulator
    // at insert time, once an emulator has been chosen in the modal.
    return {
      ...emptyDraft(),
      title: prettyRomTitle(path),
      launchType: "rom",
      exePath: null,
      romPath: path,
      system: systemForPath(path),
      emulatorPath: null,
      workingDir: null,
      trackProcess: null,
    };
  }
  const title = await api.suggestTitle(path).catch(() => "");
  const name = path.split(/[\\/]/).pop() ?? path;
  return {
    ...emptyDraft(),
    title: title || name,
    exePath: path,
    workingDir: path.replace(/\\[^\\]+$/, ""),
    trackProcess: name,
  };
}

/** Open the file picker and queue the picked games for the Add Game modal. */
export async function pickGamesToAdd(): Promise<void> {
  const picked = await open({
    multiple: true,
    filters: [
      { name: "Games and shortcuts", extensions: ["exe", "lnk", "url"] },
      { name: "ROMs and disc images", extensions: ROM_PICKER_EXTENSIONS },
    ],
  });
  if (!picked) return;
  const paths = Array.isArray(picked) ? picked : [picked];
  const drafts = await Promise.all(paths.map(pathToDraft));
  useUiStore.getState().queueDrafts(drafts);
}
