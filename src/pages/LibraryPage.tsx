import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { EmptyState } from "../components/EmptyState";
import { FocusableButton } from "../components/FocusableButton";
import { NewsCard } from "../components/NewsCard";
import { VirtualGameGrid } from "../components/VirtualGameGrid";
import { api } from "../lib/api";
import { artworkOf, artworkSrc } from "../lib/artwork";
import { useRunningSessions } from "../lib/events";
import { useNewsActions } from "../lib/useNewsActions";
import { useUiStore } from "../store/uiStore";
import type { Game, NewsResponse } from "../types";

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
    <section
      className="relative mb-[var(--sp-6)] overflow-hidden rounded-[var(--radius-card)]"
      style={{
        backgroundColor: "#50366b",
        backgroundImage: heroSrc
          ? `linear-gradient(90deg, rgba(33,23,46,0.88), rgba(33,23,46,0.25) 60%), url("${heroSrc}")`
          : undefined,
        backgroundSize: heroSrc ? "cover" : undefined,
        backgroundPosition: heroSrc ? "center" : undefined,
        backgroundRepeat: heroSrc ? "no-repeat" : undefined,
      }}
    >
      {/* Lavender moon + plum peaks, as drawn behind the Figma hero. */}
      {!heroSrc && (
        <svg
          viewBox="0 0 640 400"
          preserveAspectRatio="xMaxYMax meet"
          className="absolute inset-y-0 right-0 h-full w-[62%] min-w-[340px]"
          aria-hidden="true"
        >
          <circle cx="470" cy="150" r="115" fill="#c696eb" />
          <path d="M190 400 L375 215 L445 292 L500 242 L640 400 Z" fill="#21172e" />
        </svg>
      )}
      <div className="relative z-10 flex min-h-[var(--banner-h)] items-end p-[var(--sp-8)]">
        <div className="max-w-2xl">
          {logoSrc ? (
            <img
              src={logoSrc}
              alt={game.title}
              className="max-h-28 object-contain"
              style={{ maxWidth: "min(480px, 60vw)" }}
            />
          ) : (
            <h2
              className="text-display leading-[1.02] text-[var(--text)]"
              style={{ fontSize: "clamp(2.2rem, 4.6vw, calc(76px * var(--scale)))" }}
            >
              {game.title}
            </h2>
          )}
          <FocusableButton
            id="hero-play"
            group="hero"
            onSelect={onPlay}
            className="mt-[var(--sp-5)] inline-flex items-center gap-[var(--sp-2)] rounded-[var(--radius-sm)] bg-[var(--accent-bright)] px-[var(--sp-6)] py-[var(--sp-3)] text-[length:var(--text-lg)] font-bold text-[var(--accent-ink)] hover:bg-[var(--accent-2)]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M8 5.5v13l11-6.5-11-6.5Z" />
            </svg>
            Play
          </FocusableButton>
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

  const newsActions = useNewsActions();

  // View cycles the sort order so it works with a controller alone.
  useEffect(() => {
    setPageActions({
      view: () =>
        setSort((current) => {
          const index = sorts.findIndex((option) => option.key === current);
          return sorts[(index + 1) % sorts.length].key;
        }),
      hints: [
        { button: "select", label: "Play" },
        { button: "options", label: "Options" },
        { button: "view", label: "Sort" },
        { button: "menu", label: "Panel" },
      ],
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
  // Homepage news strip (Figma): the latest cached headlines across games.
  const { data: homeNews } = useQuery<NewsResponse>({
    queryKey: ["news", null, false, false],
    queryFn: () => api.getNews(null, false, false),
    enabled: Boolean(games && games.length > 0),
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
        <p className="mt-[var(--sp-2)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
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
          <span className="text-[length:var(--text-sm)]">
            Add a free SteamGridDB key to fetch covers, banners and logos automatically.
          </span>
          <button
            type="button"
            onClick={() => navigate("/settings")}
            className="shrink-0 rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)]"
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

      <div className="mb-[var(--sp-4)] flex flex-wrap items-center gap-[var(--sp-3)]">
        <select
          aria-label="Sort games"
          value={sort}
          onChange={(event) => setSort(event.target.value as SortKey)}
          className="cursor-pointer border-0 bg-transparent px-0 py-[var(--sp-1)] font-[var(--font-label)] text-[length:var(--text-sm)] text-[var(--text-muted)] outline-none hover:text-[var(--text)]"
        >
          {sorts.map((option) => (
            <option key={option.key} value={option.key}>
              {option.label}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap gap-[var(--sp-3)]">
          {filters.map((option) => (
            <FocusableButton
              key={option.key}
              id={`filter-${option.key}`}
              group="filters"
              onSelect={() => setFilter(option.key)}
              className={`px-0 py-[var(--sp-1)] font-[var(--font-label)] text-[length:var(--text-sm)] ${
                filter === option.key
                  ? "text-[var(--text)] underline decoration-[var(--accent)] decoration-2 underline-offset-[6px]"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {option.label}
            </FocusableButton>
          ))}
        </div>
        <span className="ml-auto font-[var(--font-label)] text-[length:var(--text-sm)] text-[var(--text-faint)]">
          {visible.length} {visible.length === 1 ? "game" : "games"}
        </span>
      </div>

      <h2 className="mb-[var(--sp-3)] text-[length:var(--text-xl)] font-bold text-[var(--text)]">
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
        <p className="mt-[var(--sp-4)] text-[length:var(--text-sm)] text-[var(--danger)]">
          {launch.error instanceof Error ? launch.error.message : String(launch.error)}
        </p>
      )}

      {homeNews && homeNews.items.length > 0 && (
        <section className="mt-[var(--sp-8)]">
          <h2 className="mb-[var(--sp-3)] text-[length:var(--text-xl)] font-bold text-[var(--text)]">
            News
          </h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-[var(--sp-4)]">
            {homeNews.items.slice(0, 4).map((item) => (
              <NewsCard
                key={item.id}
                item={item}
                compact
                gameTitle={(games ?? []).find((g) => g.id === item.gameId)?.title}
                onSelect={(selected) => void newsActions.select(selected)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
