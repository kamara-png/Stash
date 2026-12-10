import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";

import { api } from "../lib/api";
import { emptyDraft, useUiStore } from "../store/uiStore";

export function EmptyState() {
  const queueDrafts = useUiStore((state) => state.queueDrafts);

  const addGame = async () => {
    const picked = await open({
      multiple: true,
      filters: [{ name: "Games and shortcuts", extensions: ["exe", "lnk", "url"] }],
    });
    if (!picked) return;
    const paths = Array.isArray(picked) ? picked : [picked];
    const drafts = await Promise.all(
      paths.map(async (path) => {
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
      }),
    );
    queueDrafts(drafts);
  };

  return (
    <div className="flex h-full flex-col items-center justify-center gap-[var(--sp-5)] text-center">
      <div className="text-display text-[var(--text-3xl)]">Your library is empty</div>
      <p className="max-w-md text-[var(--text-base)] text-[var(--text-muted)]">
        Stash keeps track of games already installed on your PC. Add an executable,
        a shortcut or a launcher link to get started.
      </p>
      <button
        type="button"
        onClick={() => void addGame()}
        className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-6)] py-[var(--sp-3)] text-[var(--text-lg)] font-bold text-white"
      >
        Add your first game
      </button>
      <p className="text-[var(--text-sm)] text-[var(--text-muted)]">
        Artwork comes from SteamGridDB.{" "}
        <button
          type="button"
          className="text-[var(--accent)] underline underline-offset-2"
          onClick={() =>
            void openUrl("https://www.steamgriddb.com/profile/preferences/api")
          }
        >
          How do I get a key?
        </button>
      </p>
    </div>
  );
}
