import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useFocusable } from "../controller/useFocusable";
import { api } from "../lib/api";
import { artworkOf, artworkSrc } from "../lib/artwork";
import { useElapsed } from "../lib/events";
import { formatClock, formatPlaytime } from "../lib/format";
import { useUiStore } from "../store/uiStore";
import type { Game } from "../types";

/** Flat plum shades sampled from the Figma homepage cards. */
const CARD_PALETTE = ["#50366b", "#3b2c55", "#343055", "#62445f", "#493967", "#443157"];

function hashOf(title: string) {
  let hash = 0;
  for (const char of title) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(hash);
}

/** Simple lavender motif for games without artwork, as in the Figma cards. */
function CardMotif({ title }: { title: string }) {
  const motif = hashOf(title) % 5;
  const common = "absolute left-1/2 top-[34%] -translate-x-1/2 -translate-y-1/2";
  if (motif === 0) {
    return (
      <svg viewBox="0 0 100 100" className={`${common} w-2/5`} aria-hidden="true">
        <circle cx="50" cy="50" r="26" fill="#c696eb" />
      </svg>
    );
  }
  if (motif === 1) {
    return (
      <svg viewBox="0 0 100 100" className={`${common} w-3/5`} aria-hidden="true">
        <ellipse cx="50" cy="50" rx="34" ry="13" fill="none" stroke="#f4f1e8" strokeWidth="3" />
        <circle cx="50" cy="50" r="13" fill="#f4f1e8" />
      </svg>
    );
  }
  if (motif === 2) {
    return (
      <svg viewBox="0 0 100 100" className={`${common} w-3/5`} aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <path
            key={i}
            d={`M8 ${34 + i * 18} Q 25 ${22 + i * 18} 42 ${34 + i * 18} T 76 ${34 + i * 18} T 92 ${30 + i * 18}`}
            fill="none"
            stroke="#ac93d4"
            strokeWidth="5"
            strokeLinecap="round"
          />
        ))}
      </svg>
    );
  }
  if (motif === 3) {
    return (
      <svg viewBox="0 0 100 100" className={`${common} w-2/5`} aria-hidden="true">
        {[0, 1, 2].flatMap((row) =>
          [0, 1, 2].map((col) => (
            <rect
              key={`${row}-${col}`}
              x={14 + col * 26}
              y={14 + row * 26}
              width="18"
              height="18"
              rx="4"
              fill="#dec2f7"
            />
          )),
        )}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 100 100" className={`${common} w-3/5`} aria-hidden="true">
      <path d="M10 78 L38 38 L52 58 L64 44 L90 78 Z" fill="#d9cae8" />
    </svg>
  );
}

export function GameCard({
  game,
  startedAt,
  onPlay,
  idPrefix = "game",
  width = "var(--card-width)",
  onFocusChange,
}: {
  game: Game;
  /** Session start time when the game is running, otherwise null. */
  startedAt: number | null;
  onPlay: () => void;
  /** Distinguishes the same game shown in a shelf and in the grid. */
  idPrefix?: string;
  /** CSS width for the card (Big Art carousel overrides the grid token). */
  width?: string;
  /** Notified when controller focus enters/leaves this card. */
  onFocusChange?: (focused: boolean) => void;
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
  // Keep the latest callback in a ref and out of the effect deps: parents
  // pass a fresh `onFocusChange` closure on every render, and depending on
  // it re-ran this effect after each backdrop update — an infinite render
  // loop (Maximum update depth exceeded) that blanked the whole app the
  // moment a card took focus.
  const onFocusChangeRef = useRef(onFocusChange);
  onFocusChangeRef.current = onFocusChange;

  useEffect(() => {
    if (coverFocused && backdropUrl) setBackdrop(backdropId, backdropUrl);
    if (!coverFocused) clearBackdrop(backdropId);
  }, [coverFocused, backdropUrl, backdropId, setBackdrop, clearBackdrop]);

  useEffect(() => {
    onFocusChangeRef.current?.(coverFocused);
  }, [coverFocused]);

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
      className="relative shrink-0 transition-transform duration-150 ease-out hover:-translate-y-0.5"
      style={{ width }}
    >
      <button
        ref={coverRef as React.RefObject<HTMLButtonElement>}
        type="button"
        data-focusable="true"
        aria-label={`${game.title}${game.totalPlaytimeSecs > 0 ? `, ${formatPlaytime(game.totalPlaytimeSecs)} played` : ", not played yet"}`}
        onClick={() => navigate(`/game/${game.id}`)}
        onMouseEnter={() => backdropUrl && setBackdrop(backdropId, backdropUrl)}
        onMouseLeave={() => clearBackdrop(backdropId)}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuOpen((open) => !open);
        }}
        style={{ width }}
        className={`group relative block aspect-[var(--card-aspect)] w-full overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-1)] text-left ${
          coverFocused ? "focus-ring" : ""
        }`}
      >
        {/* Flat plum card + lavender motif underneath real artwork. */}
        <div
          className="absolute inset-0"
          style={{
            background: CARD_PALETTE[hashOf(game.title) % CARD_PALETTE.length],
          }}
        >
          <CardMotif title={game.title} />
        </div>

        {gridSrc && (
          <img
            src={gridSrc}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setImageFailed(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}

        {/* Title sits inside the card, bottom-left, as in the Figma design. */}
        <span className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/55 to-transparent" />
        <span className="absolute bottom-0 left-0 max-w-full px-[var(--sp-2)] py-[var(--sp-2)] text-[length:var(--text-base)] font-bold leading-tight text-[var(--text)] line-clamp-2">
          {game.title}
        </span>

        {game.metadataStatus === "pending" && (
          <div className="absolute inset-0 bg-[var(--surface-1)]/40" />
        )}
        {game.unreadNews && (
          <span
            aria-label="Unread official news"
            className="absolute right-[var(--sp-2)] top-[var(--sp-2)] h-2.5 w-2.5 rounded-full bg-[var(--accent-bright)] shadow-[0_0_8px_rgba(var(--accent-rgb),0.9)]"
          />
        )}
        {startedAt !== null && (
          <span className="absolute left-[var(--sp-2)] top-[var(--sp-2)] rounded-[var(--radius-pill)] bg-[var(--accent-bright)] px-[var(--sp-2)] py-[var(--sp-1)] text-[length:var(--text-xs)] font-bold tabular-nums text-[var(--accent-ink)]">
            Playing {formatClock(elapsed)}
          </span>
        )}
      </button>

      {menuOpen && (
        <div className="absolute left-0 top-0 z-30 w-52 rounded-[var(--radius-card)] border border-[var(--border-strong)] bg-[var(--surface-2)] p-[var(--sp-1)] shadow-[var(--shadow-lg)]">
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              onClick={action.run}
              className={`block w-full rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-left text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)] ${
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
