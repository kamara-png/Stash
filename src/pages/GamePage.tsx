import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { api } from "../lib/api";
import { useRunningGames } from "../lib/events";
import { formatPlaytime, relativeTime } from "../lib/format";
import { useUiStore } from "../store/uiStore";

export function GamePage() {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const openProperties = useUiStore((state) => state.openProperties);
  const running = useRunningGames();
  const [confirmRemove, setConfirmRemove] = useState(false);

  const { data: game, isPending, isError, error } = useQuery({
    queryKey: ["game", id],
    queryFn: () => api.getGame(id),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["games"] });
    void queryClient.invalidateQueries({ queryKey: ["game", id] });
  };

  const launch = useMutation({ mutationFn: () => api.launchGame(id) });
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

  const isPlaying = running.has(id);

  return (
    <div className="flex flex-col gap-[var(--sp-6)]">
      <section
        className="relative flex min-h-[var(--banner-h)] items-end overflow-hidden rounded-[var(--radius-card)] p-[var(--sp-6)]"
        style={{
          background:
            "linear-gradient(0deg, var(--bg) 2%, rgba(11,11,13,0.4) 60%), linear-gradient(120deg, var(--accent), var(--surface-2))",
        }}
      >
        <div className="max-w-[60%]">
          <span className="text-[var(--text-xs)] uppercase tracking-widest text-[var(--text-muted)]">
            {game.launchType === "url" ? "Launcher game" : "Installed game"}
          </span>
          <h1 className="text-display mt-[var(--sp-2)] break-words text-[var(--text-3xl)] leading-tight">
            {game.title}
          </h1>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-[var(--sp-3)]">
        <button
          type="button"
          onClick={() => launch.mutate()}
          className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-6)] py-[var(--sp-3)] text-[var(--text-base)] font-bold text-white"
        >
          {isPlaying ? "Playing…" : "Play"}
        </button>
        <button
          type="button"
          onClick={() => favorite.mutate(!game.favorite)}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-3)] text-[var(--text-sm)] hover:bg-[var(--surface-hover)]"
        >
          {game.favorite ? "★ Favorite" : "☆ Favorite"}
        </button>
        <button
          type="button"
          onClick={() => openProperties(id)}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-3)] text-[var(--text-sm)] hover:bg-[var(--surface-hover)]"
        >
          Properties
        </button>
        {game.exePath && (
          <button
            type="button"
            onClick={() => void api.openInstallFolder(id).catch(console.error)}
            className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-3)] text-[var(--text-sm)] hover:bg-[var(--surface-hover)]"
          >
            Open install folder
          </button>
        )}
      </div>

      {launch.isError && (
        <p className="text-[var(--text-sm)] text-[var(--danger)]">
          {launch.error instanceof Error ? launch.error.message : String(launch.error)}
        </p>
      )}

      <section className="grid grid-cols-2 gap-[var(--sp-4)] rounded-[var(--radius-card)] bg-[var(--surface-1)] p-[var(--sp-5)] md:grid-cols-4">
        <Stat label="Total playtime" value={formatPlaytime(game.totalPlaytimeSecs)} />
        <Stat label="Last played" value={relativeTime(game.lastPlayedAt)} />
        <Stat label="Sessions" value="—" />
        <Stat label="This week" value="—" />
      </section>

      <section className="rounded-[var(--radius-card)] bg-[var(--surface-1)] p-[var(--sp-5)]">
        <h2 className="text-display mb-[var(--sp-3)] text-[var(--text-lg)]">News</h2>
        <p className="text-[var(--text-sm)] text-[var(--text-muted)]">
          News and the 14-day playtime chart arrive in the next milestones.
        </p>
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
