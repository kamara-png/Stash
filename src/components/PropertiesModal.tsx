import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { Modal } from "./Modal";
import { api } from "../lib/api";
import type { Game, ProcessInfo } from "../types";

function DetectProcess({
  onPick,
  onClose,
}: {
  onPick: (name: string) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState("");
  const { data: processes, isPending } = useQuery<ProcessInfo[]>({
    queryKey: ["processes"],
    queryFn: api.listProcesses,
  });

  const visible = useMemo(() => {
    const term = filter.trim().toLowerCase();
    const list = processes ?? [];
    return term
      ? list.filter(
          (process) =>
            process.name.toLowerCase().includes(term) ||
            process.windowTitle.toLowerCase().includes(term),
        )
      : list;
  }, [processes, filter]);

  return (
    <Modal title="Detect process" onClose={onClose} width="min(560px, 92vw)">
      <input
        autoFocus
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        placeholder="Filter by process or window title"
        className="mb-[var(--sp-3)] w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)]"
      />
      <div className="max-h-[50vh] overflow-auto">
        {isPending ? (
          <p className="text-[var(--text-muted)]">Reading processes…</p>
        ) : visible.length === 0 ? (
          <p className="text-[var(--text-muted)]">No matching processes.</p>
        ) : (
          visible.map((process) => (
            <button
              key={process.pid}
              type="button"
              onClick={() => onPick(process.name)}
              className="flex w-full items-center justify-between gap-[var(--sp-3)] rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-left hover:bg-[var(--surface-hover)]"
            >
              <span className="font-medium">{process.name}</span>
              <span className="truncate text-[length:var(--text-xs)] text-[var(--text-muted)]">
                {process.windowTitle || `PID ${process.pid}`}
              </span>
            </button>
          ))
        )}
      </div>
    </Modal>
  );
}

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
      <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">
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
  const [detecting, setDetecting] = useState(false);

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
        <div className="flex items-end gap-[var(--sp-2)]">
          <div className="flex-1">
            <Field label="Track process" value={current.trackProcess ?? ""} onChange={(value) => set("trackProcess", value)} />
          </div>
          <button
            type="button"
            onClick={() => setDetecting(true)}
            className="mb-[1px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
          >
            Detect…
          </button>
        </div>

        <div className="grid grid-cols-2 gap-[var(--sp-3)]">
          <label className="block">
            <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">Steam AppID</span>
            <input
              type="number"
              value={current.steamAppId ?? ""}
              onChange={(event) =>
                set("steamAppId", event.target.value ? Number(event.target.value) : null)
              }
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)]"
            />
          </label>
          <label className="block">
            <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">SteamGridDB game ID</span>
            <input
              type="number"
              value={current.sgdbGameId ?? ""}
              onChange={(event) =>
                set("sgdbGameId", event.target.value ? Number(event.target.value) : null)
              }
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)]"
            />
          </label>
        </div>

        <label className="block">
          <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">News source</span>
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

        <label className="flex items-center gap-[var(--sp-2)] text-[length:var(--text-sm)]">
          <input
            type="checkbox"
            checked={current.runAsAdmin}
            onChange={(event) => set("runAsAdmin", event.target.checked)}
          />
          Run as administrator
        </label>

        {error && <p className="text-[length:var(--text-sm)] text-[var(--danger)]">{error}</p>}

        <div className="flex items-center justify-between border-t border-[var(--border)] pt-[var(--sp-4)]">
          {confirmRemove ? (
            <div className="flex items-center gap-[var(--sp-2)]">
              <span className="text-[length:var(--text-sm)] text-[var(--danger)]">Remove this game?</span>
              <button
                type="button"
                onClick={() => remove.mutate()}
                className="rounded-[var(--radius-sm)] bg-[var(--danger)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-white"
              >
                Yes, remove
              </button>
              <button type="button" onClick={() => setConfirmRemove(false)} className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmRemove(true)}
              className="text-[length:var(--text-sm)] text-[var(--danger)]"
            >
              Remove game
            </button>
          )}
          <div className="flex gap-[var(--sp-2)]">
            <button type="button" onClick={onClose} className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)]">
              Cancel
            </button>
            <button
              type="button"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate()}
              className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)] disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </div>
      </div>

      {detecting && (
        <DetectProcess
          onPick={(name) => {
            set("trackProcess", name);
            setDetecting(false);
          }}
          onClose={() => setDetecting(false)}
        />
      )}
    </Modal>
  );
}
