import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { FocusableButton } from "./FocusableButton";
import { Modal } from "./Modal";
import { api } from "../lib/api";

/**
 * Release notes keyed by version. Add the new version's entry whenever the
 * version is bumped — this is what stops every update showing the same stale
 * text. Versions between the last one the user saw and the current one are
 * all listed, newest first.
 */
const CHANGES_BY_VERSION: Record<string, string[]> = {
  "0.4.9": [
    "Opening a game page now puts the selection ring where you'd expect: the first press in any direction lands on PLAY (or CLOSE GAME while the game is running), and the next press down or right reaches the star and game-options icons in the corner of the play panel instead of the tabs below.",
    "Playtime tracking is sturdier for games that boot through a short-lived launcher helper — like Fortnite's boot process or Brawlhalla-style wrappers — the session now follows the real game process after the helper exits.",
    "Settings gained a Game runtimes section: on a fresh PC, older games can fail to start because the legacy DirectX components or the Visual C++ runtime aren't installed. Stash now bundles Microsoft's official installers for both (plus the 32-bit VC++ runtime) and can install whichever piece is missing, behind the usual administrator prompt. GPU drivers stay with Windows Update and your graphics app, where they belong.",
  ],
  "0.4.8": [
    "Stash Input setup problems are now explained in plain words instead of technical error text. The Controllers page shows what is actually missing on your PC — the VIIPER daemon, the usbip-win2 tool, the driver, or HidHide — and what to install, so a missing piece no longer looks like Stash Input is broken, and permanent warnings are no longer shown in alarm red. The usbip-win2 installer now ships inside Stash: if it's missing, Controls offers a one-click install (Windows administrator prompt, yours to approve or cancel).",
    "The window is properly scalable now: grab any edge or corner to resize it, and it can shrink down to 640×420. Home also says when a search matches nothing instead of showing a lone tile.",
  ],
  "0.4.7": [
    "While a game is running, its page now shows a Close Game button next to the playing timer. It asks the game to close normally, so a save prompt can appear and your progress is kept; games with no window to ask are stopped as before. Force quit is still in the game options for a hung game.",
  ],
  "0.4.6": [
    "Artwork now works out of the box. Stash bundles a SteamGridDB key, so covers, banners and logos download automatically with no setup. If you add your own free key in Settings, Stash uses that instead.",
  ],
  "0.3.3": [
    "The selection ring is back to its original style, a white outline sitting just off the button or game tile, so you can see what is selected without the ring covering it. Especially handy on white buttons.",
    "The Stash logo is now white everywhere, title bar, empty library, favicon and the app icon itself.",
  ],
  "0.4.5": [
    "Check for updates moved into the menu, right above Close Stash. When an update is ready, the button gets a dot and the bell in the title bar shows it as a notification too.",
    "The update popup now gives you two ways to install: Install and restart, or Install and close. Close Stash offers Update and close as well whenever an update is ready.",
    "Close Stash gained a Sleep to tray option — the window hides away and Stash keeps running in the tray, Stash Input included.",
    "Popup windows can now be resized by dragging their bottom-right corner.",
  ],
};

function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.replace(/^v/, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Changes for every version after `lastSeen` up to `current` (newest first). */
function changesSince(lastSeen: string | null | undefined, current: string): string[] {
  const changes = Object.entries(CHANGES_BY_VERSION)
    .filter(([v]) => compareVersions(v, current) <= 0 && (!lastSeen || compareVersions(v, lastSeen) > 0))
    .sort(([a], [b]) => compareVersions(b, a))
    .flatMap(([, entries]) => entries);
  return changes.length > 0
    ? changes
    : ["Bug fixes and improvements — see the GitHub releases page for the full details."];
}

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
        {changesSince(
          typeof settings?.lastSeenVersion === "string" ? settings.lastSeenVersion : null,
          version,
        ).map((change) => (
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
