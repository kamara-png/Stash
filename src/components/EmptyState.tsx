import { openUrl } from "@tauri-apps/plugin-opener";

export function EmptyState() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-[var(--sp-5)] text-center">
      <div className="text-display text-[var(--text-3xl)]">Your library is empty</div>
      <p className="max-w-md text-[var(--text-base)] text-[var(--text-muted)]">
        Stash keeps track of games already installed on your PC. Add an executable,
        a shortcut or a launcher link to get started.
      </p>
      <button
        type="button"
        disabled
        title="Add Game — available in the next build"
        className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-6)] py-[var(--sp-3)] text-[var(--text-lg)] font-bold text-white opacity-60"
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
