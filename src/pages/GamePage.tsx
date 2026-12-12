import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { FocusableButton } from "../components/FocusableButton";
import { NewsCard } from "../components/NewsCard";
import { useRumble } from "../controller/ControllerNav";
import { api } from "../lib/api";
import { artworkOf, artworkSrc } from "../lib/artwork";
import { useElapsed, useRunningSessions } from "../lib/events";
import { formatClock, formatPlaytime, relativeTime } from "../lib/format";
import { useNewsActions } from "../lib/useNewsActions";
import { useUiStore } from "../store/uiStore";
import type { DayPlaytime, NewsResponse, PlaytimeStats } from "../types";

function PlaytimeChart({ days }: { days: DayPlaytime[] }) {
  const max = Math.max(1, ...days.map((day) => day.secs));
  const height = 72;
  const barWidth = 12;
  const gap = 6;

  return (
    <svg
      role="img"
      aria-label="Playtime over the last 14 days"
      width={days.length * (barWidth + gap)}
      height={height}
      className="overflow-visible"
    >
      {days.map((day, index) => {
        const barHeight = day.secs === 0 ? 2 : Math.max(4, (day.secs / max) * height);
        return (
          <rect
            key={day.date}
            x={index * (barWidth + gap)}
            y={height - barHeight}
            width={barWidth}
            height={barHeight}
            rx={3}
            fill={day.secs > 0 ? "var(--accent)" : "var(--surface-hover)"}
          >
            <title>
              {day.date}: {formatPlaytime(day.secs)}
            </title>
          </rect>
        );
      })}
    </svg>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[var(--text-xs)] uppercase tracking-wide text-[var(--text-muted)]">
        {label}
      </div>
      <div className="text-display mt-[var(--sp-1)] text-[var(--text-xl)]">{value}</div>
    </div>
  );
}

