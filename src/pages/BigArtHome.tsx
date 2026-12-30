import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { FocusableButton } from "../components/FocusableButton";
import { GameCard } from "../components/GameCard";
import { artworkOf, artworkSrc } from "../lib/artwork";
import { formatPlaytime } from "../lib/format";
import { useUiStore } from "../store/uiStore";
import type { Game } from "../types";

function GameArtworkUrl(game: Game): string | null {
  return artworkSrc(
    artworkOf(game, "hero") ?? artworkOf(game, "wide") ?? artworkOf(game, "grid"),
  );
}

/**
 * Big Art home: the selected game's artwork fills the screen behind a
 * carousel pinned to the bottom, Steam Big Picture style. The most
 * recently played game gets a wide banner tile; the rest are portrait
 * covers. There is nothing else on the page.
 */
export function BigArtHome({
  games,
  running,
  onPlay,
}: {
  /** Games eligible for the carousel (respecting search/filter). */
  games: Game[];
  running: Record<string, number>;
  onPlay: (game: Game) => void;
}) {
  const navigate = useNavigate();
  const setBackdrop = useUiStore((state) => state.setBackdrop);
  const backdrop = useUiStore((state) => state.backdrop);
  const [selected, setSelected] = useState<Game | null>(null);

  // Recently Played: most recently opened first, then the rest of the list.
  const recentGames = useMemo(() => {
    const played = games
      .filter((game) => game.lastPlayedAt !== null)
      .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0));
    const rest = games.filter((game) => game.lastPlayedAt === null);
    return [...played, ...rest];
  }, [games]);

  // The wide banner tile belongs to the most recently played game.
  const wideGameId = recentGames[0]?.lastPlayedAt !== null ? recentGames[0]?.id : null;

  // A remembered selection must still be in the (possibly filtered) list;
  // otherwise the header/backdrop would keep showing a game the current
  // search has hidden.
  const selectedGame =
    (selected && recentGames.some((g) => g.id === selected.id) ? selected : null) ??
    recentGames[0] ??
    null;
  const selectedUrl = selectedGame ? GameArtworkUrl(selectedGame) : null;

  // Keep the Big Art background on the selected game whenever no card is
  // currently driving the backdrop (initial focus, after blur, …). Card
  // focus/hover still wins while it lasts via GameCard's own backdrop calls.
  useEffect(() => {
    if (!backdrop && selectedUrl) setBackdrop("bigart-home", selectedUrl);
  }, [backdrop, selectedUrl, setBackdrop]);

  useEffect(
    () => () => {
      useUiStore.getState().clearBackdrop("bigart-home");
    },
    [],
  );

  const onCardFocus = useCallback(
    (game: Game) => (focused: boolean) => {
      if (focused) setSelected(game);
    },
    [],
  );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col justify-end">

      {/* Selected game's logo sits above the carousel (left), with its
          total time played at the far right of the same row. The logo and
          backdrop change together as focus/hover moves across tiles. */}
      {selectedGame && (
        <div
          className="mb-[var(--sp-4)] flex items-end justify-between gap-[var(--sp-4)]"
          aria-live="polite"
        >
          {(() => {
            const logoSrc = artworkSrc(artworkOf(selectedGame, "logo"));
            return logoSrc ? (
              <img
                src={logoSrc}
                alt={selectedGame.title}
                className="max-h-[calc(72px*var(--scale))] w-auto max-w-[min(480px,60vw)] object-contain object-left drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]"
              />
            ) : (
              <h2 className="text-[length:var(--text-2xl)] font-semibold leading-tight">
                {selectedGame.title}
              </h2>
            );
          })()}
          <p className="shrink-0 text-right text-[length:var(--text-sm)] text-[var(--text-muted)]">
            {running[selectedGame.id] !== undefined
              ? "Now playing"
              : `${formatPlaytime(selectedGame.totalPlaytimeSecs)} played`}
            {(selectedGame.status !== "owned" || selectedGame.userRating > 0 || selectedGame.tags.length > 0) && (
              <span className="block capitalize">
                {[
                  selectedGame.status !== "owned" ? selectedGame.status : null,
                  selectedGame.userRating > 0 ? "★".repeat(selectedGame.userRating) : null,
                  ...selectedGame.tags.slice(0, 3),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            )}
          </p>
        </div>
      )}

      {/* No-match state: the library itself is non-empty (EmptyState covers
          that case in the parent), so an empty shelf means the current
          search/filter hid everything. Say so instead of a lone tile. */}
      {recentGames.length === 0 && (
        <div className="mb-[var(--sp-4)] rounded-[var(--radius-card)] bg-[var(--surface-1)]/70 px-[var(--sp-5)] py-[var(--sp-4)] backdrop-blur-sm">
          <p className="font-semibold">No games match right now</p>
          <p className="mt-[var(--sp-1)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
            Your search or filter is hiding every game. Clear the search with
            the search button above, or open the Library to browse everything.
          </p>
        </div>
      )}

      {/* Carousel at the bottom: the focused card drives the background. */}
      {/* Padding inside the scrollport so the focused tile's glow ring and
          scale-up are never clipped at the container edges. */}
      <div className="no-scrollbar flex items-end gap-[var(--sp-3)] overflow-x-auto px-[var(--sp-4)] pb-[var(--sp-4)] pt-[var(--sp-3)]">
        {recentGames.map((game) => {
          const wide = game.id === wideGameId;
          return (
            <GameCard
              key={game.id}
              game={game}
              startedAt={running[game.id] ?? null}
              onPlay={() => onPlay(game)}
              idPrefix="shelf"
              width={wide ? "calc(342px * var(--scale))" : "calc(107px * var(--scale))"}
              aspect={wide ? "92 / 43" : "2 / 3"}
              wideImageSrc={
                wide
                  ? artworkSrc(
                      artworkOf(game, "wide") ??
                        artworkOf(game, "hero") ??
                        artworkOf(game, "grid"),
                    )
                  : undefined
              }
              onFocusChange={onCardFocus(game)}
            />
          );
        })}
        {/* End-of-row tile, like Steam's: jump to the full Library grid. */}
        <FocusableButton
          id="home-view-library"
          group="shelf"
          onSelect={() => navigate("/browse")}
          style={{ width: "calc(107px * var(--scale))", aspectRatio: "2 / 3" }}
          className="grid shrink-0 place-items-center rounded-[var(--radius-card)] bg-[var(--surface-2)]/70 p-[var(--sp-3)] text-center backdrop-blur-sm"
        >
          <span className="text-[length:var(--text-sm)] leading-snug text-[var(--text-muted)]">
            View more in your Library
          </span>
        </FocusableButton>
      </div>
    </div>
  );
}
