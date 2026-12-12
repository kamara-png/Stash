import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { EmptyState } from "../components/EmptyState";
import { FocusableButton } from "../components/FocusableButton";
import { GameCard } from "../components/GameCard";
import { VirtualGameGrid } from "../components/VirtualGameGrid";
import { api } from "../lib/api";
import { artworkOf, artworkSrc } from "../lib/artwork";
import { useRunningSessions } from "../lib/events";
import { formatPlaytime } from "../lib/format";
import { useUiStore } from "../store/uiStore";
import type { Game } from "../types";

type SortKey = "recent" | "az" | "played" | "added";
type FilterKey = "all" | "favorites" | "unplayed" | "hidden";

const sorts: Array<{ key: SortKey; label: string }> = [
  { key: "recent", label: "Recently played" },
  { key: "az", label: "A to Z" },
  { key: "played", label: "Most played" },
  { key: "added", label: "Recently added" },
];

const filters: Array<{ key: FilterKey; label: string }> = [
  { key: "all", label: "All" },
  { key: "favorites", label: "Favorites" },
  { key: "unplayed", label: "Not played yet" },
  { key: "hidden", label: "Hidden" },
];

function ContinuePlaying({ game, onPlay }: { game: Game; onPlay: () => void }) {
  const heroSrc = artworkSrc(artworkOf(game, "hero"));
  const logoSrc = artworkSrc(artworkOf(game, "logo"));
  return (
    <section className="mb-[var(--sp-6)] overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-1)]">
      <div
        className="flex min-h-[var(--banner-h)] items-end p-[var(--sp-6)]"
        style={{
          background: heroSrc
            ? `linear-gradient(90deg, rgba(11,11,13,0.95), rgba(11,11,13,0.15)), url("${heroSrc}") center / cover no-repeat`
            : "linear-gradient(90deg, rgba(11,11,13,0.95), rgba(11,11,13,0.15)), linear-gradient(150deg, var(--accent), var(--surface-2))",
        }}
      >
        <div className="max-w-lg">
          <span className="text-[var(--text-xs)] uppercase tracking-widest text-[var(--text-muted)]">
            Continue playing
          </span>
          {logoSrc ? (
            <img
              src={logoSrc}
              alt={game.title}
              className="mt-[var(--sp-2)] max-h-24 object-contain"
              style={{ maxWidth: "min(var(--logo-max-width), 360px)" }}
            />
          ) : (
            <h2 className="text-display mt-[var(--sp-2)] text-[var(--text-3xl)] leading-tight">
              {game.title}
            </h2>
          )}
          <p className="mt-[var(--sp-2)] text-[var(--text-sm)] text-[var(--text-muted)]">
            {formatPlaytime(game.totalPlaytimeSecs)} played
          </p>
          <button
            type="button"
            onClick={onPlay}
            className="mt-[var(--sp-4)] rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-6)] py-[var(--sp-3)] text-[var(--text-base)] font-bold text-[var(--accent-ink)]"
          >
            Play
          </button>
        </div>
      </div>
    </section>
  );
}

