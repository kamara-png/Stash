import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { FocusableButton } from "./FocusableButton";
import {
  MinusIcon,
  PauseIcon,
  PlayTriangleIcon,
  PlusIcon,
  SkipBackIcon,
  SkipForwardIcon,
  VolumeIcon,
} from "./icons";
import { api } from "../lib/api";
import { formatPlaytime } from "../lib/format";
import { useUiStore } from "../store/uiStore";
import type { NowPlaying } from "../types";

/**
 * Spotify Now Playing card: shows what is playing on any of the user's
 * Spotify devices and sends transport commands (play/pause/skip/volume)
 * over Spotify Connect. Playback itself never happens in Stash.
 * `full` (Quick Access) adds volume controls; `compact` (Home) is a slim bar.
 */
export function SpotifyCard({
  variant = "full",
  onOpenSettings,
}: {
  variant?: "full" | "compact";
  onOpenSettings?: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const prefix = variant === "full" ? "spotify" : "spotify-home";

  const { data: status } = useQuery({ queryKey: ["spotifyStatus"], queryFn: api.spotifyStatus });
  const connected = status?.connected ?? false;

  const { data: nowPlaying, isPending, refetch } = useQuery({
    queryKey: ["spotifyNowPlaying"],
    queryFn: api.spotifyNowPlaying,
    enabled: connected,
    refetchInterval: 3000,
  });

  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: ["spotifyNowPlaying"] });
  const onError = (cause: unknown) =>
    pushToast("error", cause instanceof Error ? cause.message : String(cause));

  const play = useMutation({ mutationFn: api.spotifyPlay, onSuccess: invalidate, onError });
  const pause = useMutation({ mutationFn: api.spotifyPause, onSuccess: invalidate, onError });
  const next = useMutation({ mutationFn: api.spotifyNext, onSuccess: invalidate, onError });
  const previous = useMutation({
    mutationFn: api.spotifyPrevious,
    onSuccess: invalidate,
    onError,
  });
  const volume = useMutation({
    mutationFn: api.spotifySetVolume,
    onSuccess: invalidate,
    onError,
  });

  const openSettings = () => {
    if (onOpenSettings) onOpenSettings();
    else navigate("/settings");
  };

  const shell =
    variant === "full"
      ? "rounded-[var(--radius-card)] bg-[var(--surface-2)] p-[var(--sp-4)]"
      : "rounded-[var(--radius-card)] bg-[var(--surface-1)]/85 px-[var(--sp-3)] py-[var(--sp-2)] backdrop-blur-sm";

  if (!connected) {
    return (
      <div className={`${shell} flex items-center justify-between gap-[var(--sp-3)]`}>
        <div className="min-w-0">
          <p className="text-[length:var(--text-sm)] font-semibold">Spotify</p>
          <p className="truncate text-[length:var(--text-xs)] text-[var(--text-muted)]">
            Connect to see and control what's playing
          </p>
        </div>
        <FocusableButton
          id={`${prefix}-connect`}
          group={prefix}
          onSelect={openSettings}
          className="shrink-0 rounded-[var(--radius-sm)] bg-[#1db954] px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] font-semibold text-black"
        >
          Connect
        </FocusableButton>
      </div>
    );
  }

  if (isPending) {
    return (
      <div className={`${shell} text-[length:var(--text-sm)] text-[var(--text-muted)]`}>
        Checking Spotify…
      </div>
    );
  }

  if (!nowPlaying) {
    return (
      <div className={`${shell} flex items-center justify-between gap-[var(--sp-3)]`}>
        <div className="min-w-0">
          <p className="text-[length:var(--text-sm)] font-semibold">Spotify</p>
          <p className="truncate text-[length:var(--text-xs)] text-[var(--text-muted)]">
            Nothing playing — open Spotify on any device
          </p>
        </div>
        <FocusableButton
          id={`${prefix}-refresh`}
          group={prefix}
          onSelect={() => void refetch()}
          className="shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)]"
        >
          Refresh
        </FocusableButton>
      </div>
    );
  }

  const track: NowPlaying = nowPlaying;
  const percent =
    track.durationMs > 0 ? Math.min(100, (track.progressMs / track.durationMs) * 100) : 0;
  const artists = track.artists.join(", ");
  const currentVolume = track.volumePercent ?? 50;

  const transport = (
    <>
      <FocusableButton
        id={`${prefix}-previous`}
        group={prefix}
        aria-label="Previous track"
        onSelect={() => previous.mutate()}
        className="grid h-9 w-9 place-items-center rounded-full text-[var(--text)] hover:bg-[var(--surface-hover)]"
      >
        <SkipBackIcon size={17} />
      </FocusableButton>
      <FocusableButton
        id={`${prefix}-playpause`}
        group={prefix}
        aria-label={track.isPlaying ? "Pause" : "Play"}
        onSelect={() => (track.isPlaying ? pause.mutate() : play.mutate())}
        className="grid h-10 w-10 place-items-center rounded-full bg-[#1db954] text-black hover:brightness-110"
      >
        {track.isPlaying ? <PauseIcon size={16} /> : <PlayTriangleIcon size={16} />}
      </FocusableButton>
      <FocusableButton
        id={`${prefix}-next`}
        group={prefix}
        aria-label="Next track"
        onSelect={() => next.mutate()}
        className="grid h-9 w-9 place-items-center rounded-full text-[var(--text)] hover:bg-[var(--surface-hover)]"
      >
        <SkipForwardIcon size={17} />
      </FocusableButton>
    </>
  );

  if (variant === "compact") {
    return (
      <div className="relative flex items-center gap-[var(--sp-3)] overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-1)]/85 py-[var(--sp-2)] pl-[var(--sp-2)] pr-[var(--sp-3)] backdrop-blur-sm">
        {track.albumArt ? (
          <img
            src={track.albumArt}
            alt=""
            className="h-11 w-11 shrink-0 rounded-[var(--radius-sm)] object-cover"
          />
        ) : (
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-[var(--surface-2)] text-[var(--text-muted)]">
            ♪
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[length:var(--text-sm)] font-semibold">{track.title}</p>
          <p className="truncate text-[length:var(--text-xs)] text-[var(--text-muted)]">
            {artists}
            {track.deviceName ? ` · ${track.deviceName}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-[var(--sp-1)]">{transport}</div>
        <span
          aria-hidden="true"
          className="absolute bottom-0 left-0 h-[3px] bg-[#1db954] transition-[width] duration-1000 ease-linear"
          style={{ width: `${percent}%` }}
        />
      </div>
    );
  }

  return (
    <div className={shell}>
      <div className="flex items-center gap-[var(--sp-3)]">
        {track.albumArt ? (
          <img
            src={track.albumArt}
            alt=""
            className="h-14 w-14 shrink-0 rounded-[var(--radius-sm)] object-cover"
          />
        ) : (
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-[var(--surface-1)] text-[var(--text-muted)]">
            ♪
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[length:var(--text-base)] font-semibold">{track.title}</p>
          <p className="truncate text-[length:var(--text-sm)] text-[var(--text-muted)]">{artists}</p>
          <p className="truncate text-[length:var(--text-xs)] text-[var(--text-faint)]">
            {track.isPlaying ? "Playing" : "Paused"}
            {track.deviceName ? ` · ${track.deviceName}` : ""}
          </p>
        </div>
      </div>

      <div className="mt-[var(--sp-3)] h-1 overflow-hidden rounded-full bg-[var(--surface-1)]">
        <div
          className="h-full bg-[#1db954] transition-[width] duration-1000 ease-linear"
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="mt-[var(--sp-1)] flex justify-between text-[length:var(--text-xs)] tabular-nums text-[var(--text-faint)]">
        <span>{formatPlaytime(Math.round(track.progressMs / 1000))}</span>
        <span>{formatPlaytime(Math.round(track.durationMs / 1000))}</span>
      </div>

      <div className="mt-[var(--sp-2)] flex items-center justify-between">
        <div className="flex items-center gap-[var(--sp-1)]">
          {transport}
        </div>
        <div className="flex items-center gap-[var(--sp-1)]" aria-label={`Volume ${track.volumePercent ?? "unknown"}`}>
          <VolumeIcon size={17} className="text-[var(--text-muted)]" />
          <FocusableButton
            id={`${prefix}-volume-down`}
            group={prefix}
            aria-label="Volume down"
            onSelect={() => volume.mutate(Math.max(0, currentVolume - 10))}
            className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--surface-hover)]"
          >
            <MinusIcon size={15} />
          </FocusableButton>
          <FocusableButton
            id={`${prefix}-volume-up`}
            group={prefix}
            aria-label="Volume up"
            onSelect={() => volume.mutate(Math.min(100, currentVolume + 10))}
            className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--surface-hover)]"
          >
            <PlusIcon size={15} />
          </FocusableButton>
        </div>
      </div>
    </div>
  );
}
