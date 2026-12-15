import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { FocusableButton } from "../components/FocusableButton";
import { Modal } from "../components/Modal";
import { NewsCard } from "../components/NewsCard";
import {
  ControllerIcon,
  PlayTriangleIcon,
  StarIcon,
} from "../components/icons";
import { useRumble } from "../controller/ControllerNav";
import { api } from "../lib/api";
import { artworkOf, artworkSrc, localFileSrc } from "../lib/artwork";
import { useElapsed, useRunningSessions } from "../lib/events";
import { formatClock, relativeTime } from "../lib/format";
import { useNewsActions } from "../lib/useNewsActions";
import { useUiStore } from "../store/uiStore";
import type { NewsResponse, PlaytimeStats } from "../types";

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
  const [tab, setTab] = useState<"news" | "media">("news");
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

  // Record screenshots taken in-game (Steam overlay / Game Bar captures are
  // copied into Stash) and keep the Media tab fresh while this page is open.
  const { data: screenshots } = useQuery({
    queryKey: ["screenshots", id],
    queryFn: () => api.listGameScreenshots(id),
  });
  const syncInFlight = useRef(false);
  useEffect(() => {
    let cancelled = false;
    const sync = async () => {
      // A sync can outlive the 5s tick (slow disk / many captures); without
      // this guard the interval stacks concurrent backend syncs.
      if (syncInFlight.current) return;
      syncInFlight.current = true;
      try {
        const copied = await api.syncGameScreenshots(id);
        if (copied > 0 && !cancelled) {
          void queryClient.invalidateQueries({ queryKey: ["screenshots", id] });
        }
      } catch {
        // Screenshot folders are optional; never break the page over them.
      } finally {
        syncInFlight.current = false;
      }
    };
    void sync();
    const timer = window.setInterval(() => void sync(), 5_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [id, queryClient]);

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
  const gameIconSrc = artworkSrc(artworkOf(game, "icon") ?? artworkOf(game, "grid"), true);
  // Media tab: the game's cached artwork images (hero banner, cover, icon).
  const mediaItems = game.artwork
    .filter((item) => item.kind !== "logo")
    .map((item) => ({ kind: item.kind, src: artworkSrc(item) }))
    .filter((item) => item.src !== null);
  const totalSecs = stats?.totalSecs ?? game.totalPlaytimeSecs;
  const year = game.addedAt ? new Date(game.addedAt * 1000).getFullYear() : "";
  const playedHours = Math.floor(totalSecs / 3600);
  const menuItem =
    "w-full rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-left text-[length:var(--text-base)] hover:bg-[var(--surface-hover)]";

  return (
    <div className="flex flex-col gap-[var(--sp-6)]">
      {/* Full-bleed banner: dark scrim from the bottom and the left. */}
      <section
        className="relative -mx-[var(--sp-6)] -mt-[var(--sp-6)] flex min-h-[var(--banner-h)] items-end overflow-hidden px-[var(--sp-6)] pb-[var(--sp-6)]"
        style={{
          background: heroSrc
            ? `linear-gradient(0deg, var(--bg) 2%, rgba(0,0,0,0.45) 55%, rgba(0,0,0,0.1)), linear-gradient(90deg, rgba(0,0,0,0.92), transparent 60%), url("${heroSrc}") center / cover no-repeat`
            : "linear-gradient(0deg, var(--bg) 2%, rgba(0,0,0,0.4) 60%), linear-gradient(120deg, var(--surface-2), var(--bg))",
        }}
      >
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

      <div>
        {/* Play panel: green PLAY is the only action; the disc is the game icon. */}
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--panel)] p-[var(--sp-5)] backdrop-blur-sm">
          <div className="flex items-center gap-[var(--sp-5)]">
            <span
              aria-hidden="true"
              className="grid h-[clamp(72px,9vmin,104px)] w-[clamp(72px,9vmin,104px)] shrink-0 place-items-center overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-2)]"
            >
              {gameIconSrc ? (
                <img src={gameIconSrc} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="text-display text-[length:var(--text-2xl)] text-[var(--text-muted)]">
                  {game.title.charAt(0)}
                </span>
              )}
            </span>

            <div className="min-w-0 flex-1">
              <span className="font-[var(--font-label)] text-[0.75rem] tracking-[0.14em] text-[var(--text-muted)]">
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
                  className="mt-[var(--sp-2)] inline-flex items-center gap-[var(--sp-2)] rounded-[var(--radius-sm)] bg-[var(--green)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-bold text-[#08130a] hover:brightness-110"
                >
                  <PlayTriangleIcon size={20} />
                  PLAY
                </FocusableButton>
              )}
            </div>
          </div>

          <div className="mt-[var(--sp-5)] flex flex-wrap gap-x-[var(--sp-8)] gap-y-[var(--sp-3)] border-t border-[var(--border)] pt-[var(--sp-4)]">
            <Stat label="YOU'VE PLAYED" value={`${playedHours} Hours`} />
            <Stat label="LAST PLAYED" value={relativeTime(game.lastPlayedAt)} />
          </div>

          <div className="mt-[var(--sp-4)] flex flex-wrap items-center gap-[var(--sp-2)]">
            <div className="mr-auto" />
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
          </div>
        </section>

      </div>

      {(launch.isError || forceQuit.isError) && (
        <p className="text-[length:var(--text-sm)] text-[var(--danger)]">
          {(() => {
            const cause = launch.error ?? forceQuit.error;
            return cause instanceof Error ? cause.message : String(cause);
          })()}
        </p>
      )}

      {/* News / Media tabs: the only tabs on the game page. */}
      <div className="flex flex-wrap gap-[var(--sp-8)] border-b border-[var(--border)] pb-[var(--sp-2)]" role="tablist" aria-label="Game">
        {([
          { key: "news", label: "NEWS" },
          { key: "media", label: "MEDIA" },
        ] as const).map((entry) => (
          <FocusableButton
            key={entry.key}
            id={`game-tab-${entry.key}`}
            group="game-tabs"
            role="tab"
            aria-selected={tab === entry.key}
            onSelect={() => setTab(entry.key)}
            className={`py-[var(--sp-1)] font-[var(--font-label)] text-[length:var(--text-sm)] font-semibold tracking-[0.12em] ${
              tab === entry.key
                ? "text-[var(--text)] underline decoration-[var(--accent)] decoration-2 underline-offset-[8px]"
                : "text-[var(--text-muted)]"
            }`}
          >
            {entry.label}
          </FocusableButton>
        ))}
      </div>

      {tab === "news" ? (
        <section className="rounded-[var(--radius-card)] bg-[var(--surface-1)] p-[var(--sp-5)]">
          <div className="mb-[var(--sp-3)] flex items-center justify-between">
            <h2 className="text-[length:var(--text-lg)] font-semibold">News</h2>
            {(news?.items.length ?? 0) > 0 && (
              <FocusableButton
                id="game-news-all"
                group="game-content"
                onSelect={() => navigate(`/news?game=${id}`)}
                className="text-[length:var(--text-sm)] text-[var(--accent)] underline underline-offset-2"
              >
                See all
              </FocusableButton>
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
      ) : (
        <section aria-label={`${game.title} media`} className="flex flex-col gap-[var(--sp-5)]">
          <div>
            <h3 className="mb-[var(--sp-2)] text-[length:var(--text-base)] font-semibold">
              Screenshots{(screenshots?.length ?? 0) > 0 ? ` (${screenshots!.length})` : ""}
            </h3>
            {(screenshots?.length ?? 0) > 0 ? (
              <div className="grid grid-cols-3 gap-[var(--sp-2)] md:grid-cols-4 lg:grid-cols-6">
                {screenshots!.map((path) => {
                  const src = localFileSrc(path);
                  return src ? (
                    <figure key={path} className="aspect-video overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-1)]">
                      <img src={src} alt={`${game.title} screenshot`} className="h-full w-full object-cover" loading="lazy" decoding="async" />
                    </figure>
                  ) : null;
                })}
              </div>
            ) : (
              <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
                No screenshots recorded yet. Take one in-game with the Steam
                overlay or Xbox Game Bar and it will appear here.
              </p>
            )}
          </div>

          <div>
            <h3 className="mb-[var(--sp-2)] text-[length:var(--text-base)] font-semibold">Artwork</h3>
            {mediaItems.length > 0 ? (
              <div className="grid grid-cols-3 gap-[var(--sp-2)] md:grid-cols-4 lg:grid-cols-6">
                {mediaItems.map((item) => (
                  <figure
                    key={`${item.kind}-${item.src}`}
                    className="aspect-video overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-1)]"
                  >
                    <img src={item.src as string} alt={`${game.title} ${item.kind} artwork`} className="h-full w-full object-cover" loading="lazy" decoding="async" />
                  </figure>
                ))}
              </div>
            ) : (
              <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
                No artwork downloaded yet. Refresh metadata to fetch this game&apos;s banners and covers.
              </p>
            )}
          </div>
        </section>
      )}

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
                  <FocusableButton
                    id="game-remove-cancel"
                    group="modal"
                    onSelect={() => setConfirmRemove(false)}
                    className="text-[length:var(--text-sm)] text-[var(--text-muted)]"
                  >
                    Cancel
                  </FocusableButton>
                  <FocusableButton
                    id="game-remove-confirm"
                    group="modal"
                    onSelect={remove}
                    className="rounded-[var(--radius-sm)] bg-[var(--danger)] px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] font-semibold text-white"
                  >
                    Remove
                  </FocusableButton>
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
