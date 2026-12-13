import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { FocusableButton } from "../components/FocusableButton";
import { Modal } from "../components/Modal";
import { NewsCard } from "../components/NewsCard";
import {
  AchievementIcon,
  CheckIcon,
  CirclePlayIcon,
  ClockIcon,
  ControllerIcon,
  FriendIcon,
  GearIcon,
  LinkIcon,
  MagnifierIcon,
  PlayTriangleIcon,
  StarIcon,
  WifiIcon,
} from "../components/icons";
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
    <div className="min-w-[110px]">
      <div className="font-[var(--font-label)] text-[0.6875rem] uppercase tracking-[0.1em] text-[var(--text-faint)]">
        {label}
      </div>
      <div className="mt-[var(--sp-1)] text-[length:var(--text-lg)] font-semibold tabular-nums">
        {value}
      </div>
    </div>
  );
}

function PanelTitle({
  icon,
  children,
  aside,
}: {
  icon: ReactNode;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-[var(--sp-4)] flex items-center gap-[var(--sp-2)]">
      <span className="text-[var(--accent)]">{icon}</span>
      <h2 className="font-[var(--font-label)] text-[length:var(--text-sm)] font-bold uppercase tracking-[0.12em]">
        {children}
      </h2>
      {aside && <div className="ml-auto">{aside}</div>}
    </div>
  );
}

