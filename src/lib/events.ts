import { listen } from "@tauri-apps/api/event";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { useUiStore } from "../store/uiStore";

interface GameEvent {
  gameId: string;
}

interface ToastEvent {
  level: "info" | "success" | "error";
  message: string;
}

/** Subscribe to Rust events once and keep TanStack Query caches fresh. */
export function useAppEvents(): void {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);

  useEffect(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];
    const track = (promise: Promise<() => void>) => {
      void promise.then((unlisten) => {
        if (disposed) unlisten();
        else unlisteners.push(unlisten);
      });
    };

    const invalidateGame = (event: GameEvent) => {
      void queryClient.invalidateQueries({ queryKey: ["games"] });
      void queryClient.invalidateQueries({ queryKey: ["game", event.gameId] });
      void queryClient.invalidateQueries({
        queryKey: ["playtime", event.gameId],
      });
    };

    track(listen<GameEvent>("game-updated", (event) => invalidateGame(event.payload)));
    track(
      listen<GameEvent & { status: string }>("metadata-progress", (event) =>
        invalidateGame(event.payload),
      ),
    );
    track(
      listen<GameEvent>("news-updated", (event) => {
        void queryClient.invalidateQueries({ queryKey: ["news"] });
        invalidateGame(event.payload);
      }),
    );
    track(
      listen<ToastEvent>("toast", (event) =>
        pushToast(event.payload.level, event.payload.message),
      ),
    );

    return () => {
      disposed = true;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, [pushToast, queryClient]);
}

/**
 * Games Stash currently considers running, mapped to their session start
 * time (unix seconds) so cards can show a live timer.
 */
export function useRunningSessions(): Record<string, number> {
  const [running, setRunning] = useState<Record<string, number>>({});

  useEffect(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];
    const track = (promise: Promise<() => void>) => {
      void promise.then((unlisten) => {
        if (disposed) unlisten();
        else unlisteners.push(unlisten);
      });
    };

    track(
      listen<{ gameId: string; sessionId: number; startedAt: number }>(
        "game-started",
        (event) => {
          if (disposed) return;
          setRunning((current) => ({
            ...current,
            [event.payload.gameId]: event.payload.startedAt,
          }));
        },
      ),
    );

    track(
      listen<{ gameId: string }>("game-stopped", (event) => {
        if (disposed) return;
        setRunning((current) => {
          const next = { ...current };
          delete next[event.payload.gameId];
          return next;
        });
      }),
    );

    return () => {
      disposed = true;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, []);

  return running;
}

/** Elapsed seconds since a unix timestamp, ticking once per second. */
export function useElapsed(startedAt: number | null): number {
  const [elapsed, setElapsed] = useState(() =>
    startedAt === null ? 0 : Math.max(0, Math.floor(Date.now() / 1000 - startedAt)),
  );

  useEffect(() => {
    if (startedAt === null) return;
    const update = () =>
      setElapsed(Math.max(0, Math.floor(Date.now() / 1000 - startedAt)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  return elapsed;
}