export function LibraryPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const search = useUiStore((state) => state.search);
  const [sort, setSort] = useState<SortKey>("recent");
  const [filter, setFilter] = useState<FilterKey>("all");
  const running = useRunningSessions();
  const setPageActions = useUiStore((state) => state.setPageActions);

  // View cycles the sort order so it works with a controller alone.
  useEffect(() => {
    setPageActions({
      view: () =>
        setSort((current) => {
          const index = sorts.findIndex((option) => option.key === current);
          return sorts[(index + 1) % sorts.length].key;
        }),
    });
    return () => setPageActions({});
  }, [setPageActions]);

  const { data: games, isPending, isError, error } = useQuery({
    queryKey: ["games"],
    queryFn: api.listGames,
  });
  const { data: keyStatus } = useQuery({
    queryKey: ["sgdbKeyStatus"],
    queryFn: api.sgdbKeyStatus,
  });
  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });

  // Apply the saved default sort once, without overriding later manual choices.
  const [sortApplied, setSortApplied] = useState(false);
  useEffect(() => {
    if (sortApplied || !settings) return;
    const saved = settings.defaultSort;
    if (typeof saved === "string" && sorts.some((option) => option.key === saved)) {
      setSort(saved as SortKey);
    }
    setSortApplied(true);
  }, [settings, sortApplied]);

  const showHidden = Boolean(settings?.showHidden);

  const launch = useMutation({
    mutationFn: (id: string) => api.launchGame(id),
    onError: (cause) => console.error(cause),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["games"] }),
  });

  const visible = useMemo(() => {
    let list = (games ?? []).filter((game) => {
      switch (filter) {
        case "favorites":
          return game.favorite;
        case "unplayed":
          return game.totalPlaytimeSecs === 0;
        case "hidden":
          return game.hidden;
        default:
          return showHidden || !game.hidden;
      }
    });

    const term = search.trim().toLowerCase();
    if (term) list = list.filter((game) => game.title.toLowerCase().includes(term));

    const sorted = [...list];
    switch (sort) {
      case "az":
        sorted.sort((a, b) => (a.sortTitle ?? a.title).localeCompare(b.sortTitle ?? b.title));
        break;
      case "played":
        sorted.sort((a, b) => b.totalPlaytimeSecs - a.totalPlaytimeSecs);
        break;
      case "added":
        sorted.sort((a, b) => b.addedAt - a.addedAt);
        break;
      default:
        sorted.sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0));
    }
    return sorted;
  }, [games, filter, search, sort, showHidden]);

  // Steam-Big-Picture-style shelf: the last played games, most recent first.
  const recentShelf = useMemo(
    () =>
      (games ?? [])
        .filter((game) => !game.hidden && game.lastPlayedAt !== null)
        .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
        .slice(0, 8),
    [games],
  );

  const continueGame = useMemo(
    () => (games ?? []).reduce<Game | null>(
      (best, game) =>
        game.lastPlayedAt !== null &&
        (best === null || game.lastPlayedAt > (best.lastPlayedAt ?? 0))
          ? game
          : best,
      null,
    ),
    [games],
  );

  if (isPending) {
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(var(--card-width),1fr))] gap-[var(--sp-5)]">
        {Array.from({ length: 6 }, (_, index) => (
          <div
            key={index}
            className="aspect-[var(--card-aspect)] animate-pulse rounded-[var(--radius-card)] bg-[var(--surface-1)]"
          />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-[var(--radius-card)] border border-[var(--danger)] bg-[var(--surface-1)] p-[var(--sp-6)]">
        <p className="font-semibold">Couldn&apos;t load your library</p>
        <p className="mt-[var(--sp-2)] text-[var(--text-sm)] text-[var(--text-muted)]">
          {error instanceof Error ? error.message : String(error)}
        </p>
      </div>
    );
  }

  if (!games || games.length === 0) {
    return <EmptyState />;
  }

  return (
    <div>
      {keyStatus && !keyStatus.hasKey && (
        <div className="mb-[var(--sp-5)] flex items-center justify-between gap-[var(--sp-4)] rounded-[var(--radius-card)] border border-[var(--warning)]/40 bg-[var(--surface-1)] px-[var(--sp-4)] py-[var(--sp-3)]">
          <span className="text-[var(--text-sm)]">
            Add a free SteamGridDB key to fetch covers, banners and logos automatically.
          </span>
          <button
            type="button"
            onClick={() => navigate("/settings")}
            className="shrink-0 rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-3)] py-[var(--sp-2)] text-[var(--text-sm)] font-semibold text-[var(--accent-ink)]"
          >
            Open Settings
          </button>
        </div>
      )}

      {continueGame && (
        <ContinuePlaying
          game={continueGame}
          onPlay={() => launch.mutate(continueGame.id)}
        />
      )}

      <div className="mb-[var(--sp-5)] flex flex-wrap items-center gap-[var(--sp-3)]">
        <select
          aria-label="Sort games"
          value={sort}
          onChange={(event) => setSort(event.target.value as SortKey)}
          className="rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-1)] px-[var(--sp-4)] py-[var(--sp-2)] text-[var(--text-sm)] outline-none focus:border-[var(--accent)]"
        >
          {sorts.map((option) => (
            <option key={option.key} value={option.key}>
              {option.label}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap gap-[var(--sp-1)]">
          {filters.map((option) => (
            <FocusableButton
              key={option.key}
              id={`filter-${option.key}`}
              group="filters"
              onSelect={() => setFilter(option.key)}
              className={`rounded-[var(--radius-pill)] border px-[var(--sp-4)] py-[var(--sp-2)] text-[var(--text-sm)] font-semibold ${
                filter === option.key
                  ? "border-[rgba(var(--accent-rgb),0.5)] bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent)]"
                  : "border-transparent bg-[var(--surface-1)] text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {option.label}
            </FocusableButton>
          ))}
        </div>
        <span className="ml-auto text-[var(--text-sm)] text-[var(--text-muted)]">
          {visible.length} {visible.length === 1 ? "game" : "games"}
        </span>
      </div>

      {recentShelf.length > 0 && (
        <section className="mb-[var(--sp-6)]">
          <h2 className="text-display mb-[var(--sp-3)] text-[var(--text-xl)]">
            Recently played
          </h2>
          <div className="flex gap-[var(--sp-3)] overflow-x-auto pb-[var(--sp-2)]">
            {recentShelf.map((game) => (
              <GameCard
                key={`shelf-${game.id}`}
                idPrefix="shelf"
                game={game}
                startedAt={running[game.id] ?? null}
                onPlay={() => launch.mutate(game.id)}
              />
            ))}
          </div>
        </section>
      )}

      <h2 className="text-display mb-[var(--sp-3)] text-[var(--text-xl)]">
        Your games
      </h2>

      {visible.length === 0 ? (
        <p className="py-[var(--sp-10)] text-center text-[var(--text-muted)]">
          No games match this view.
        </p>
      ) : (
        <VirtualGameGrid
          games={visible}
          running={running}
          onPlay={(game) => launch.mutate(game.id)}
        />
      )}

      {launch.isError && (
        <p className="mt-[var(--sp-4)] text-[var(--text-sm)] text-[var(--danger)]">
          {launch.error instanceof Error ? launch.error.message : String(launch.error)}
        </p>
      )}
    </div>
  );
}
