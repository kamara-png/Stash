import { open } from "@tauri-apps/plugin-dialog";

import { api } from "./api";
import { emptyDraft, useUiStore } from "../store/uiStore";
import type { GameInput } from "../types";

export async function pathToDraft(path: string): Promise<GameInput> {
  const lower = path.toLowerCase();
  if (lower.endsWith(".lnk") || lower.endsWith(".url")) {
    return api.resolveShortcut(path);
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
    filters: [{ name: "Games and shortcuts", extensions: ["exe", "lnk", "url"] }],
  });
  if (!picked) return;
  const paths = Array.isArray(picked) ? picked : [picked];
  const drafts = await Promise.all(paths.map(pathToDraft));
  useUiStore.getState().queueDrafts(drafts);
}
