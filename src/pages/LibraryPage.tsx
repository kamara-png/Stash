import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { BigArtHome } from "./BigArtHome";
import { EmptyState } from "../components/EmptyState";
import { FocusableButton } from "../components/FocusableButton";
import { api } from "../lib/api";
import { useRunningSessions } from "../lib/events";
import { friendlyInputError } from "../lib/inputErrors";
import { useUiStore } from "../store/uiStore";

type SortKey = "recent" | "az" | "played" | "added";

const sorts: Array<{ key: SortKey; label: string }> = [
  { key: "recent", label: "Recently played" },
  { key: "az", label: "A to Z" },
  { key: "played", label: "Most played" },
  { key: "added", label: "Recently added" },
];

export function LibraryPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const search = useUiStore((state) => state.search);
  const [sort, setSort] = useState<SortKey>("recent");
  const running = useRunningSessions();
  const setPageActions = useUiStore((state) => state.setPageActions);
  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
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

  const { data: games, isPending, isError, error } = useQuery({
    queryKey: ["games"],
    queryFn: api.listGames,
  });
  const { data: keyStatus } = useQuery({
    queryKey: ["sgdbKeyStatus"],
    queryFn: api.sgdbKeyStatus,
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
    // Grid launches have no preflight dialog: the backend warns in the log
    // when a physical pad is connected and launches anyway (like the tray).
    mutationFn: (id: string) => api.launchGame(id, undefined, true),
    onError: (cause) => console.error(cause),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["games"] }),
  });

  const visible = useMemo(() => {
    let list = (games ?? []).filter(
      (game) => showHidden || !game.hidden,
    );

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
  }, [games, search, sort, showHidden]);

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
    <div className="flex h-full flex-col">
      {keyStatus && !keyStatus.hasKey && (
        <div className="mb-[var(--sp-5)] flex shrink-0 items-center justify-between gap-[var(--sp-4)] rounded-[var(--radius-card)] border border-[var(--warning)]/40 bg-[var(--surface-1)] px-[var(--sp-4)] py-[var(--sp-3)]">
          <span className="text-[length:var(--text-sm)]">
            Add a free SteamGridDB key to fetch covers, banners and logos automatically.
          </span>
          <FocusableButton
            id="library-open-settings"
            group="page"
            onSelect={() => navigate("/settings")}
            className="shrink-0 rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)]"
          >
            Open Settings
          </FocusableButton>
        </div>
      )}

      <BigArtHome
        games={visible}
        running={running}
        onPlay={(game) => launch.mutate(game.id)}
      />

      {launch.isError &&
        (() => {
          const message =
            launch.error instanceof Error ? launch.error.message : String(launch.error);
          const friendly = friendlyInputError(message);
          return friendly ? (
            <div
              role="alert"
              className="mt-[var(--sp-4)] rounded-[var(--radius-sm)] border border-[var(--warning)]/50 bg-[var(--surface-2)] p-[var(--sp-3)]"
            >
              <p className="text-[length:var(--text-sm)] font-semibold text-[var(--warning)]">
                Stash Input couldn't start — {friendly.title}
              </p>
              <p className="mt-[var(--sp-1)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
                {friendly.detail} The full setup status is on the Controllers page.
              </p>
            </div>
          ) : (
            <p className="mt-[var(--sp-4)] text-[length:var(--text-sm)] text-[var(--danger)]">
              {message}
            </p>
          );
        })()}
    </div>
  );
}
