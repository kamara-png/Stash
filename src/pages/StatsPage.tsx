import { useQueries, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { FocusableButton } from "../components/FocusableButton";
import { api } from "../lib/api";
import { formatPlaytime } from "../lib/format";
import { useUiStore } from "../store/uiStore";

const STATUS_LABELS: Record<string, string> = {
  owned: "Owned",
  backlog: "Backlog",
  playing: "Playing",
  completed: "Completed",
  abandoned: "Abandoned",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-1)] p-[var(--sp-5)]">
      <h2 className="mb-[var(--sp-3)] text-[length:var(--text-lg)] font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function StatsPage() {
  const navigate = useNavigate();
  const pushToast = useUiStore((state) => state.pushToast);
  const setPageActions = useUiStore((state) => state.setPageActions);
  const [randomId, setRandomId] = useState<string | null>(null);

  useEffect(() => {
    setPageActions({
      hints: [
        { button: "select", label: "Open" },
        { button: "back", label: "Back" },
      ],
    });
    return () => setPageActions({});
  }, [setPageActions]);

  const { data: games, isPending } = useQuery({ queryKey: ["games"], queryFn: api.listGames });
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

  const { weekSecs, days, sessionCount } = useMemo(() => {
    const byDate = new Map<string, number>();
    let week = 0;
    let sessions = 0;
    for (const query of statsQueries) {
      if (!query.data) continue;
      week += query.data.weekSecs;
      sessions += query.data.sessionCount;
      for (const day of query.data.last14Days) {
        byDate.set(day.date, (byDate.get(day.date) ?? 0) + day.secs);
      }
    }
    const dates = [...byDate.keys()].sort().slice(-14);
    return { weekSecs: week, days: dates.map((date) => ({ date, secs: byDate.get(date) ?? 0 })), sessionCount: sessions };
  }, [statsQueries]);

  const list = games ?? [];
  const totalSecs = list.reduce((sum, g) => sum + g.totalPlaytimeSecs, 0);
  const topPlayed = [...list].sort((a, b) => b.totalPlaytimeSecs - a.totalPlaytimeSecs).slice(0, 5);
  const unplayed = list.filter((g) => g.totalPlaytimeSecs === 0);
  const backlog = list.filter((g) => g.status === "backlog" || g.totalPlaytimeSecs === 0);
  const randomGame = randomId ? list.find((g) => g.id === randomId) : undefined;
  const maxDay = Math.max(1, ...days.map((d) => d.secs));
  const weekday = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return ["S", "M", "T", "W", "T", "F", "S"][new Date(y, (m ?? 1) - 1, d ?? 1).getDay()];
  };

  const pickRandom = () => {
    const pool = backlog.length > 0 ? backlog : list;
    if (pool.length === 0) return;
    setRandomId(pool[Math.floor(Math.random() * pool.length)].id);
  };

  const playRandom = async () => {
    if (!randomGame) return;
    try {
      await api.launchGame(randomGame.id, undefined, true);
    } catch (cause) {
      pushToast("error", cause instanceof Error ? cause.message : String(cause));
    }
  };

  if (isPending) return <p className="text-[var(--text-muted)]">Loading your stats…</p>;

  return (
    <div className="flex flex-col gap-[var(--sp-5)]">
      <h1 className="text-[length:var(--text-2xl)] font-semibold">Your playtime</h1>

      <div className="grid grid-cols-2 gap-[var(--sp-4)] lg:grid-cols-4">
        {[
          { label: "Total played", value: formatPlaytime(totalSecs) },
          { label: "This week", value: formatPlaytime(weekSecs) },
          { label: "Sessions", value: String(sessionCount) },
          { label: "Games", value: `${list.length} (${unplayed.length} unplayed)` },
        ].map((stat) => (
          <Section key={stat.label} title={stat.label}>
            <p className="text-[length:var(--text-xl)] font-semibold tabular-nums">{stat.value}</p>
          </Section>
        ))}
      </div>

      <Section title="Last 14 days">
        {days.length === 0 ? (
          <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">No play sessions yet.</p>
        ) : (
          <div className="flex h-32 items-end gap-[var(--sp-2)]" aria-hidden="true">
            {days.map((day, index) => (
              <div key={day.date} className="flex min-w-0 flex-1 flex-col items-center gap-[var(--sp-1)]">
                <div
                  className="w-full rounded-[4px] bg-[var(--accent)]"
                  style={{ height: `${Math.max(4, (day.secs / maxDay) * 96)}px`, opacity: index === days.length - 1 ? 1 : 0.45 + (index / Math.max(1, days.length)) * 0.4 }}
                />
                <span className="font-[var(--font-label)] text-[length:var(--text-xs)] text-[var(--text-faint)]">{weekday(day.date)}</span>
              </div>
            ))}
          </div>
        )}
      </Section>

      <div className="grid gap-[var(--sp-5)] lg:grid-cols-2">
        <Section title="Most played">
          {topPlayed.length === 0 ? (
            <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">Nothing played yet.</p>
          ) : (
            <div className="flex flex-col">
              {topPlayed.map((game) => (
                <FocusableButton
                  key={game.id}
                  id={`stats-top-${game.id}`}
                  group="page"
                  onSelect={() => navigate(`/game/${game.id}`)}
                  className="flex items-center justify-between gap-[var(--sp-3)] rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-left hover:bg-[var(--surface-hover)]"
                >
                  <span className="truncate font-medium">{game.title}</span>
                  <span className="shrink-0 tabular-nums text-[var(--text-muted)]">{formatPlaytime(game.totalPlaytimeSecs)}</span>
                </FocusableButton>
              ))}
            </div>
          )}
        </Section>

        <Section title="Library by status">
          <div className="flex flex-col gap-[var(--sp-2)]">
            {Object.entries(STATUS_LABELS).map(([key, label]) => {
              const count = list.filter((g) => g.status === key).length;
              return (
                <div key={key} className="flex items-center justify-between text-[length:var(--text-sm)]">
                  <span className="text-[var(--text-muted)]">{label}</span>
                  <span className="font-medium tabular-nums">{count}</span>
                </div>
              );
            })}
            <p className="mt-[var(--sp-2)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
              {backlog.length} in your backlog, games never played or marked backlog.
            </p>
          </div>
        </Section>
      </div>

      <Section title="Can't decide?">
        <div className="flex flex-wrap items-center gap-[var(--sp-3)]">
          <FocusableButton
            id="stats-random"
            group="page"
            onSelect={pickRandom}
            className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)]"
          >
            Pick from my backlog
          </FocusableButton>
          {randomGame && (
            <>
              <span className="font-medium">{randomGame.title}</span>
              <FocusableButton id="stats-random-open" group="page" onSelect={() => navigate(`/game/${randomGame.id}`)} className="text-[length:var(--text-sm)] text-[var(--accent)] underline underline-offset-2">
                Open
              </FocusableButton>
              <FocusableButton id="stats-random-play" group="page" onSelect={() => void playRandom()} className="text-[length:var(--text-sm)] text-[var(--accent)] underline underline-offset-2">
                Play
              </FocusableButton>
            </>
          )}
        </div>
      </Section>
    </div>
  );
}
