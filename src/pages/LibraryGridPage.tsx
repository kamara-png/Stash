import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import { EmptyState } from "../components/EmptyState";
import { FocusableButton } from "../components/FocusableButton";
import { GameCard } from "../components/GameCard";
import { api } from "../lib/api";
import { useRunningSessions } from "../lib/events";
import { useUiStore } from "../store/uiStore";
import type { Game } from "../types";

type SortKey = "recent" | "az" | "played" | "added" | "rating";
type FilterKey = "all" | "fav" | "unplayed" | "backlog" | "completed";

const sorts: Array<{ key: SortKey; label: string }> = [
  { key: "recent", label: "Recently played" },
  { key: "az", label: "A to Z" },
  { key: "played", label: "Most played" },
  { key: "added", label: "Recently added" },
  { key: "rating", label: "Highest rated" },
];

const filters: Array<{ key: FilterKey; label: string }> = [
  { key: "all", label: "All games" },
  { key: "fav", label: "Favorites" },
  { key: "unplayed", label: "Unplayed" },
  { key: "backlog", label: "Backlog" },
  { key: "completed", label: "Completed" },
];

/**
 * The full Library, Steam Big Picture style: a grid of portrait covers over
 * the focused game's backdrop artwork. Home (the recent-games carousel)
 * lives at /library; this page is at /browse, linked as "Library" in the
 * drawer. Focus and hover drive the background art via GameCard.
 */
export function LibraryGridPage() {
  const queryClient = useQueryClient();
  const search = useUiStore((state) => state.search);
  const setPageActions = useUiStore((state) => state.setPageActions);
  const running = useRunningSessions();
  const [sort, setSort] = useState<SortKey>("recent");
  const [sortApplied, setSortApplied] = useState(false);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [collectionId, setCollectionId] = useState<string>("all");
  const { data: collections } = useQuery({
    queryKey: ["collections"],
    queryFn: api.listCollections,
  });

  useEffect(() => {
    setPageActions({
      hints: [
        { button: "select", label: "Open" },
        { button: "options", label: "Options" },
        { button: "menu", label: "Panel" },
      ],
    });
    return () => setPageActions({});
  }, [setPageActions]);

  // The Library grid has no backdrop artwork, plain background only.
  useEffect(() => {
    useUiStore.setState({ backdrop: null });
  }, []);

  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });
  // Apply the saved default sort once, without overriding later choices.
  useEffect(() => {
    if (sortApplied || !settings) return;
    const saved = settings.defaultSort;
    if (typeof saved === "string" && sorts.some((option) => option.key === saved)) {
      setSort(saved as SortKey);
    }
    setSortApplied(true);
  }, [settings, sortApplied]);

  const { data: games, isPending, isError, error } = useQuery({
    queryKey: ["games"],
    queryFn: api.listGames,
  });

  const launch = useMutation({
    // Grid launches have no preflight dialog: the backend warns in the log
    // when a physical pad is connected and launches anyway (like the tray).
    mutationFn: (id: string) => api.launchGame(id, undefined, true),
    onError: (cause) => console.error(cause),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["games"] }),
  });

  const showHidden = Boolean(settings?.showHidden);

  const visible = useMemo(() => {
    let list = (games ?? []).filter((game) => showHidden || !game.hidden);
    switch (filter) {
      case "fav": list = list.filter((g) => g.favorite); break;
      case "unplayed": list = list.filter((g) => g.totalPlaytimeSecs === 0); break;
      case "backlog": list = list.filter((g) => g.status === "backlog" || g.totalPlaytimeSecs === 0); break;
      case "completed": list = list.filter((g) => g.status === "completed"); break;
      default: break;
    }
    if (collectionId !== "all") {
      list = list.filter((g) => g.collectionIds.includes(collectionId));
    }
    const term = search.trim().toLowerCase();
    if (term) {
      list = list.filter((game) =>
        game.title.toLowerCase().includes(term) ||
        (game.developer ?? "").toLowerCase().includes(term) ||
        game.tags.some((tag) => tag.toLowerCase().includes(term)),
      );
    }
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
      case "rating":
        sorted.sort((a, b) => b.userRating - a.userRating || b.totalPlaytimeSecs - a.totalPlaytimeSecs);
        break;
      default:
        sorted.sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0));
    }
    return sorted;
  }, [games, search, sort, showHidden, filter, collectionId]);

  if (isPending) {
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(107px*var(--scale)),1fr))] gap-[var(--sp-5)]">
        {Array.from({ length: 8 }, (_, index) => (
          <div
            key={index}
            className="aspect-[2/3] animate-pulse rounded-[var(--radius-card)] bg-[var(--surface-1)]"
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
    <div className="flex flex-col gap-[var(--sp-5)]">
      <div className="flex flex-wrap items-end justify-between gap-[var(--sp-4)]">
        <div>
          <h1 className="text-[length:var(--text-2xl)] font-semibold leading-tight">Library</h1>
          <p className="mt-[var(--sp-1)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
            {visible.length} {visible.length === 1 ? "game" : "games"}
            {search.trim() ? ` matching “${search.trim()}”` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-[var(--sp-1)]" role="group" aria-label="Sort library">
          {sorts.map((entry) => (
            <FocusableButton
              key={entry.key}
              id={`library-sort-${entry.key}`}
              group="library-sort"
              aria-pressed={sort === entry.key}
              onSelect={() => setSort(entry.key)}
              className={`rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] font-medium ${
                sort === entry.key
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {entry.label}
            </FocusableButton>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-[var(--sp-1)]" role="group" aria-label="Filter library">
        {filters.map((entry) => (
          <FocusableButton
            key={entry.key}
            id={`library-filter-${entry.key}`}
            group="library-filter"
            aria-pressed={filter === entry.key}
            onSelect={() => setFilter(entry.key)}
            className={`rounded-[var(--radius-pill)] px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] font-medium ${
              filter === entry.key
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {entry.label}
          </FocusableButton>
        ))}
        <FocusableButton
          id="library-collection"
          group="library-filter"
          aria-label={`Collection: ${collectionId === "all" ? "All collections" : (collections ?? []).find((c) => c.id === collectionId)?.name ?? "All collections"}. Activate to change`}
          onSelect={() => {
            const ids = ["all", ...(collections ?? []).map((c) => c.id)];
            setCollectionId(ids[(ids.indexOf(collectionId) + 1) % ids.length]);
          }}
          className="rounded-[var(--radius-pill)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          {(collections ?? []).find((c) => c.id === collectionId)?.name ?? "All collections"} ›
        </FocusableButton>
      </div>

      {visible.length === 0 ? (
        <p className="py-[var(--sp-8)] text-center text-[length:var(--text-sm)] text-[var(--text-muted)]">
          No games match{search.trim() ? ` “${search.trim()}”` : " this filter"}.
        </p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(107px*var(--scale)),1fr))] gap-[var(--sp-5)]">
          {visible.map((game: Game) => (
            <GameCard
              key={game.id}
              game={game}
              startedAt={running[game.id] ?? null}
              onPlay={() => launch.mutate(game.id)}
              width="100%"
              hoverBackdrop={false}
              showBackdrop={false}
            />
          ))}
        </div>
      )}

      {launch.isError && (
        <p className="text-[length:var(--text-sm)] text-[var(--danger)]">
          {launch.error instanceof Error ? launch.error.message : String(launch.error)}
        </p>
      )}
    </div>
  );
}
