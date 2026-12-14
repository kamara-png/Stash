import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";

import { FocusableButton } from "./FocusableButton";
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
    <div className="flex h-full flex-col items-center justify-center gap-[var(--sp-3)] text-center">
      <div className="grid h-20 w-20 place-items-center rounded-[22px] bg-gradient-to-br from-[var(--accent-bright)] to-[var(--accent)] font-[var(--font-display)] text-[42px] font-extrabold text-[var(--accent-ink)]">
        S
      </div>
      <h1 className="text-display text-[length:var(--text-3xl)]">Your library is empty</h1>
      <p className="max-w-md text-[length:var(--text-base)] leading-relaxed text-[var(--text-muted)]">
        Stash keeps track of the games already installed on your PC. Add an
        executable, a shortcut or a launcher link to get started.
      </p>
      <FocusableButton
        id="empty-add-game"
        group="page"
        onSelect={() => void addGame()}
        className="mt-[var(--sp-2)] rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-6)] py-[var(--sp-3)] text-[length:var(--text-lg)] font-bold text-[var(--accent-ink)] shadow-[0_8px_30px_rgba(var(--accent-rgb),0.25)]"
      >
        Add your first game
      </FocusableButton>
      <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
        Artwork comes from SteamGridDB.{" "}
        <FocusableButton
          id="empty-get-key"
          group="page"
          className="text-[var(--accent)] underline underline-offset-2"
          onSelect={() =>
            void openUrl("https://www.steamgriddb.com/profile/preferences")
          }
        >
          How do I get a key?
        </FocusableButton>
      </p>
    </div>
  );
}
