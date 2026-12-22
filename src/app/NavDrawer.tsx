import { useQuery, useQueries } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";

import { getCurrentWindow } from "@tauri-apps/api/window";
import { exit } from "@tauri-apps/plugin-process";
import { openUrl } from "@tauri-apps/plugin-opener";

import {
  AchievementIcon,
  ClockIcon,
  ControllerIcon,
  GearIcon,
  GridIcon,
  GithubIcon,
  HomeIcon,
  LibraryIcon,
  LinkIcon,
  MoonIcon,
  NewsIcon,
  PlusIcon,
  PowerIcon,
  UpdateIcon,
} from "../components/icons";
import { FocusableButton } from "../components/FocusableButton";
import { Modal } from "../components/Modal";
import { captureFocus, focusFirstInGroup, restoreFocus } from "../controller/registry";
import { useFocusable } from "../controller/useFocusable";
import { pickGamesToAdd } from "../lib/addGame";
import { api } from "../lib/api";
import { useUpdateStore } from "../lib/updater";
import { useUiStore } from "../store/uiStore";
import type { Game } from "../types";

/** "9.5 hours" / "45 minutes" for the sidebar playtime widget. */
function formatWeek(secs: number): string {
  if (secs < 3600) {
    const minutes = Math.round(secs / 60);
    return minutes === 1 ? "1 minute" : `${minutes} minutes`;
  }
  const hours = secs / 3600;
  const label = hours % 1 === 0 ? String(Math.round(hours)) : hours.toFixed(1);
  return `${label} hours`;
}

/**
 * This-week playtime, aggregated from the per-game stats of played games.
 * The last seven days become the bar chart (Mon–Sun letters, brightest last).
 */
function WeekWidget() {
  const { data: games } = useQuery<Game[]>({
    queryKey: ["games"],
    queryFn: api.listGames,
  });
  const playedIds = useMemo(
    () => (games ?? []).filter((g) => g.totalPlaytimeSecs > 0).map((g) => g.id),
    [games],
  );
  const statsQueries = useQueries({
    queries: playedIds.map((id) => ({
      queryKey: ["playtimeStats", id],
      queryFn: () => api.getPlaytimeStats(id),
      staleTime: 30_000,
    })),
  });

  const { weekSecs, days } = useMemo(() => {
    const byDate = new Map<string, number>();
    let week = 0;
    for (const query of statsQueries) {
      const stats = query.data;
      if (!stats) continue;
      week += stats.weekSecs;
      for (const day of stats.last14Days) {
        byDate.set(day.date, (byDate.get(day.date) ?? 0) + day.secs);
      }
    }
    const dates = [...byDate.keys()].sort().slice(-7);
    return {
      weekSecs: week,
      days: dates.map((date) => ({ date, secs: byDate.get(date) ?? 0 })),
    };
  }, [statsQueries]);

  const max = Math.max(1, ...days.map((d) => d.secs));
  const weekday = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return ["S", "M", "T", "W", "T", "F", "S"][
      new Date(y, (m ?? 1) - 1, d ?? 1).getDay()
    ];
  };

  return (
    <div className="rounded-[var(--radius-card)] bg-[var(--surface-2)] p-[var(--sp-4)]">
      <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">This week</p>
      <p className="mt-[var(--sp-1)] text-[length:var(--text-xl)] font-semibold text-[var(--text)]">
        {formatWeek(weekSecs)}
      </p>
      <div className="mt-[var(--sp-4)] flex h-24 items-end gap-[var(--sp-2)]" aria-hidden="true">
        {days.map((day, index) => (
          <div key={day.date} className="flex min-w-0 flex-1 flex-col items-center gap-[var(--sp-1)]">
            <div
              className="w-full rounded-[4px]"
              style={{
                height: `${Math.max(6, (day.secs / max) * 72)}px`,
                background:
                  index === days.length - 1 ? "var(--accent-bright)" : "var(--accent)",
                opacity: index === days.length - 1 ? 1 : 0.45 + (index / Math.max(1, days.length)) * 0.3,
              }}
            />
            <span className="font-[var(--font-label)] text-[length:var(--text-xs)] text-[var(--text-faint)]">
              {weekday(day.date)}
            </span>
          </div>
        ))}
        {days.length === 0 &&
          "MTWTFSS".split("").map((letter, index) => (
            <div key={index} className="flex min-w-0 flex-1 flex-col items-center gap-[var(--sp-1)]">
              <div className="h-[6px] w-full rounded-[4px] bg-[var(--surface-hover)]" />
              <span className="font-[var(--font-label)] text-[length:var(--text-xs)] text-[var(--text-faint)]">
                {letter}
              </span>
            </div>
          ))}
      </div>
      <span className="sr-only">Played {formatWeek(weekSecs)} in the last seven days</span>
    </div>
  );
}

