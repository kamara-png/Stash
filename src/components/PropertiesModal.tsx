import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Modal } from "./Modal";
import { api } from "../lib/api";
import type { Game } from "../types";

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="mb-[var(--sp-1)] block text-[var(--text-sm)] text-[var(--text-muted)]">
        {label}
      </span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)]"
      />
    </label>
  );
}

export function PropertiesModal({ gameId, onClose }: { gameId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { data: game } = useQuery({
    queryKey: ["game", gameId],
    queryFn: () => api.getGame(gameId),
  });
  const [form, setForm] = useState<Game | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!form) return;
      await api.updateGame(gameId, {
        title: form.title,
        exePath: form.exePath ?? undefined,
        launchUrl: form.launchUrl ?? undefined,
        workingDir: form.workingDir ?? undefined,
        launchArgs: form.launchArgs ?? undefined,
        trackProcess: form.trackProcess ?? undefined,
        runAsAdmin: form.runAsAdmin,
        steamAppId: form.steamAppId ?? undefined,
        sgdbGameId: form.sgdbGameId ?? undefined,
        newsSource: form.newsSource,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["games"] });
      void queryClient.invalidateQueries({ queryKey: ["game", gameId] });
      onClose();
    },
    onError: (cause) => setError(cause instanceof Error ? cause.message : String(cause)),
  });

  const remove = useMutation({
    mutationFn: () => api.removeGame(gameId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["games"] });
      onClose();
    },
    onError: (cause) => setError(cause instanceof Error ? cause.message : String(cause)),
  });

  if (!game) {
    return <Modal title="Properties" onClose={onClose}><p className="text-[var(--text-muted)]">Loading…</p></Modal>;
  }

  const current = form ?? game;
  const set = <K extends keyof Game>(key: K, value: Game[K]) =>
    setForm((previous) => ({ ...(previous ?? game), [key]: value }));

  return (
    <Modal title={`Properties — ${game.title}`} onClose={onClose}>
      <div className="flex flex-col gap-[var(--sp-4)]">
        <Field label="Title" value={current.title} onChange={(value) => set("title", value)} />
        {current.launchType === "exe" ? (
          <Field label="Executable" value={current.exePath ?? ""} onChange={(value) => set("exePath", value)} />
        ) : (
          <Field label="Launcher URL" value={current.launchUrl ?? ""} onChange={(value) => set("launchUrl", value)} />
        )}
        <Field label="Arguments" value={current.launchArgs ?? ""} onChange={(value) => set("launchArgs", value)} />
        <Field label="Working folder" value={current.workingDir ?? ""} onChange={(value) => set("workingDir", value)} />
        <Field label="Track process" value={current.trackProcess ?? ""} onChange={(value) => set("trackProcess", value)} />

        <label className="block">
          <span className="mb-[var(--sp-1)] block text-[var(--text-sm)] text-[var(--text-muted)]">News source</span>
          <select
            value={current.newsSource}
            onChange={(event) => set("newsSource", event.target.value as Game["newsSource"])}
            className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)]"
          >
            <option value="steam">Steam</option>
            <option value="web">Web</option>
            <option value="off">Off</option>
          </select>
        </label>

        <label className="flex items-center gap-[var(--sp-2)] text-[var(--text-sm)]">
          <input
            type="checkbox"
            checked={current.runAsAdmin}
            onChange={(event) => set("runAsAdmin", event.target.checked)}
          />
          Run as administrator
        </label>

        {error && <p className="text-[var(--text-sm)] text-[var(--danger)]">{error}</p>}

        <div className="flex items-center justify-between border-t border-[var(--border)] pt-[var(--sp-4)]">
          {confirmRemove ? (
            <div className="flex items-center gap-[var(--sp-2)]">
              <span className="text-[var(--text-sm)] text-[var(--danger)]">Remove this game?</span>
              <button
                type="button"
                onClick={() => remove.mutate()}
                className="rounded-[var(--radius-sm)] bg-[var(--danger)] px-[var(--sp-3)] py-[var(--sp-2)] text-[var(--text-sm)] font-semibold text-white"
              >
                Yes, remove
              </button>
              <button type="button" onClick={() => setConfirmRemove(false)} className="text-[var(--text-sm)] text-[var(--text-muted)]">
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmRemove(true)}
              className="text-[var(--text-sm)] text-[var(--danger)]"
            >
              Remove game
            </button>
          )}
          <div className="flex gap-[var(--sp-2)]">
            <button type="button" onClick={onClose} className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-2)] text-[var(--text-sm)]">
              Cancel
            </button>
            <button
              type="button"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate()}
              className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[var(--text-sm)] font-semibold text-white disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
