import { useQuery } from "@tanstack/react-query";

import { EmptyState } from "../components/EmptyState";
import { invoke } from "../lib/invoke";
import type { Game } from "../types";

function PlaceholderCard({ game }: { game: Game }) {
  return (
    <div className="flex flex-col gap-[var(--sp-2)]" style={{ width: "var(--card-width)" }}>
      <div
        className="grid aspect-[var(--card-aspect)] place-items-center overflow-hidden rounded-[var(--radius-card)] p-[var(--sp-4)] text-center"
        style={{ background: "linear-gradient(150deg, var(--surface-2), var(--bg))" }}
      >
        <span className="text-display text-[var(--text-lg)] leading-tight line-clamp-3">
          {game.title}
        </span>
      </div>
      <span className="truncate text-[var(--text-sm)] text-[var(--text-muted)]">
        {game.title}
      </span>
    </div>
  );
}

export function LibraryPage() {
  const { data: games, isPending, isError, error } = useQuery({
    queryKey: ["games"],
    queryFn: () => invoke<Game[]>("list_games"),
  });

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
    <div className="grid grid-cols-[repeat(auto-fill,minmax(var(--card-width),1fr))] gap-[var(--sp-5)]">
      {games.map((game) => (
        <PlaceholderCard key={game.id} game={game} />
      ))}
    </div>
  );
}