function DrawerLink({
  to,
  label,
  icon,
  isHome = false,
}: {
  to: string;
  label: string;
  icon: React.ReactNode;
  isHome?: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const setOpen = useUiStore((state) => state.setDrawerOpen);
  const { ref, focused } = useFocusable({
    id: `tab-${to}`,
    group: "tabs",
    onSelect: () => {
      navigate(to);
      setOpen(false);
    },
  });
  const active = isHome
    ? location.pathname === "/library" || location.pathname.startsWith("/game/")
    : location.pathname.startsWith(to);

  return (
    <NavLink
      ref={ref as React.RefObject<HTMLAnchorElement>}
      to={to}
      onClick={() => setOpen(false)}
      data-focusable="true"
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-[var(--sp-3)] rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-3)] text-[length:var(--text-sm)] font-medium transition-colors ${
        active
          ? "bg-[var(--surface-hover)] font-semibold text-[var(--accent-bright)]"
          : "text-[var(--text)] hover:bg-[var(--surface-2)]"
      } ${focused ? "focus-ring" : ""}`}
    >
      <span className={active ? "text-[var(--accent-bright)]" : "text-[var(--text-muted)]"}>{icon}</span>
      {label}
    </NavLink>
  );
}

function DrawerButton({
  id,
  label,
  icon,
  active = false,
  danger = false,
  dot = false,
  onActivate,
}: {
  id: string;
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  danger?: boolean;
  /** Small notification dot drawn on the label (e.g. an update is ready). */
  dot?: boolean;
  onActivate: () => void;
}) {
  const { ref, focused } = useFocusable({
    id,
    group: "tabs",
    onSelect: onActivate,
  });
  return (
    <button
      ref={ref as React.RefObject<HTMLButtonElement>}
      type="button"
      data-focusable="true"
      onClick={onActivate}
      aria-pressed={active || undefined}
      className={`flex w-full items-center gap-[var(--sp-3)] rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-3)] text-left text-[length:var(--text-sm)] font-medium transition-colors ${
        danger
          ? "text-[var(--danger)] hover:bg-[var(--surface-2)]"
          : active
            ? "bg-[var(--surface-hover)] font-semibold text-[var(--accent-bright)]"
            : "text-[var(--text)] hover:bg-[var(--surface-2)]"
      } ${focused ? "focus-ring" : ""}`}
    >
      <span
        className={
          danger
            ? "text-[var(--danger)]"
            : active
              ? "text-[var(--accent-bright)]"
              : "text-[var(--text-muted)]"
        }
      >
        {icon}
      </span>
      <span className="flex items-center gap-[var(--sp-2)]">
        {label}
        {dot && (
          <>
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-bright)]"
            />
            <span className="sr-only">(update available)</span>
          </>
        )}
      </span>
    </button>
  );
}

function ExternalDrawerLink({
  href,
  label,
  icon,
}: {
  href: string;
  label: string;
  icon: React.ReactNode;
}) {
  const { ref, focused } = useFocusable({
    id: `external-${label}`,
    group: "tabs",
    onSelect: () => {
      // Inside the Tauri WebView, window.open/target="_blank" never reaches
      // the system browser; the opener plugin is the working path (same as
      // the news and SteamGridDB links elsewhere in the app).
      void openUrl(href).catch(() => undefined);
    },
  });
  return (
    <a
      ref={ref as React.RefObject<HTMLAnchorElement>}
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => {
        event.preventDefault();
        void openUrl(href).catch(() => undefined);
      }}
      data-focusable="true"
      aria-current={undefined}
      className={`flex items-center gap-[var(--sp-3)] rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-3)] text-[length:var(--text-sm)] font-medium transition-colors ${
        focused ? "bg-[var(--surface-hover)] font-semibold text-[var(--accent-bright)]" : "text-[var(--text)] hover:bg-[var(--surface-2)]"
      } ${focused ? "focus-ring" : ""}`}
    >
      <span className={focused ? "text-[var(--accent-bright)]" : "text-[var(--text-muted)]"}>{icon}</span>
      {label}
    </a>
  );
}

/**
 * Figma sidebar panel: profile/controller status, icon navigation, Big Art
 * (Big Picture) toggle and this week's real playtime. It sits beside the
 * content (pushing it) instead of overlaying it like the old drawer.
 */
export function NavDrawer() {
  const open = useUiStore((state) => state.drawerOpen);
  const setOpen = useUiStore((state) => state.setDrawerOpen);
  const inputMode = useUiStore((state) => state.inputMode);
  const controllerLabel = useUiStore((state) => state.controllerLabel);
  const deviceStatus = controllerLabel
    ? `${controllerLabel} connected`
    : inputMode === "keyboard"
      ? "Keyboard"
      : "Mouse & keyboard";
  const { data: version } = useQuery({
    queryKey: ["appVersion"],
    queryFn: api.getAppVersion,
  });
  const [confirmClose, setConfirmClose] = useState(false);
  const updateStatus = useUpdateStore((state) => state.status);
  const updateVersion = useUpdateStore((state) => state.version);
  const updateBody = useUpdateStore((state) => state.body);
  const updateProgress = useUpdateStore((state) => state.progress);
  const updateError = useUpdateStore((state) => state.error);
  const updatePromptOpen = useUpdateStore((state) => state.promptOpen);
  const setUpdatePromptOpen = useUpdateStore((state) => state.setPromptOpen);
  const pushToast = useUiStore((state) => state.pushToast);
  const updateAvailable = updateStatus === "available";
  const installing = updateStatus === "installing";
  // While installing, status leaves "available"; keep the popups (and their
  // progress) up until the app restarts/exits.
  const hasUpdate = updateAvailable || installing;

  const checkForUpdates = () => {
    if (updateStatus === "checking" || installing) return;
    if (updateAvailable) {
      setUpdatePromptOpen(true);
      return;
    }
    void useUpdateStore
      .getState()
      .checkForUpdates()
      .then((status) => {
        if (status === "available") {
          setUpdatePromptOpen(true);
        } else if (status === "uptodate") {
          pushToast("success", "You're up to date.");
        } else if (status === "error") {
          pushToast(
            "error",
            `Couldn't check for updates: ${useUpdateStore.getState().error ?? "unknown error"}`,
          );
        }
      });
  };

  /** Hide to the tray: Stash (and Stash Input) keeps running in the background. */
  const sleepStash = () => {
    setConfirmClose(false);
    setOpen(false);
    void getCurrentWindow()
      .hide()
      .catch(() => undefined);
  };

  const closeStash = () => {
    setConfirmClose(false);
    setOpen(false);
    // Stop Stash Input first (unhook, zero pad, restore HidHide).
    void api.inputStop().catch(() => undefined).finally(() => {
      void exit(0).catch(() => undefined);
    });
  };

  useEffect(() => {
    if (!open) return;
    const previous = captureFocus();
    const timer = window.setTimeout(() => focusFirstInGroup("tabs"), 0);
    return () => {
      window.clearTimeout(timer);
      restoreFocus(previous);
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          role="dialog"
          data-overlay="drawer"
          aria-label="Menu"
          className="absolute inset-y-0 left-0 z-40 flex shrink-0 flex-col gap-[var(--sp-2)] overflow-y-auto rounded-none border-r border-[var(--border)] bg-[var(--surface-1)] px-[var(--sp-4)] py-[var(--sp-4)]"
          style={{ width: "clamp(248px, 23vw, 360px)" }}
          initial={{ x: "-100%" }}
          animate={{ x: 0 }}
          exit={{ x: "-100%" }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="flex items-start justify-between gap-[var(--sp-2)] px-[var(--sp-1)] pt-[var(--sp-1)]">
            <div className="min-w-0">
              <p className="truncate text-[length:var(--text-sm)] font-semibold text-[var(--text)]">
                Stash
              </p>
              <p className="mt-[var(--sp-1)] font-[var(--font-label)] text-[length:var(--text-xs)] text-[var(--text-muted)]">
                {deviceStatus}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setOpen(false)}
              className="shrink-0 rounded-[var(--radius-sm)] px-[var(--sp-2)] py-[var(--sp-1)] text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            >
              ✕
            </button>
          </div>

          <nav aria-label="Main navigation" className="mt-[var(--sp-3)] flex flex-col gap-[var(--sp-1)]">
            <DrawerLink to="/library" label="Home" icon={<HomeIcon size={18} />} isHome />
            <DrawerLink to="/browse" label="Library" icon={<LibraryIcon size={18} />} />
            <DrawerLink to="/news" label="News" icon={<NewsIcon size={18} />} />
            <DrawerButton
              id="tab-add-game"
              label="Add a game"
              icon={<PlusIcon size={18} />}
              onActivate={() => {
                setOpen(false);
                void pickGamesToAdd();
              }}
            />
            <DrawerButton
              id="tab-scan-games"
              label="Import games"
              icon={<GridIcon size={18} />}
              onActivate={() => {
                setOpen(false);
                useUiStore.getState().openScan();
              }}
            />
            <DrawerLink to="/stats" label="Stats" icon={<AchievementIcon size={18} />} />
            <DrawerLink to="/settings" label="Settings" icon={<GearIcon size={18} />} />
            <DrawerLink to="/controls" label="Controllers" icon={<ControllerIcon size={18} />} />
            <div className="mt-[var(--sp-3)] border-t border-[var(--border)] pt-[var(--sp-3)]">
              <p className="px-[var(--sp-3)] text-[length:var(--text-xs)] font-semibold text-[var(--text-faint)] uppercase tracking-[0.14em]">
                Links
              </p>
              <ExternalDrawerLink
                href="https://stash-launcher.vercel.app"
                label="Website"
                icon={<LinkIcon size={18} />}
              />
              <ExternalDrawerLink
                href="https://github.com/kamara-png/Stash"
                label="GitHub"
                icon={<GithubIcon size={18} />}
              />
            </div>
          </nav>

          <div className="mt-auto flex flex-col gap-[var(--sp-3)] pt-[var(--sp-4)]">
            <WeekWidget />
            <DrawerButton
              id="tab-check-updates"
              label={
                updateStatus === "checking"
                  ? "Checking for updates…"
                  : installing
                    ? `Installing update… ${Math.round(updateProgress * 100)}%`
                    : "Check for updates"
              }
              icon={<UpdateIcon size={18} />}
              dot={hasUpdate}
              onActivate={checkForUpdates}
            />
            <DrawerButton
              id="tab-close-stash"
              danger
              label="Close Stash"
              icon={<PowerIcon size={18} />}
              onActivate={() => setConfirmClose(true)}
            />
            <p className="flex items-center gap-[var(--sp-2)] px-[var(--sp-1)] font-[var(--font-label)] text-[length:var(--text-xs)] text-[var(--text-faint)]">
              <ClockIcon size={13} />
              Stash {version ?? ""}
            </p>
          </div>
        </motion.aside>
      )}

      {confirmClose && (
        <Modal title="Close Stash?" onClose={() => setConfirmClose(false)}>
          <div className="flex flex-col gap-[var(--sp-4)]">
            <p className="text-[length:var(--text-sm)]">
              Close Stash now? Games keep running, but Stash Input (if on) stops, and playtime
              tracking for games launched from Stash ends.
            </p>
            {hasUpdate && (
              <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
                Stash {updateVersion} is ready to install — update first, then close without
                reopening.
              </p>
            )}
            {installing && (
              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]"
                role="progressbar"
                aria-valuenow={Math.round(updateProgress * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Installing update"
              >
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-[width]"
                  style={{ width: `${Math.round(updateProgress * 100)}%` }}
                />
              </div>
            )}
            {updateError && updateStatus === "available" && (
              <p className="text-[length:var(--text-sm)] text-[var(--danger)]">
                Couldn&apos;t install the update: {updateError}
              </p>
            )}
            <div className="flex flex-wrap gap-[var(--sp-2)]">
              {hasUpdate && (
                <FocusableButton
                  id="close-stash-update-close"
                  group="modal"
                  disabled={installing}
                  onSelect={() => {
                    setConfirmClose(false);
                    void useUpdateStore.getState().installUpdate("close");
                  }}
                  className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)] disabled:opacity-50"
                >
                  {installing
                    ? `Installing… ${Math.round(updateProgress * 100)}%`
                    : `Update to ${updateVersion} and close`}
                </FocusableButton>
              )}
              <FocusableButton
                id="close-stash-confirm"
                group="modal"
                onSelect={closeStash}
                className="rounded-[var(--radius-sm)] bg-[var(--danger)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-white"
              >
                Yes, close Stash
              </FocusableButton>
              <FocusableButton
                id="close-stash-sleep"
                group="modal"
                onSelect={sleepStash}
                className="flex items-center gap-[var(--sp-2)] rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold hover:bg-[var(--surface-hover)]"
              >
                <MoonIcon size={16} />
                Sleep to tray
              </FocusableButton>
              <FocusableButton
                id="close-stash-cancel"
                group="modal"
                onSelect={() => setConfirmClose(false)}
                className="px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] text-[var(--text-muted)]"
              >
                Cancel
              </FocusableButton>
            </div>
          </div>
        </Modal>
      )}

      {updatePromptOpen && hasUpdate && (
        <Modal title="Update available?" onClose={() => setUpdatePromptOpen(false)}>
          <div className="flex flex-col gap-[var(--sp-4)]">
            <p className="text-[length:var(--text-sm)]">
              Stash {updateVersion} is ready to install.
              {installing
                ? ` Installing… ${Math.round(updateProgress * 100)}%`
                : " Restart when it finishes, or install it now and close without reopening."}
            </p>
            {updateBody && (
              <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] p-[var(--sp-3)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
                {updateBody}
              </div>
            )}
            {installing && (
              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]"
                role="progressbar"
                aria-valuenow={Math.round(updateProgress * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Installing update"
              >
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-[width]"
                  style={{ width: `${Math.round(updateProgress * 100)}%` }}
                />
              </div>
            )}
            {updateError && (
              <p className="text-[length:var(--text-sm)] text-[var(--danger)]">
                Couldn&apos;t install the update: {updateError}
              </p>
            )}
            <div className="flex flex-wrap gap-[var(--sp-2)]">
              <FocusableButton
                id="update-install-restart"
                group="modal"
                disabled={installing}
                onSelect={() => void useUpdateStore.getState().installUpdate("restart")}
                className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)] disabled:opacity-50"
              >
                {installing
                  ? `Installing… ${Math.round(updateProgress * 100)}%`
                  : `Install ${updateVersion} and restart`}
              </FocusableButton>
              <FocusableButton
                id="update-install-close"
                group="modal"
                disabled={installing}
                onSelect={() => void useUpdateStore.getState().installUpdate("close")}
                className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold hover:bg-[var(--surface-hover)] disabled:opacity-50"
              >
                Install {updateVersion} and close
              </FocusableButton>
              <FocusableButton
                id="update-later"
                group="modal"
                onSelect={() => setUpdatePromptOpen(false)}
                className="px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] text-[var(--text-muted)]"
              >
                Later
              </FocusableButton>
            </div>
          </div>
        </Modal>
      )}
    </AnimatePresence>
  );
}