export function GamePage() {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const openProperties = useUiStore((state) => state.openProperties);
  const openArtwork = useUiStore((state) => state.openArtwork);
  const pushToast = useUiStore((state) => state.pushToast);
  const running = useRunningSessions();
  const startedAt = running[id] ?? null;
  const elapsed = useElapsed(startedAt);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const { data: game, isPending, isError, error } = useQuery({
    queryKey: ["game", id],
    queryFn: () => api.getGame(id),
  });

  const { data: stats } = useQuery<PlaytimeStats>({
    queryKey: ["playtime", id],
    queryFn: () => api.getPlaytimeStats(id),
  });

  const { data: news } = useQuery<NewsResponse>({
    queryKey: ["news", id, false, false],
    queryFn: () => api.getNews(id, false, false),
  });
  const newsActions = useNewsActions();

  // The backend only refreshes when the cached news is an hour old.
  useEffect(() => {
    void api.refreshNews(id).catch(() => undefined);
  }, [id]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["games"] });
    void queryClient.invalidateQueries({ queryKey: ["game", id] });
    void queryClient.invalidateQueries({ queryKey: ["playtime", id] });
  };

  const rumble = useRumble();
  const launch = useMutation({
    mutationFn: () => api.launchGame(id),
    onSuccess: () => rumble(),
  });
  const forceQuit = useMutation({ mutationFn: () => api.forceQuit(id) });
  const favorite = useMutation({
    mutationFn: (value: boolean) => api.setFavorite(id, value),
    onSuccess: invalidate,
  });

  if (isPending) {
    return <p className="text-[var(--text-muted)]">Loading…</p>;
  }
  if (isError || !game) {
    return (
      <div className="rounded-[var(--radius-card)] bg-[var(--surface-1)] p-[var(--sp-6)]">
        <p className="font-semibold">Couldn&apos;t load this game</p>
        <p className="mt-[var(--sp-2)] text-[var(--text-sm)] text-[var(--text-muted)]">
          {error instanceof Error ? error.message : String(error)}
        </p>
      </div>
    );
  }

  const remove = () => {
    void api.removeGame(id).then(() => {
      invalidate();
      navigate("/library");
    });
  };

  const isPlaying = startedAt !== null;
  const heroSrc = artworkSrc(artworkOf(game, "hero"));
  const logoSrc = artworkSrc(artworkOf(game, "logo"));

  return (
    <div className="flex flex-col gap-[var(--sp-6)]">
      <section
        className="relative flex min-h-[var(--banner-h)] items-end overflow-hidden rounded-[var(--radius-card)] p-[var(--sp-6)]"
        style={{
          background: heroSrc
            ? `linear-gradient(0deg, var(--bg) 2%, rgba(11,11,13,0.45) 55%, rgba(11,11,13,0.1)), linear-gradient(90deg, rgba(11,11,13,0.9), transparent 60%), url("${heroSrc}") center / cover no-repeat`
            : "linear-gradient(0deg, var(--bg) 2%, rgba(11,11,13,0.4) 60%), linear-gradient(120deg, var(--accent), var(--surface-2))",
        }}
      >
        <div className="max-w-[60%]">
          <span className="text-[var(--text-xs)] uppercase tracking-widest text-[var(--text-muted)]">
            {game.launchType === "url" ? "Launcher game" : "Installed game"}
          </span>
          {logoSrc ? (
            <img
              src={logoSrc}
              alt={game.title}
              className="mt-[var(--sp-2)] object-contain drop-shadow-lg"
              style={{ maxWidth: "min(var(--logo-max-width), 420px)", maxHeight: "12rem" }}
            />
          ) : (
            <h1 className="text-display mt-[var(--sp-2)] break-words text-[var(--text-3xl)] leading-tight">
              {game.title}
            </h1>
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-[var(--sp-3)]">
        {isPlaying ? (
          <>
            <button
              type="button"
              disabled
              className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-6)] py-[var(--sp-3)] text-[var(--text-base)] font-bold tabular-nums text-[var(--accent-ink)]"
            >
              Playing {formatClock(elapsed)}
            </button>
            <FocusableButton
              id="game-force-quit"
              group="actions"
              onSelect={() => forceQuit.mutate()}
              className="rounded-[var(--radius-sm)] border border-[var(--danger)] px-[var(--sp-4)] py-[var(--sp-3)] text-[var(--text-sm)] text-[var(--danger)]"
            >
              Force quit
            </FocusableButton>
          </>
        ) : (
          <FocusableButton
            id="game-play"
            group="actions"
            onSelect={() => launch.mutate()}
            className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-6)] py-[var(--sp-3)] text-[var(--text-base)] font-bold text-[var(--accent-ink)]"
          >
            Play
          </FocusableButton>
        )}
        <FocusableButton
          id="game-favorite"
          group="actions"
          onSelect={() => favorite.mutate(!game.favorite)}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-3)] text-[var(--text-sm)] hover:bg-[var(--surface-hover)]"
        >
          {game.favorite ? "★ Favorite" : "☆ Favorite"}
        </FocusableButton>
        <FocusableButton
          id="game-artwork"
          group="actions"
          onSelect={() => openArtwork(id)}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-3)] text-[var(--text-sm)] hover:bg-[var(--surface-hover)]"
        >
          Change artwork
        </FocusableButton>
        <FocusableButton
          id="game-refresh"
          group="actions"
          onSelect={() => {
            void api
              .refreshMetadata(id)
              .then(() => pushToast("info", "Fetching artwork and metadata…"))
              .catch((cause: unknown) =>
                pushToast("error", cause instanceof Error ? cause.message : String(cause)),
              );
          }}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-3)] text-[var(--text-sm)] hover:bg-[var(--surface-hover)]"
        >
          Refresh metadata
        </FocusableButton>
        <FocusableButton
          id="game-properties"
          group="actions"
          onSelect={() => openProperties(id)}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-3)] text-[var(--text-sm)] hover:bg-[var(--surface-hover)]"
        >
          Properties
        </FocusableButton>
        {game.exePath && (
          <FocusableButton
            id="game-folder"
            group="actions"
            onSelect={() => void api.openInstallFolder(id).catch(console.error)}
            className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-3)] text-[var(--text-sm)] hover:bg-[var(--surface-hover)]"
          >
            Open install folder
          </FocusableButton>
        )}
      </div>

      {(launch.isError || forceQuit.isError) && (
        <p className="text-[var(--text-sm)] text-[var(--danger)]">
          {(() => {
            const cause = launch.error ?? forceQuit.error;
            return cause instanceof Error ? cause.message : String(cause);
          })()}
        </p>
      )}

      <section className="grid grid-cols-2 items-center gap-[var(--sp-4)] rounded-[var(--radius-card)] bg-[var(--surface-1)] p-[var(--sp-5)] md:grid-cols-5">
        <Stat label="Total playtime" value={formatPlaytime(stats?.totalSecs ?? game.totalPlaytimeSecs)} />
        <Stat label="Last played" value={relativeTime(game.lastPlayedAt)} />
        <Stat label="Sessions" value={String(stats?.sessionCount ?? 0)} />
        <Stat label="This week" value={formatPlaytime(stats?.weekSecs ?? 0)} />
        <div className="col-span-2 md:col-span-1">
          <div className="text-[var(--text-xs)] uppercase tracking-wide text-[var(--text-muted)]">
            Last 14 days
          </div>
          <div className="mt-[var(--sp-1)]">
            <PlaytimeChart days={stats?.last14Days ?? []} />
          </div>
        </div>
      </section>

      <section className="rounded-[var(--radius-card)] bg-[var(--surface-1)] p-[var(--sp-5)]">
        <div className="mb-[var(--sp-3)] flex items-center justify-between">
          <h2 className="text-display text-[var(--text-lg)]">News</h2>
          {(news?.items.length ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => navigate(`/news?game=${id}`)}
              className="text-[var(--text-sm)] text-[var(--accent)] underline underline-offset-2"
            >
              See all
            </button>
          )}
        </div>
        {game.newsSource === "off" ? (
          <p className="text-[var(--text-sm)] text-[var(--text-muted)]">
            News is turned off for this game. You can change that in Properties.
          </p>
        ) : news && news.items.length > 0 ? (
          <div className="flex flex-col gap-[var(--sp-2)]">
            {news.items.slice(0, 5).map((item) => (
              <NewsCard key={item.id} item={item} onSelect={(selected) => void newsActions.select(selected)} />
            ))}
          </div>
        ) : (
          <p className="text-[var(--text-sm)] text-[var(--text-muted)]">
            No news yet. It will appear here after the next refresh.
          </p>
        )}
      </section>

      {confirmRemove ? (
        <div className="flex items-center gap-[var(--sp-3)] rounded-[var(--radius-card)] border border-[var(--danger)] p-[var(--sp-4)]">
          <span className="text-[var(--text-sm)] text-[var(--danger)]">
            Remove {game.title} from Stash? Its game files will not be touched.
          </span>
          <button type="button" onClick={remove} className="rounded-[var(--radius-sm)] bg-[var(--danger)] px-[var(--sp-3)] py-[var(--sp-2)] text-[var(--text-sm)] font-bold text-white">
            Remove
          </button>
          <button type="button" onClick={() => setConfirmRemove(false)} className="text-[var(--text-sm)] text-[var(--text-muted)]">
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmRemove(true)}
          className="self-start text-[var(--text-sm)] text-[var(--danger)]"
        >
          Remove game
        </button>
      )}
    </div>
  );
}