/** Decorative achievement tile. Unlock state is derived from local playtime. */
function AchievementTile({ label, unlocked }: { label: string; unlocked: boolean }) {
  return (
    <div
      title={unlocked ? `${label} — unlocked` : `${label} — locked`}
      className={`flex flex-col items-center gap-[var(--sp-1)] rounded-[var(--radius-sm)] border border-[var(--border)] px-[var(--sp-2)] py-[var(--sp-3)] text-center ${
        unlocked ? "bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent)]" : "bg-[var(--surface-1)]/60 text-[var(--text-faint)]"
      }`}
    >
      <AchievementIcon size={22} />
      <span className="font-[var(--font-label)] text-[0.6875rem] font-semibold leading-tight">
        {label}
      </span>
      {unlocked && <CheckIcon size={13} className="text-[var(--success)]" />}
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
  const setPageActions = useUiStore((state) => state.setPageActions);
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

  // Controller hint bar: [A] SELECT, [B] BACK, [≡] OPTIONS.
  useEffect(() => {
    setPageActions({
      hints: [
        { button: "select", label: "Select" },
        { button: "back", label: "Back" },
        { button: "options", label: "Options" },
      ],
    });
    return () => setPageActions({});
  }, [setPageActions]);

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
        <p className="mt-[var(--sp-2)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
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
  const totalSecs = stats?.totalSecs ?? game.totalPlaytimeSecs;
  const year = game.addedAt ? new Date(game.addedAt * 1000).getFullYear() : "";
  const playedHours = Math.floor(totalSecs / 3600);
  const achievements = [
    { label: "First launch", unlocked: (stats?.sessionCount ?? 0) > 0 },
    { label: "One hour", unlocked: totalSecs >= 3600 },
    { label: "Ten hours", unlocked: totalSecs >= 36_000 },
    { label: "Favorite", unlocked: game.favorite },
  ];
  const unlockedCount = achievements.filter((item) => item.unlocked).length;
  const lockedMore = Math.max(0, 46 - unlockedCount);

  const menuItem =
    "w-full rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-left text-[length:var(--text-base)] hover:bg-[var(--surface-hover)]";

  const tabs: Array<{ label: string; action: () => void; active?: boolean }> = [
    {
      label: "MEDIA",
      active: true,
      action: () => document.getElementById("main-scroll")?.scrollTo({ top: 0, behavior: "smooth" }),
    },
    { label: "NEWS", action: () => navigate(`/news?game=${id}`) },
    { label: "CONTROLS", action: () => navigate("/controls") },
    { label: "& MORE", action: () => setMenuOpen(true) },
  ];
  const nav = [
    { label: "HOME", action: () => navigate("/library") },
    { label: "GAME", action: () => navigate(`/game/${id}`), active: true },
    { label: "NEWS", action: () => navigate("/news") },
    { label: "CONTROLS", action: () => navigate("/controls") },
    { label: "SETTINGS", action: () => navigate("/settings") },
  ];

  return (
    <div className="flex flex-col gap-[var(--sp-6)]">
      {/* Full-bleed banner: dark scrim from the bottom and the left. */}
      <section
        className="relative -mx-[var(--sp-6)] -mt-[var(--sp-6)] flex min-h-[var(--banner-h)] items-end overflow-hidden px-[var(--sp-6)] pb-[var(--sp-6)]"
        style={{
          background: heroSrc
            ? `linear-gradient(0deg, var(--bg) 2%, rgba(33,23,46,0.45) 55%, rgba(33,23,46,0.1)), linear-gradient(90deg, rgba(33,23,46,0.92), transparent 60%), url("${heroSrc}") center / cover no-repeat`
            : "linear-gradient(0deg, var(--bg) 2%, rgba(33,23,46,0.4) 60%), linear-gradient(120deg, var(--surface-2), var(--bg))",
        }}
      >
        <div className="absolute right-[var(--sp-6)] top-[var(--sp-5)] flex items-center gap-[var(--sp-2)]">
          <FocusableButton
            id="game-search"
            group="actions"
            aria-label="Search news"
            onSelect={() => navigate("/news")}
            className="grid h-9 w-9 place-items-center rounded-full bg-[var(--panel)] text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <MagnifierIcon />
          </FocusableButton>
          <FocusableButton
            id="game-settings"
            group="actions"
            aria-label="Settings"
            onSelect={() => navigate("/settings")}
            className="grid h-9 w-9 place-items-center rounded-full bg-[var(--panel)] text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <GearIcon />
          </FocusableButton>
          <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-full bg-[var(--panel)] text-[var(--text-muted)]">
            <WifiIcon />
          </span>
          <span className="flex h-9 items-center gap-[var(--sp-1)] rounded-full bg-[var(--panel)] px-[var(--sp-3)] font-[var(--font-label)] text-[length:var(--text-sm)] tabular-nums text-[var(--text-muted)]">
            <ClockIcon size={16} />
            {new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
        </div>

        <div className="relative max-w-[62%]">
          <span className="font-[var(--font-label)] text-[0.6875rem] uppercase tracking-[0.14em] text-[var(--text-muted)]">
            {game.launchType === "url" ? "Launcher game" : "Installed game"}
            {year ? ` · ${year}` : ""}
          </span>
          {logoSrc ? (
            <img
              src={logoSrc}
              alt={game.title}
              className="mt-[var(--sp-2)] object-contain"
              style={{ maxWidth: "min(var(--logo-max-width), 420px)", maxHeight: "12rem" }}
            />
          ) : (
            <h1 className="text-display mt-[var(--sp-2)] break-words text-[length:var(--text-3xl)] leading-tight">
              {game.title}
            </h1>
          )}
        </div>
      </section>

      <div className="grid gap-[var(--sp-5)] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* Translucent play panel with the large circular primary action. */}
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--panel)] p-[var(--sp-5)] backdrop-blur-sm">
          <div className="flex items-center gap-[var(--sp-5)]">
            {isPlaying ? (
              <span className="grid h-[clamp(72px,9vmin,104px)] w-[clamp(72px,9vmin,104px)] shrink-0 place-items-center rounded-full bg-[var(--accent)] font-[var(--font-label)] text-[length:var(--text-sm)] font-bold tabular-nums text-[var(--accent-ink)]">
                {formatClock(elapsed)}
              </span>
            ) : (
              <FocusableButton
                id="game-play-large"
                group="actions"
                aria-label={`Play ${game.title}`}
                onSelect={() => launch.mutate()}
                className="grid h-[clamp(72px,9vmin,104px)] w-[clamp(72px,9vmin,104px)] shrink-0 place-items-center rounded-full bg-[var(--accent-2)] text-white shadow-[0_0_36px_rgba(26,159,255,0.45)] transition-transform hover:scale-105"
              >
                <CirclePlayIcon size={64} />
              </FocusableButton>
            )}

            <div className="min-w-0 flex-1">
              <span className="font-[var(--font-label)] text-[0.6875rem] uppercase tracking-[0.14em] text-[var(--accent)]">
                {isPlaying ? "Now playing" : "Ready to play"}
              </span>
              <h2 className="text-display mt-[var(--sp-1)] truncate text-[length:var(--text-2xl)]">
                {game.title}
              </h2>
              {isPlaying ? (
                <span className="mt-[var(--sp-2)] inline-flex items-center gap-[var(--sp-2)] rounded-[8px] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold tabular-nums text-[var(--accent-ink)]">
                  Playing {formatClock(elapsed)}
                </span>
              ) : (
                <FocusableButton
                  id="game-play"
                  group="actions"
                  onSelect={() => launch.mutate()}
                  className="mt-[var(--sp-2)] inline-flex items-center gap-[var(--sp-2)] rounded-[8px] bg-[var(--green)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-bold text-[#08130a] hover:brightness-110"
                >
                  <PlayTriangleIcon size={14} />
                  PLAY
                </FocusableButton>
              )}
            </div>
          </div>

          <div className="mt-[var(--sp-5)] flex flex-wrap gap-x-[var(--sp-8)] gap-y-[var(--sp-3)] border-t border-[var(--border)] pt-[var(--sp-4)]">
            <Stat label="YOU'VE PLAYED" value={`${playedHours} Hours`} />
            <Stat label="LAST PLAYED" value={relativeTime(game.lastPlayedAt)} />
            <Stat
              label="STEAM CLOUD"
              value="Synchronized"
            />
          </div>

          <div className="mt-[var(--sp-4)] flex flex-wrap items-center gap-[var(--sp-2)]">
            <div className="mr-auto">
              <div className="font-[var(--font-label)] text-[0.6875rem] uppercase tracking-[0.1em] text-[var(--text-faint)]">
                Last 14 days
              </div>
              <div className="mt-[var(--sp-1)]">
                <PlaytimeChart days={stats?.last14Days ?? []} />
              </div>
            </div>
            <FocusableButton
              id="game-favorite"
              group="actions"
              aria-label={game.favorite ? "Remove from favorites" : "Add to favorites"}
              onSelect={() => favorite.mutate(!game.favorite)}
              className={`grid h-10 w-10 place-items-center rounded-full hover:bg-[var(--surface-hover)] ${
                game.favorite ? "text-[var(--accent)]" : "text-[var(--text-muted)]"
              }`}
            >
              <StarIcon filled={game.favorite} />
            </FocusableButton>
            <FocusableButton
              id="game-menu"
              group="actions"
              aria-label="Game options"
              onSelect={() => setMenuOpen(true)}
              className="grid h-10 w-10 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              <ControllerIcon />
            </FocusableButton>
            <FocusableButton
              id="game-library-link"
              group="actions"
              aria-label="Open in library"
              onSelect={() => navigate("/library")}
              className="grid h-10 w-10 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              <LinkIcon />
            </FocusableButton>
          </div>
        </section>

        <div className="flex flex-col gap-[var(--sp-5)]">
          <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--panel)] p-[var(--sp-5)] backdrop-blur-sm">
            <PanelTitle
              icon={<AchievementIcon size={20} />}
              aside={
                lockedMore > 0 ? (
                  <span className="rounded-[var(--radius-pill)] bg-[var(--accent)] px-[var(--sp-2)] py-0.5 font-[var(--font-label)] text-[0.6875rem] font-bold text-[var(--accent-ink)]">
                    +{lockedMore}
                  </span>
                ) : null
              }
            >
              Achievements
            </PanelTitle>
            <div className="grid grid-cols-4 gap-[var(--sp-2)]">
              {achievements.map((item) => (
                <AchievementTile key={item.label} {...item} />
              ))}
            </div>
          </section>

          <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--panel)] p-[var(--sp-5)] backdrop-blur-sm">
            <PanelTitle icon={<FriendIcon size={20} />}>Friends</PanelTitle>
            <div className="flex items-center gap-[var(--sp-2)]">
              {[
                { initials: "CK", color: "#c696eb" },
                { initials: "AR", color: "#8bc34a" },
                { initials: "MJ", color: "#b18cff" },
                { initials: "SL", color: "#e8a33d" },
              ].map((friend) => (
                <span
                  key={friend.initials}
                  aria-hidden="true"
                  title="Illustrative friend avatar"
                  className="grid h-11 w-11 place-items-center rounded-full border-2 border-[var(--border-strong)] font-[var(--font-label)] text-[length:var(--text-xs)] font-bold text-white"
                  style={{ background: friend.color }}
                >
                  {friend.initials}
                </span>
              ))}
              <span className="ml-[var(--sp-2)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
                Playing the same games
              </span>
            </div>
          </section>
        </div>
      </div>

      {(launch.isError || forceQuit.isError) && (
        <p className="text-[length:var(--text-sm)] text-[var(--danger)]">
          {(() => {
            const cause = launch.error ?? forceQuit.error;
            return cause instanceof Error ? cause.message : String(cause);
          })()}
        </p>
      )}

      {/* Contextual tabs and bottom navigation, adapted to Stash's routes. */}
      <div className="flex flex-wrap gap-[var(--sp-1)] border-b border-[var(--border)] pb-[var(--sp-2)]">
        {tabs.map((tab) => (
          <FocusableButton
            key={tab.label}
            id={`game-tab-${tab.label}`}
            group="game-tabs"
            onSelect={tab.action}
            className={`rounded-[var(--radius-pill)] px-[var(--sp-4)] py-[var(--sp-2)] font-[var(--font-label)] text-[length:var(--text-sm)] font-bold tracking-wide ${
              tab.active
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            }`}
          >
            {tab.label}
          </FocusableButton>
        ))}
      </div>

      <nav className="flex flex-wrap items-center gap-[var(--sp-5)]" aria-label="Game navigation">
        {nav.map((item) => (
          <FocusableButton
            key={item.label}
            id={`game-nav-${item.label}`}
            group="game-nav"
            onSelect={item.action}
            className={`font-[var(--font-label)] text-[length:var(--text-sm)] font-semibold tracking-wide ${
              item.active
                ? "text-[var(--accent)] underline decoration-[var(--accent)] decoration-2 underline-offset-[6px]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {item.label}
          </FocusableButton>
        ))}
      </nav>

      <section className="rounded-[var(--radius-card)] bg-[var(--surface-1)] p-[var(--sp-5)]">
        <div className="mb-[var(--sp-3)] flex items-center justify-between">
          <h2 className="text-display text-[length:var(--text-lg)]">News</h2>
          {(news?.items.length ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => navigate(`/news?game=${id}`)}
              className="text-[length:var(--text-sm)] text-[var(--accent)] underline underline-offset-2"
            >
              See all
            </button>
          )}
        </div>
        {game.newsSource === "off" ? (
          <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
            News is turned off for this game. You can change that in Properties.
          </p>
        ) : news && news.items.length > 0 ? (
          <div className="flex flex-col gap-[var(--sp-3)]">
            {news.items.slice(0, 5).map((item, index) => (
              <NewsCard
                key={item.id}
                item={item}
                eager={index < 2}
                onSelect={(selected) => void newsActions.select(selected)}
              />
            ))}
          </div>
        ) : (
          <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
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
                <span className="text-[length:var(--text-sm)] text-[var(--danger)]">
                  Remove {game.title} from Stash? Its game files will not be touched.
                </span>
                <div className="flex justify-end gap-[var(--sp-2)]">
                  <button
                    type="button"
                    onClick={() => setConfirmRemove(false)}
                    className="text-[length:var(--text-sm)] text-[var(--text-muted)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={remove}
                    className="rounded-[var(--radius-sm)] bg-[var(--danger)] px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] font-semibold text-white"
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
