import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { FocusableButton } from "../components/FocusableButton";
import { GameCard } from "../components/GameCard";
import { NewsCard } from "../components/NewsCard";
import { api } from "../lib/api";
import { artworkOf, artworkSrc } from "../lib/artwork";
import { formatPlaytime, relativeTime } from "../lib/format";
import { useNewsActions } from "../lib/useNewsActions";
import { useUiStore } from "../store/uiStore";
import type { Game, NewsResponse } from "../types";

export type BigArtTab = "whatsnew" | "friends" | "recommended";

export const BIG_ART_TABS: Array<{ key: BigArtTab; label: string }> = [
  { key: "whatsnew", label: "What's New" },
  { key: "friends", label: "Friends" },
  { key: "recommended", label: "Recommended" },
];

/** "3 HRS" / "45 MINS" for the last-two-weeks playtime line. */
function formatTwoWeeks(secs: number): string {
  if (secs >= 3600) {
    const hours = Math.round(secs / 3600);
    return `${hours} HR${hours === 1 ? "" : "S"}`;
  }
  const minutes = Math.round(secs / 60);
  return `${minutes} MIN${minutes === 1 ? "" : "S"}`;
}

function GameArtworkUrl(game: Game): string | null {
  return artworkSrc(artworkOf(game, "hero") ?? artworkOf(game, "grid"));
}

/**
 * Big Art home — the only home presentation (v0.2.5: no standard/Big
 * Picture home switch remains): the selected game's artwork fills the
 * screen behind a Recently Played carousel, with What's New / Friends /
 * Recommended tabs below. Other pages keep their standard layouts — this
 * is a Home-screen presentation, not a separate version of every page.
 *
 * Stash has no friends service or store recommendations, so the Friends tab
 * shows the player's own recent activity (labelled as such) and Recommended
 * is built from the local library (favourites, most played, unplayed adds).
 */
