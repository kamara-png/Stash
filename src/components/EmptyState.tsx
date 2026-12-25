import { openUrl } from "@tauri-apps/plugin-opener";

import { FocusableButton } from "./FocusableButton";
import { pickGamesToAdd } from "../lib/addGame";
import { useUiStore } from "../store/uiStore";

export function EmptyState() {
  const openScan = useUiStore((state) => state.openScan);

  return (
    <div className="flex h-full flex-col items-center justify-center gap-[var(--sp-3)] text-center">
      <div className="grid h-20 w-20 place-items-center rounded-[var(--radius-card)] border border-[var(--border-strong)] bg-[var(--surface-2)] p-3">
        <img src="/logo.svg" alt="Stash" className="h-full w-full object-contain" />
      </div>
      <h1 className="text-display text-[length:var(--text-3xl)]">Your library is empty</h1>
      <p className="max-w-md text-[length:var(--text-base)] leading-relaxed text-[var(--text-muted)]">
        Stash keeps track of the games already installed on your PC. Get started in
        three steps:
      </p>
      <ol className="flex flex-col gap-[var(--sp-2)] text-left text-[length:var(--text-sm)] text-[var(--text-muted)]">
        <li>
          <strong className="text-[var(--text)]">1.</strong> Import games you already
          own, or add one executable, shortcut or launcher link.
        </li>
        <li>
          <strong className="text-[var(--text)]">2.</strong> Covers and banners
          download automatically with the bundled SteamGridDB key. Adding your
          own free key in Settings is optional.
        </li>
        <li>
          <strong className="text-[var(--text)]">3.</strong> Press Play, Stash tracks
          your playtime from here on.
        </li>
      </ol>
      <div className="mt-[var(--sp-2)] flex flex-wrap justify-center gap-[var(--sp-2)]">
        <FocusableButton
          id="empty-scan-games"
          group="page"
          onSelect={openScan}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-3)] text-[length:var(--text-base)] font-semibold hover:bg-[var(--surface-hover)]"
        >
          Import my games
        </FocusableButton>
        <FocusableButton
          id="empty-add-game"
          group="page"
          onSelect={() => void pickGamesToAdd()}
          className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-6)] py-[var(--sp-3)] text-[length:var(--text-lg)] font-bold text-[var(--accent-ink)] shadow-[0_8px_30px_rgba(var(--accent-rgb),0.25)]"
        >
          Add your first game
        </FocusableButton>
      </div>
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
