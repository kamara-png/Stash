import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { FocusableButton } from "../components/FocusableButton";
import { Modal } from "../components/Modal";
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
      <div className="font-[var(--font-label)] text-[0.6875rem] uppercase tracking-[0.08em] text-[var(--text-faint)]">
        {label}
      </div>
      <div className="mt-[var(--sp-1)] text-[var(--text-lg)] font-semibold">{value}</div>
    </div>
  );
}

function PlayIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.5v13l11-6.5-11-6.5Z" />
    </svg>
  );
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8L12 3.6Z" />
    </svg>
  );
}

function ControllerIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7.2 7h9.6c2.6 0 4.4 2 4.9 4.7l.6 3.6a2.6 2.6 0 0 1-4.6 2.1L16 15H8l-1.7 2.4a2.6 2.6 0 0 1-4.6-2.1l.6-3.6C2.8 9 4.6 7 7.2 7Z" />
      <path d="M8 10v3M6.5 11.5h3" />
      <circle cx="16" cy="11" r="0.6" fill="currentColor" />
      <circle cx="18" cy="13" r="0.6" fill="currentColor" />
    </svg>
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
  const [menuOpen, setMenuOpen] = useState(false);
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

  const menuItem =
    "w-full rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-left text-[var(--text-base)] hover:bg-[var(--surface-hover)]";

  return (
    <div className="flex flex-col gap-[var(--sp-6)]">
      {/* Full-bleed banner: negates the main padding on all three sides. */}
      <section
        className="relative -mx-[var(--sp-6)] -mt-[var(--sp-6)] flex min-h-[var(--banner-h)] items-end overflow-hidden px-[var(--sp-6)] pb-[var(--sp-6)]"
        style={{
          background: heroSrc
            ? `linear-gradient(0deg, var(--bg) 2%, rgba(27,20,36,0.45) 55%, rgba(27,20,36,0.1)), linear-gradient(90deg, rgba(27,20,36,0.9), transparent 60%), url("${heroSrc}") center / cover no-repeat`
            : "linear-gradient(0deg, var(--bg) 2%, rgba(27,20,36,0.4) 60%), linear-gradient(120deg, var(--surface-2), var(--bg))",
        }}
      >
        <div className="max-w-[60%]">
          <span className="font-[var(--font-label)] text-[0.6875rem] uppercase tracking-[0.14em] text-[var(--text-faint)]">
            {game.launchType === "url" ? "Launcher game" : "Installed game"}
          </span>
          {logoSrc ? (
            <img
              src={logoSrc}
              alt={game.title}
              className="mt-[var(--sp-2)] object-contain"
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
          <button
            type="button"
            disabled
            className="rounded-[8px] bg-[var(--accent)] px-[var(--sp-5)] py-[var(--sp-2)] text-[var(--text-sm)] font-semibold tabular-nums text-[var(--accent-ink)]"
          >
            Playing {formatClock(elapsed)}
          </button>
        ) : (
          <FocusableButton
            id="game-play"
            group="actions"
            onSelect={() => launch.mutate()}
            className="inline-flex items-center gap-[var(--sp-2)] rounded-[8px] bg-[var(--accent)] px-[var(--sp-5)] py-[var(--sp-2)] text-[var(--text-sm)] font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-2)]"
          >
            <PlayIcon />
            Play
          </FocusableButton>
        )}

        <div className="ml-auto flex items-center gap-[var(--sp-1)]">
          <FocusableButton
            id="game-favorite"
            group="actions"
            aria-label={game.favorite ? "Remove from favorites" : "Add to favorites"}
            onSelect={() => favorite.mutate(!game.favorite)}
            className={`grid h-10 w-10 place-items-center rounded-full hover:bg-[var(--surface-1)] ${
              game.favorite
                ? "text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            <StarIcon filled={game.favorite} />
          </FocusableButton>
          <FocusableButton
            id="game-menu"
            group="actions"
            aria-label="Game options"
            onSelect={() => setMenuOpen(true)}
            className="grid h-10 w-10 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-1)] hover:text-[var(--text)]"
          >
            <ControllerIcon />
          </FocusableButton>
        </div>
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
          <div className="font-[var(--font-label)] text-[0.6875rem] uppercase tracking-[0.08em] text-[var(--text-faint)]">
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
          <div className="grid gap-[var(--sp-3)] [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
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

      {menuOpen && (
        <Modal title={game.title} onClose={() => setMenuOpen(false)} width="min(420px, 92vw)">
          <div className="flex flex-col gap-1">
            <FocusableButton
              id="opt-artwork"
              group="modal"
              onSelect={() => {
                setMenuOpen(false);
                openArtwork(id);
              }}
              className={menuItem}
            >
              Change artwork
            </FocusableButton>
            <FocusableButton
              id="opt-refresh"
              group="modal"
              onSelect={() => {
                setMenuOpen(false);
                void api
                  .refreshMetadata(id)
                  .then(() => pushToast("info", "Fetching artwork and metadata…"))
                  .catch((cause: unknown) =>
                    pushToast("error", cause instanceof Error ? cause.message : String(cause)),
                  );
              }}
              className={menuItem}
            >
              Refresh metadata
            </FocusableButton>
            <FocusableButton
              id="opt-properties"
              group="modal"
              onSelect={() => {
                setMenuOpen(false);
                openProperties(id);
              }}
              className={menuItem}
            >
              Properties
            </FocusableButton>
            {game.exePath && (
              <FocusableButton
                id="opt-folder"
                group="modal"
                onSelect={() => {
                  setMenuOpen(false);
                  void api.openInstallFolder(id).catch(console.error);
                }}
                className={menuItem}
              >
                Open install folder
              </FocusableButton>
            )}
            {isPlaying && (
              <FocusableButton
                id="opt-force-quit"
                group="modal"
                onSelect={() => {
                  forceQuit.mutate();
                  setMenuOpen(false);
                }}
                className={`${menuItem} text-[var(--danger)]`}
              >
                Force quit
              </FocusableButton>
            )}

            <div className="my-[var(--sp-1)] h-px bg-[var(--border)]" />

            {confirmRemove ? (
              <div className="flex flex-col gap-[var(--sp-2)] rounded-[var(--radius-sm)] border border-[var(--danger)]/40 p-[var(--sp-3)]">
                <span className="text-[var(--text-sm)] text-[var(--danger)]">
                  Remove {game.title} from Stash? Its game files will not be touched.
                </span>
                <div className="flex justify-end gap-[var(--sp-2)]">
                  <button
                    type="button"
                    onClick={() => setConfirmRemove(false)}
                    className="text-[var(--text-sm)] text-[var(--text-muted)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={remove}
                    className="rounded-[var(--radius-sm)] bg-[var(--danger)] px-[var(--sp-3)] py-[var(--sp-1)] text-[var(--text-sm)] font-semibold text-white"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <FocusableButton
                id="opt-remove"
                group="modal"
                onSelect={() => setConfirmRemove(true)}
                className={`${menuItem} text-[var(--danger)]`}
              >
                Remove game
              </FocusableButton>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
