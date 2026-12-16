import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { FocusableButton } from "./FocusableButton";
import { Modal } from "./Modal";
import { api } from "../lib/api";

const CHANGES = [
  "Import games you already own: scan your Steam/Epic libraries or a folder, then add the ones you want.",
  "Organise your library with collections, tags, completion status, ratings and notes from Properties.",
  "New Stats page: totals, most played, your backlog — plus a random backlog pick when you can't decide.",
  "Per-game launch presets (\"Play with…\"), automatic save backups before launch, and savable full backups that include artwork.",
  "Library health check in Settings finds missing executables and artwork. Game pages gained screenshots you can set as hero art, Steam trailers, and optional real Steam achievements.",
  "Quick Access now has Sleep / Restart / Shut down.",
];

/** Shown once per version to existing users (never on a fresh empty library). */
export function WhatsNew() {
  const queryClient = useQueryClient();
  const { data: version } = useQuery({ queryKey: ["appVersion"], queryFn: api.getAppVersion });
  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const { data: games } = useQuery({ queryKey: ["games"], queryFn: api.listGames });
  // Capture the library size on first load so adding a first game in this
  // session doesn't trigger the modal for brand-new users.
  const initialCount = useRef<number | null>(null);
  if (games !== undefined && initialCount.current === null) {
    initialCount.current = games.length;
  }

  const visible =
    Boolean(version) &&
    settings?.lastSeenVersion !== version &&
    (initialCount.current ?? 0) > 0;

  if (!visible || !version) return null;

  const dismiss = () => {
    void api
      .updateSettings({ lastSeenVersion: version })
      .then(() => void queryClient.invalidateQueries({ queryKey: ["settings"] }));
  };

  return (
    <Modal title={`What's new in Stash ${version}`} onClose={dismiss}>
      <ul className="mb-[var(--sp-5)] flex list-disc flex-col gap-[var(--sp-2)] pl-[var(--sp-5)] text-[length:var(--text-sm)] leading-relaxed text-[var(--text-muted)]">
        {CHANGES.map((change) => (
          <li key={change}>{change}</li>
        ))}
      </ul>
      <div className="flex justify-end">
        <FocusableButton
          id="whatsnew-got-it"
          group="modal"
          onSelect={dismiss}
          className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)]"
        >
          Got it
        </FocusableButton>
      </div>
    </Modal>
  );
}
