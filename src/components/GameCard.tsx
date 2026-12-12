import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useFocusable } from "../controller/useFocusable";
import { api } from "../lib/api";
import { artworkOf, artworkSrc } from "../lib/artwork";
import { useElapsed } from "../lib/events";
import { formatClock, formatPlaytime } from "../lib/format";
import { useUiStore } from "../store/uiStore";
import type { Game } from "../types";

function gradientFor(title: string) {
  let hash = 0;
  for (const char of title) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const hue = Math.abs(hash) % 360;
  return `linear-gradient(150deg, hsl(${hue} 42% 28%), var(--surface-1) 70%)`;
}

export function GameCard({
  game,
  startedAt,
  onPlay,
  idPrefix = "game",
}: {
  game: Game;
  /** Session start time when the game is running, otherwise null. */
  startedAt: number | null;
  onPlay: () => void;
  /** Distinguishes the same game shown in a shelf and in the grid. */
  idPrefix?: string;
}) {
  const elapsed = useElapsed(startedAt);
  const navigate = useNavigate();
  const openProperties = useUiStore((state) => state.openProperties);
  const openArtwork = useUiStore((state) => state.openArtwork);
  const pushToast = useUiStore((state) => state.pushToast);
  const setBackdrop = useUiStore((state) => state.setBackdrop);
  const clearBackdrop = useUiStore((state) => state.clearBackdrop);
  const [menuOpen, setMenuOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  const { ref: coverRef, focused: coverFocused } = useFocusable({
    id: `${idPrefix}-${game.id}`,
    group: idPrefix === "shelf" ? "shelf" : "grid",
    onSelect: () => navigate(`/game/${game.id}`),
    // X opens the same context menu the mouse gets with right-click.
    onOptions: () => setMenuOpen((open) => !open),
  });

  const grid = artworkOf(game, "grid");
  const gridSrc = imageFailed ? null : artworkSrc(grid, true);

  // The app background mirrors the hovered/focused game, Big Picture style.
  const backdropSource = artworkOf(game, "hero") ?? grid;
  const backdropUrl = artworkSrc(backdropSource);
  const backdropId = `${idPrefix}-${game.id}`;
  useEffect(() => {
    if (coverFocused && backdropUrl) setBackdrop(backdropId, backdropUrl);
    if (!coverFocused) clearBackdrop(backdropId);
  }, [coverFocused, backdropUrl, backdropId, setBackdrop, clearBackdrop]);

  const run = async (action: () => Promise<unknown>) => {
    setMenuOpen(false);
    try {
      await action();
    } catch (cause) {
      pushToast("error", cause instanceof Error ? cause.message : String(cause));
    }
  };

  const actions = [
    { label: "Play", run: () => run(async () => onPlay()) },
    {
      label: game.favorite ? "Remove favorite" : "Favorite",
      run: () => run(() => api.setFavorite(game.id, !game.favorite)),
    },
    {
      label: "Properties",
      run: () => {
        setMenuOpen(false);
        openProperties(game.id);
      },
    },
    {
      label: "Change artwork",
      run: () => {
        setMenuOpen(false);
        openArtwork(game.id);
      },
    },
    {
      label: "Refresh metadata",
      run: () =>
        run(async () => {
          await api.refreshMetadata(game.id);
          pushToast("info", "Fetching artwork…");
        }),
    },
    {
      label: "Open install folder",
      run: () => run(() => api.openInstallFolder(game.id)),
    },
    {
      label: game.hidden ? "Unhide" : "Hide",
      run: () => run(() => api.setHidden(game.id, !game.hidden)),
    },
    {
      label: "Remove",
      run: () => {
        setMenuOpen(false);
        navigate(`/game/${game.id}`);
      },
    },
  ];

  return (
    <div
      className="relative flex flex-col gap-[var(--sp-1)] rounded-[var(--radius-card)] p-[var(--sp-1)] transition-transform duration-150 ease-out hover:-translate-y-0.5"
      style={{ width: "var(--card-width)" }}
    >
      <button
        ref={coverRef as React.RefObject<HTMLButtonElement>}
        type="button"
        data-focusable="true"
        onClick={() => navigate(`/game/${game.id}`)}
        onMouseEnter={() => backdropUrl && setBackdrop(backdropId, backdropUrl)}
        onMouseLeave={() => clearBackdrop(backdropId)}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuOpen((open) => !open);
        }}
        className={`group relative aspect-[var(--card-aspect)] w-[var(--card-width)] overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-1)] text-left ${
          coverFocused ? "focus-ring" : ""
        }`}
      >
        <div
          className="absolute inset-0 grid place-items-center p-[var(--sp-4)] text-center"
          style={{ background: gradientFor(game.title) }}
        >
          <span className="text-display text-[var(--text-lg)] leading-tight line-clamp-4">
            {game.title}
          </span>
        </div>

        {gridSrc && (
          <img
            src={gridSrc}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setImageFailed(true)}
            className="absolute inset-0 h-full w-full object-contain"
          />
        )}

        {game.metadataStatus === "pending" && (
          <div className="absolute inset-0 bg-[var(--surface-1)]/40" />
        )}
        {game.unreadNews && (
          <span
            aria-label="Unread official news"
            className="absolute right-[var(--sp-2)] top-[var(--sp-2)] h-2.5 w-2.5 rounded-full bg-[var(--accent)] shadow-[0_0_8px_rgba(var(--accent-rgb),0.9)]"
          />
        )}
        {startedAt !== null && (
          <span className="absolute left-[var(--sp-2)] top-[var(--sp-2)] rounded-[var(--radius-pill)] bg-[var(--accent)] px-[var(--sp-2)] py-[var(--sp-1)] text-[var(--text-xs)] font-bold tabular-nums text-[var(--accent-ink)]">
            Playing {formatClock(elapsed)}
          </span>
        )}
        <span className="absolute bottom-[var(--sp-2)] right-[var(--sp-2)] rounded-[var(--radius-sm)] bg-black/70 px-[var(--sp-2)] py-[var(--sp-1)] text-[var(--text-xs)] text-white opacity-0 transition-opacity group-hover:opacity-100">
          {game.totalPlaytimeSecs > 0 ? formatPlaytime(game.totalPlaytimeSecs) : "Not played"}
        </span>
      </button>

      <button
        type="button"
        onClick={() => navigate(`/game/${game.id}`)}
        className="truncate px-[var(--sp-1)] text-left text-[var(--text-sm)] font-semibold hover:text-[var(--accent)]"
      >
        {game.title}
      </button>

      <div className="flex items-center gap-[var(--sp-1)] px-[var(--sp-1)] font-[var(--font-label)] text-[0.6875rem] text-[var(--text-faint)]">
        <span>
          {game.totalPlaytimeSecs > 0
            ? formatPlaytime(game.totalPlaytimeSecs)
            : "Not played"}
        </span>
        {startedAt !== null && (
          <span className="text-[var(--accent)]">· Playing</span>
        )}
        {game.unreadNews && (
          <span
            aria-label="Unread news"
            className="ml-auto h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
          />
        )}
      </div>

      {menuOpen && (
        <div className="absolute left-0 top-0 z-30 w-52 rounded-[var(--radius-card)] border border-[var(--border-strong)] bg-[var(--surface-2)] p-[var(--sp-1)] shadow-[var(--shadow-lg)]">
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              onClick={action.run}
              className={`block w-full rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-left text-[var(--text-sm)] hover:bg-[var(--surface-hover)] ${
                action.label === "Remove" ? "text-[var(--danger)]" : ""
              }`}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
