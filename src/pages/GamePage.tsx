import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { FocusableButton } from "../components/FocusableButton";
import { Modal } from "../components/Modal";
import { NewsCard } from "../components/NewsCard";
import {
  CloseIcon,
  ControllerIcon,
  PlayTriangleIcon,
  StarIcon,
} from "../components/icons";
import { useRumble } from "../controller/ControllerNav";
import { api } from "../lib/api";
import { artworkOf, artworkSrc, localFileSrc } from "../lib/artwork";
import { useElapsed, useRunningSessions } from "../lib/events";
import { systemLabel } from "../lib/emulation";
import { formatClock, relativeTime } from "../lib/format";
import { friendlyInputError } from "../lib/inputErrors";
import { parsePresets } from "../lib/presets";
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
  const [inputWarn, setInputWarn] = useState<number[] | null>(null);
  const [pendingArgs, setPendingArgs] = useState<string | undefined>(undefined);
  const [anticheatWarn, setAnticheatWarn] = useState<string | null>(null);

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
  const { data: collectionsList } = useQuery({
    queryKey: ["collections"],
    queryFn: api.listCollections,
  });
  const { data: achievements } = useQuery({
    queryKey: ["achievements", id],
    queryFn: () => api.getGameAchievements(id),
    enabled: Boolean(game?.steamAppId),
    retry: false,
  });
  const [trailerWanted, setTrailerWanted] = useState(false);
  const { data: trailerUrl, isFetching: trailerLoading } = useQuery({
    queryKey: ["trailer", id],
    queryFn: () => api.getGameTrailer(id),
    enabled: trailerWanted && Boolean(game?.steamAppId),
    retry: false,
  });
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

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

  // Stash Input: poll status only when this game has it enabled.
  const { data: inputStatus } = useQuery({
    queryKey: ["input-status"],
    queryFn: api.inputStatus,
    enabled: Boolean(game?.inputEnabled),
    refetchInterval: 2000,
  });

  const launch = useMutation({
    mutationFn: (vars: { args?: string; anyway?: boolean; anticheat?: boolean }) =>
      api.launchGame(id, vars.args, vars.anyway ?? null, vars.anticheat ?? null),
    onSuccess: () => rumble(),
  });
  const launchPreset = useMutation({
    mutationFn: (vars: string | { args: string; anyway?: boolean; anticheat?: boolean }) =>
      typeof vars === "string"
        ? api.launchGame(id, vars)
        : api.launchGame(id, vars.args, vars.anyway ?? null, vars.anticheat ?? null),
    onSuccess: () => rumble(),
  });

  // With Stash Input on, checks before launch, in order:
  // 1. Anti-cheat detected: warn-and-confirm dialog (ban risk). Only a
  //    confirmed launch passes inputAnticheatConfirmed to the backend.
  // 2. Physical pad connected: the game may pick it over the virtual pad.
  //    Recheck re-probes; Launch anyway passes inputLaunchAnyway.
  const requestLaunch = async (args?: string) => {
    if (game?.inputEnabled) {
      try {
        const preflight = await api.inputPreflight(id);
        if (preflight.anticheatDetected) {
          setPendingArgs(args);
          setAnticheatWarn(preflight.anticheatDetail ?? "anti-cheat detected");
          return;
        }
        if (preflight.physicalSlots.length > 0) {
          setPendingArgs(args);
          setInputWarn(preflight.physicalSlots);
          return;
        }
      } catch {
        // Preflight is advisory; the backend repeats the checks.
      }
    }
    if (args !== undefined) launchPreset.mutate(args);
    else launch.mutate({});
  };

  const recheckInputWarning = async () => {
    try {
      const preflight = await api.inputPreflight(id);
      if (preflight.physicalSlots.length === 0) {
        setInputWarn(null);
        if (pendingArgs !== undefined) launchPreset.mutate(pendingArgs);
        else launch.mutate({});
      } else {
        setInputWarn(preflight.physicalSlots);
      }
    } catch {
      setInputWarn(null);
    }
  };
  const forceQuit = useMutation({ mutationFn: () => api.forceQuit(id) });
  const closeGame = useMutation({
    mutationFn: () => api.closeGame(id),
    onSuccess: () => rumble(),
  });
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
  // The primary action is the game's initial landing spot: the first
  // directional press after opening the page lands here, and the next
  // Down/Right goes to the star / game-options icons at the panel's corner
  // (plain spatial search from PLAY would land on the tabs below instead).
  const primaryActionId = isPlaying ? "game-close" : "game-play";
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
  const presets = parsePresets(game.launchPresets);
  const collectionNames = game.collectionIds.flatMap((cid) => {
    const found = (collectionsList ?? []).find((c) => c.id === cid);
    return found ? [found.name] : [];
  });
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
            {game.launchType === "url"
              ? "Launcher game"
              : game.launchType === "rom"
                ? "ROM game"
                : "Installed game"}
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
                <div className="mt-[var(--sp-2)] flex flex-wrap items-center gap-[var(--sp-2)]">
                  <span className="inline-flex items-center gap-[var(--sp-2)] rounded-[8px] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold tabular-nums text-[var(--accent-ink)]">
                    Playing {formatClock(elapsed)}
                  </span>
                  <FocusableButton
                    id="game-close"
                    group="actions"
                    initialFocus
                    overrides={{ down: "game-favorite", right: "game-favorite" }}
                    disabled={closeGame.isPending}
                    onSelect={() => closeGame.mutate()}
                    className="inline-flex items-center gap-[var(--sp-2)] rounded-[var(--radius-sm)] bg-[var(--danger)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-bold text-white hover:brightness-110 disabled:opacity-40"
                  >
                    <CloseIcon size={16} />
                    {closeGame.isPending ? "CLOSING…" : "CLOSE GAME"}
                  </FocusableButton>
                </div>
              ) : (
                <FocusableButton
                  id="game-play"
                  group="actions"
                  initialFocus
                  overrides={{ down: "game-favorite", right: "game-favorite" }}
                  onSelect={() => void requestLaunch()}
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
            <Stat label="STATUS" value={game.status} />
            {game.system && <Stat label="SYSTEM" value={systemLabel(game.system)} />}
            {achievements && (
              <Stat label="ACHIEVEMENTS" value={`${achievements.unlocked}/${achievements.total}`} />
            )}
          </div>

          {(game.developer || game.releaseYear || game.description || game.notes || game.tags.length > 0 || collectionNames.length > 0 || game.userRating > 0) && (
            <div className="mt-[var(--sp-4)] flex flex-col gap-[var(--sp-2)]">
              {(game.developer || game.releaseYear || game.userRating > 0) && (
                <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
                  {[game.developer, game.releaseYear ? String(game.releaseYear) : null, game.userRating > 0 ? `Your rating: ${"★".repeat(game.userRating)}` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
              {game.description && (
                <p className="max-w-3xl text-[length:var(--text-sm)] leading-relaxed text-[var(--text-muted)]">{game.description}</p>
              )}
              {(game.tags.length > 0 || collectionNames.length > 0) && (
                <div className="flex flex-wrap gap-[var(--sp-1)]">
                  {collectionNames.map((name) => (
                    <span key={`c-${name}`} className="rounded-[var(--radius-pill)] bg-[var(--accent)] px-[var(--sp-2)] py-[var(--sp-1)] text-[length:var(--text-xs)] font-semibold text-[var(--accent-ink)]">{name}</span>
                  ))}
                  {game.tags.map((tag) => (
                    <span key={`t-${tag}`} className="rounded-[var(--radius-pill)] bg-[var(--surface-2)] px-[var(--sp-2)] py-[var(--sp-1)] text-[length:var(--text-xs)] text-[var(--text-muted)]">{tag}</span>
                  ))}
                </div>
              )}
              {game.notes && (
                <p className="max-w-3xl text-[length:var(--text-sm)] leading-relaxed">
                  <span className="text-[var(--text-muted)]">Notes: </span>
                  {game.notes}
                </p>
              )}
              {achievements && achievements.recent.length > 0 && (
                <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
                  Recent achievements: {achievements.recent.join(", ")}
                </p>
              )}
            </div>
          )}

          {game.inputEnabled && (
            <p className="mt-[var(--sp-4)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
              Stash Input:{" "}
              {inputStatus?.running && inputStatus.gameId === id
                ? `on (virtual pad in XInput slot ${inputStatus.slot ?? "?"})`
                : "on for next launch"}
              {game.anticheatDetected &&
                ` Warning: anti-cheat detected (${game.anticheatDetail ?? "protected game"}). You will be asked to confirm the ban risk before it starts; detection can miss some anti-cheat, so no detection never proves safety.`}
              {inputStatus?.elevatedWarning &&
                " Warning: this game window is elevated, so captured keys may not reach it. Launch Stash as administrator or close the game elevation."}
              {inputStatus?.padError && ` Pad error: ${inputStatus.padError}`}
            </p>
          )}

          <div className="mt-[var(--sp-4)] flex flex-wrap items-center gap-[var(--sp-2)]">
            <div className="mr-auto" />
            <FocusableButton
              id="game-favorite"
              group="actions"
              overrides={{ right: "game-menu", up: primaryActionId, left: primaryActionId }}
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
              overrides={{ left: "game-favorite", up: "game-favorite" }}
              aria-label="Game options"
              onSelect={() => setMenuOpen(true)}
              className="grid h-10 w-10 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              <ControllerIcon />
            </FocusableButton>
          </div>
        </section>

      </div>

      {(launch.isError || launchPreset.isError || forceQuit.isError || closeGame.isError) &&
        (() => {
          const cause =
            launch.error ?? launchPreset.error ?? forceQuit.error ?? closeGame.error;
          const message = cause instanceof Error ? cause.message : String(cause);
          const friendly = friendlyInputError(message);
          return friendly ? (
            <div
              role="alert"
              className="rounded-[var(--radius-sm)] border border-[var(--warning)]/50 bg-[var(--surface-2)] p-[var(--sp-3)]"
            >
              <p className="text-[length:var(--text-sm)] font-semibold text-[var(--warning)]">
                Stash Input couldn't start — {friendly.title}
              </p>
              <p className="mt-[var(--sp-1)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
                {friendly.detail} The full setup status is on the Controllers page.
              </p>
            </div>
          ) : (
            <p className="text-[length:var(--text-sm)] text-[var(--danger)]">{message}</p>
          );
        })()}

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
          {game.steamAppId && (
            <div>
              <h3 className="mb-[var(--sp-2)] text-[length:var(--text-base)] font-semibold">Trailer</h3>
              {trailerUrl ? (
                <video
                  key={trailerUrl}
                  src={trailerUrl}
                  controls
                  className="aspect-video w-full rounded-[var(--radius-card)] bg-black"
                />
              ) : (
                <FocusableButton
                  id="game-trailer-load"
                  group="game-content"
                  disabled={trailerLoading}
                  onSelect={() => setTrailerWanted(true)}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
                >
                  {trailerLoading ? "Loading trailer…" : trailerWanted ? "No trailer available" : "Load trailer"}
                </FocusableButton>
              )}
            </div>
          )}
          <div>
            <h3 className="mb-[var(--sp-2)] text-[length:var(--text-base)] font-semibold">
              Screenshots{(screenshots?.length ?? 0) > 0 ? ` (${screenshots!.length})` : ""}
            </h3>
            {(screenshots?.length ?? 0) > 0 ? (
              <div className="grid grid-cols-3 gap-[var(--sp-2)] md:grid-cols-4 lg:grid-cols-6">
                {screenshots!.map((path, index) => {
                  const src = localFileSrc(path);
                  return src ? (
                    <FocusableButton
                      key={path}
                      id={`game-shot-${index}`}
                      group="game-content"
                      aria-label={`${game.title} screenshot ${index + 1}. Activate to view large`}
                      onSelect={() => setLightboxIdx(index)}
                      className="block aspect-video w-full overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-1)]"
                    >
                      <img src={src} alt={`${game.title} screenshot`} className="h-full w-full object-cover" loading="lazy" decoding="async" />
                    </FocusableButton>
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
            {(game.exePath || game.romPath) && (
              <FocusableButton
                id="opt-folder"
                group="modal"
                onSelect={() => {
                  setMenuOpen(false);
                  void api.openInstallFolder(id).catch(console.error);
                }}
                className={menuItem}
              >
                {game.launchType === "rom" ? "Open ROM folder" : "Open install folder"}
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

            {presets.map((preset) => (
              <FocusableButton
                key={preset.name}
                id={`opt-preset-${preset.name}`}
                group="modal"
                onSelect={() => {
                  setMenuOpen(false);
                  void requestLaunch(preset.args);
                }}
                className={menuItem}
              >
                Play · {preset.name}
              </FocusableButton>
            ))}
            {game.savePath && (
              <FocusableButton
                id="opt-backup-save"
                group="modal"
                onSelect={() => {
                  setMenuOpen(false);
                  void api
                    .backupSave(id)
                    .then((dest) => pushToast("success", `Save backed up to ${dest}`))
                    .catch((cause: unknown) =>
                      pushToast("error", cause instanceof Error ? cause.message : String(cause)),
                    );
                }}
                className={menuItem}
              >
                Back up saves now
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

      {anticheatWarn !== null && (
        <Modal title="Anti-cheat detected" onClose={() => setAnticheatWarn(null)}>
          <div className="flex flex-col gap-[var(--sp-4)]">
            <p className="text-[length:var(--text-sm)]">
              Stash detected anti-cheat for {game.title} ({anticheatWarn}). Virtual or simulated
              input can get you blocked or banned in online games. Turning Stash Input on here
              still launches the game, but the simulated pad and suppressed keys are exactly
              what anti-cheat looks for.
            </p>
            <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
              Detection is not proof either way: some anti-cheat is not flagged by Steam, so
              “no detection” never guarantees safety.
            </p>
            <div className="flex flex-wrap gap-[var(--sp-2)]">
              <FocusableButton
                id="input-ac-confirm"
                group="modal"
                onSelect={() => {
                  const args = pendingArgs;
                  setAnticheatWarn(null);
                  if (args !== undefined) launchPreset.mutate({ args, anticheat: true });
                  else launch.mutate({ anticheat: true });
                }}
                className="rounded-[var(--radius-sm)] bg-[var(--danger)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-white"
              >
                I understand the risk, launch with Stash Input
              </FocusableButton>
              <FocusableButton
                id="input-ac-noinput"
                group="modal"
                onSelect={() => {
                  const args = pendingArgs;
                  setAnticheatWarn(null);
                  // Launch the game WITHOUT Stash Input this time.
                  if (args !== undefined) launchPreset.mutate({ args, anyway: true });
                  else launch.mutate({ anyway: true });
                }}
                className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
              >
                Launch without Stash Input
              </FocusableButton>
              <FocusableButton
                id="input-ac-cancel"
                group="modal"
                onSelect={() => setAnticheatWarn(null)}
                className="px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] text-[var(--text-muted)]"
              >
                Cancel
              </FocusableButton>
            </div>
          </div>
        </Modal>
      )}

      {inputWarn !== null && (
        <Modal title="Physical controller connected" onClose={() => setInputWarn(null)}>
          <div className="flex flex-col gap-[var(--sp-4)]">
            <p className="text-[length:var(--text-sm)]">
              A physical controller is connected (XInput slot{inputWarn.length > 1 ? "s" : ""}{" "}
              {inputWarn.join(", ")}). The game may use it instead of Stash&apos;s virtual pad and
              ignore your keyboard and mouse. Disconnect the real controller if you can, then
              Recheck. Stash&apos;s own virtual pad is not counted here.
            </p>
            <div className="flex flex-wrap gap-[var(--sp-2)]">
              <FocusableButton
                id="input-warn-recheck"
                group="modal"
                onSelect={() => void recheckInputWarning()}
                className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
              >
                Recheck
              </FocusableButton>
              <FocusableButton
                id="input-warn-anyway"
                group="modal"
                onSelect={() => {
                  const args = pendingArgs;
                  setInputWarn(null);
                  if (args !== undefined) launchPreset.mutate({ args, anyway: true });
                  else launch.mutate({ anyway: true });
                }}
                className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)]"
              >
                Launch anyway
              </FocusableButton>
              <FocusableButton
                id="input-warn-cancel"
                group="modal"
                onSelect={() => setInputWarn(null)}
                className="px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] text-[var(--text-muted)]"
              >
                Cancel
              </FocusableButton>
            </div>
          </div>
        </Modal>
      )}

      {lightboxIdx !== null && screenshots && screenshots[lightboxIdx] && (
        <Modal
          title={`${game.title} - screenshot ${lightboxIdx + 1} of ${screenshots.length}`}
          onClose={() => setLightboxIdx(null)}
          width="min(1100px, 96vw)"
        >
          {(() => {
            const path = screenshots[lightboxIdx];
            const src = localFileSrc(path);
            return src ? (
              <div className="flex flex-col gap-[var(--sp-3)]">
                <img src={src} alt={`${game.title} screenshot large`} className="w-full rounded-[var(--radius-card)] bg-black object-contain" />
                <div className="flex flex-wrap items-center justify-between gap-[var(--sp-2)]">
                  <div className="flex gap-[var(--sp-2)]">
                    <FocusableButton
                      id="shot-prev"
                      group="modal"
                      aria-label="Previous screenshot"
                      onSelect={() => setLightboxIdx((lightboxIdx - 1 + screenshots.length) % screenshots.length)}
                      className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
                    >
                      ← Previous
                    </FocusableButton>
                    <FocusableButton
                      id="shot-next"
                      group="modal"
                      aria-label="Next screenshot"
                      onSelect={() => setLightboxIdx((lightboxIdx + 1) % screenshots.length)}
                      className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
                    >
                      Next →
                    </FocusableButton>
                  </div>
                  <FocusableButton
                    id="shot-set-hero"
                    group="modal"
                    onSelect={() => {
                      void api
                        .setArtwork(id, "hero", { type: "local", path })
                        .then(() => {
                          pushToast("success", "Screenshot set as hero artwork.");
                          invalidate();
                        })
                        .catch((cause: unknown) =>
                          pushToast("error", cause instanceof Error ? cause.message : String(cause)),
                        );
                    }}
                    className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)]"
                  >
                    Set as hero artwork
                  </FocusableButton>
                </div>
              </div>
            ) : null;
          })()}
        </Modal>
      )}
    </div>
  );
}
