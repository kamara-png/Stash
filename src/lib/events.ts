import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";

/** Games Stash currently considers running. M3 adds accurate session ends. */
export function useRunningGames(): Set<string> {
  const [running, setRunning] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];

    void listen<{ gameId: string }>("game-started", (event) => {
      if (disposed) return;
      setRunning((current) => new Set(current).add(event.payload.gameId));
    }).then((unlisten) => {
      if (disposed) unlisten();
      else unlisteners.push(unlisten);
    });

    void listen<{ gameId: string }>("game-stopped", (event) => {
      if (disposed) return;
      setRunning((current) => {
        const next = new Set(current);
        next.delete(event.payload.gameId);
        return next;
      });
    }).then((unlisten) => {
      if (disposed) unlisten();
      else unlisteners.push(unlisten);
    });

    return () => {
      disposed = true;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, []);

  return running;
}