export function BigArtHome({
  games,
  allGames,
  running,
  onPlay,
  tab,
  onTabChange,
}: {
  /** Games eligible for the carousel (respecting search/filter). */
  games: Game[];
  /** Full library, for news titles and recommendations. */
  allGames: Game[];
  running: Record<string, number>;
  onPlay: (game: Game) => void;
  tab: BigArtTab;
  onTabChange: (tab: BigArtTab) => void;
}) {
  const navigate = useNavigate();
  const newsActions = useNewsActions();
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

  const selectedGame = selected ?? recentGames[0] ?? null;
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

  const { data: stats } = useQuery({
    queryKey: ["playtimeStats", selectedGame?.id ?? ""],
    queryFn: () => api.getPlaytimeStats(selectedGame!.id),
    enabled: Boolean(selectedGame),
    staleTime: 30_000,
  });
  const twoWeeksSecs = useMemo(
    () => (stats?.last14Days ?? []).reduce((sum, day) => sum + day.secs, 0),
    [stats],
  );

  const { data: news } = useQuery<NewsResponse>({
    queryKey: ["news", null, false, false],
    queryFn: () => api.getNews(null, false, false),
  });
  const titles = useMemo(() => {
    const map = new Map<string, string>();
    for (const game of allGames) map.set(game.id, game.title);
    return map;
  }, [allGames]);

  const recommended = useMemo(() => {
    const seen = new Set<string>();
    const pick = (list: Game[]) =>
      list.filter((game) => {
        if (seen.has(game.id)) return false;
        seen.add(game.id);
        return true;
      });
    return [
      ...pick(allGames.filter((g) => g.favorite).sort((a, b) => b.totalPlaytimeSecs - a.totalPlaytimeSecs)),
      ...pick([...allGames].sort((a, b) => b.totalPlaytimeSecs - a.totalPlaytimeSecs)),
      ...pick(
        allGames
          .filter((g) => g.totalPlaytimeSecs === 0)
          .sort((a, b) => b.addedAt - a.addedAt),
      ),
    ].slice(0, 8);
  }, [allGames]);

  return (
    <div>
      <p className="font-[var(--font-label)] text-[length:var(--text-sm)] font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]">
        Recent games
      </p>

      {/* Recently Played carousel: the focused card drives the background. */}
      <div className="no-scrollbar mt-[var(--sp-3)] flex gap-[var(--sp-4)] overflow-x-auto pb-[var(--sp-2)]">
        {recentGames.map((game) => (
          <GameCard
            key={game.id}
            game={game}
            startedAt={running[game.id] ?? null}
            onPlay={() => onPlay(game)}
            idPrefix="shelf"
            width="calc(182px * var(--scale))"
            onFocusChange={onCardFocus(game)}
          />
        ))}
      </div>

      {/* Selected-game metadata, directly under the carousel. */}
      {selectedGame && (
        <div className="mt-[var(--sp-2)]" aria-live="polite">
          <h2 className="text-display text-[length:var(--text-2xl)] leading-tight">
            {selectedGame.title}
          </h2>
          <p className="mt-[var(--sp-1)] font-[var(--font-label)] text-[length:var(--text-sm)] uppercase tracking-[0.14em] text-[var(--text-muted)]">
            {running[selectedGame.id] !== undefined
              ? "Now playing · "
              : selectedGame.lastPlayedAt !== null
                ? `Last played ${relativeTime(selectedGame.lastPlayedAt)} · `
                : ""}
            Last two weeks: {formatTwoWeeks(twoWeeksSecs)} · {formatPlaytime(selectedGame.totalPlaytimeSecs)} played
          </p>
        </div>
      )}

      {/* Home tabs */}
      <div className="mt-[var(--sp-6)] flex flex-wrap gap-[var(--sp-6)]" role="tablist" aria-label="Home">
        {BIG_ART_TABS.map((entry) => (
          <FocusableButton
            key={entry.key}
            id={`home-tab-${entry.key}`}
            group="home-tabs"
            role="tab"
            aria-selected={tab === entry.key}
            onSelect={() => onTabChange(entry.key)}
            className={`px-0 py-[var(--sp-1)] font-[var(--font-label)] text-[length:var(--text-base)] font-semibold uppercase tracking-[0.14em] ${
              tab === entry.key
                ? "text-[var(--text)] underline decoration-[var(--accent-bright)] decoration-[3px] underline-offset-[8px]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {entry.label}
          </FocusableButton>
        ))}
      </div>

      <div className="mt-[var(--sp-5)]">
        {tab === "whatsnew" && (
          news && news.items.length > 0 ? (
            <div className="no-scrollbar flex gap-[var(--sp-4)] overflow-x-auto pb-[var(--sp-2)]">
              {news.items.slice(0, 6).map((item, index) => (
                <div
                  key={item.id}
                  className="w-[min(calc(360px*var(--scale)),82vw)] shrink-0"
                >
                  <NewsCard
                    item={item}
                    bigArt
                    eager={index < 3}
                    gameTitle={titles.get(item.gameId)}
                    onSelect={(selectedItem) => void newsActions.select(selectedItem)}
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="py-[var(--sp-6)] text-[var(--text-muted)]">
              No news yet — refresh a game to see its latest updates here.
            </p>
          )
        )}

        {tab === "friends" && (
          <div className="max-w-3xl">
            <p className="mb-[var(--sp-3)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
              Stash doesn&apos;t connect to friends&apos; accounts, so this tab
              shows your own recent activity instead of anyone else&apos;s.
            </p>
            <div className="flex flex-col gap-[var(--sp-2)]">
              {recentGames.slice(0, 6).map((game) => {
                const thumb = artworkSrc(artworkOf(game, "grid"));
                return (
                  <FocusableButton
                    key={game.id}
                    id={`activity-${game.id}`}
                    group="home-content"
                    onSelect={() => navigate(`/game/${game.id}`)}
                    className="flex items-center gap-[var(--sp-3)] rounded-[var(--radius-card)] bg-[var(--surface-1)]/85 p-[var(--sp-2)] text-left hover:bg-[var(--surface-2)]"
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-[var(--radius-sm)] object-cover"
                      />
                    ) : (
                      <span className="text-display grid h-11 w-11 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-[var(--surface-2)] text-[var(--text-lg)] text-[var(--accent)]">
                        {game.title.charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{game.title}</span>
                      <span className="block font-[var(--font-label)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
                        {game.lastPlayedAt !== null
                          ? `Last played ${relativeTime(game.lastPlayedAt)}`
                          : "Not played yet"}
                        {" · "}
                        {formatPlaytime(game.totalPlaytimeSecs)} played
                        {running[game.id] !== undefined ? " · Now playing" : ""}
                      </span>
                    </span>
                  </FocusableButton>
                );
              })}
              {recentGames.length === 0 && (
                <p className="text-[var(--text-muted)]">No games to show yet.</p>
              )}
            </div>
          </div>
        )}

        {tab === "recommended" && (
          recommended.length > 0 ? (
            <div className="no-scrollbar flex gap-[var(--sp-4)] overflow-x-auto pb-[var(--sp-2)]">
              {recommended.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  startedAt={running[game.id] ?? null}
                  onPlay={() => onPlay(game)}
                  idPrefix="rec"
                />
              ))}
            </div>
          ) : (
            <p className="py-[var(--sp-6)] text-[var(--text-muted)]">
              Add games to your library to see personalised picks here.
            </p>
          )
        )}
      </div>
    </div>
  );
}
