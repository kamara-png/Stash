import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useState } from "react";

import { Modal } from "./Modal";
import { api } from "../lib/api";
import type { GameInput } from "../types";

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="mb-[var(--sp-1)] block text-[var(--text-sm)] text-[var(--text-muted)]">
        {label}
      </span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)]"
      />
    </label>
  );
}

export function AddGameModal({
  draft,
  queueLength,
  onSave,
  onCancel,
}: {
  draft: GameInput;
  queueLength: number;
  onSave: (input: GameInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<GameInput>(draft);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof GameInput>(key: K, value: GameInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const browse = async () => {
    setError(null);
    const picked = await open({
      multiple: false,
      filters: [{ name: "Games and shortcuts", extensions: ["exe", "lnk", "url"] }],
    });
    if (typeof picked !== "string") return;

    const lower = picked.toLowerCase();
    if (lower.endsWith(".lnk") || lower.endsWith(".url")) {
      try {
        const resolved = await api.resolveShortcut(picked);
        setForm(resolved);
        return;
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        return;
      }
    }
    const suggested = await api.suggestTitle(picked).catch(() => "");
    setForm((current) => ({
      ...current,
      title: current.title || suggested,
      launchType: "exe",
      exePath: picked,
      workingDir:
        current.workingDir ?? picked.replace(/\\[^\\]+$/, ""),
      trackProcess: current.trackProcess ?? picked.split(/[\\/]/).pop() ?? null,
    }));
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave({
        ...form,
        title: form.title.trim() || "Untitled game",
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={form.launchType === "url" ? "Add a game by URL" : "Add a game"} onClose={onCancel}>
      <div className="flex flex-col gap-[var(--sp-4)]">
        <Field
          label="Title"
          value={form.title}
          onChange={(value) => set("title", value)}
          placeholder="Game title"
        />

        <div className="flex gap-[var(--sp-2)]">
          <button
            type="button"
            onClick={() => set("launchType", "exe")}
            className={`rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-[var(--text-sm)] ${
              form.launchType === "exe"
                ? "bg-[var(--accent)] text-white"
                : "bg-[var(--surface-2)] text-[var(--text-muted)]"
            }`}
          >
            Executable
          </button>
          <button
            type="button"
            onClick={() => set("launchType", "url")}
            className={`rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-[var(--text-sm)] ${
              form.launchType === "url"
                ? "bg-[var(--accent)] text-white"
                : "bg-[var(--surface-2)] text-[var(--text-muted)]"
            }`}
          >
            Launcher URL
          </button>
        </div>

        {form.launchType === "exe" ? (
          <label className="block">
            <span className="mb-[var(--sp-1)] block text-[var(--text-sm)] text-[var(--text-muted)]">
              Launch target
            </span>
            <div className="flex gap-[var(--sp-2)]">
              <input
                readOnly
                value={form.exePath ?? ""}
                placeholder="Choose an .exe, .lnk or .url"
                className="min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] text-[var(--text-sm)]"
              />
              <button
                type="button"
                onClick={() => void browse()}
                className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[var(--text-sm)] hover:bg-[var(--surface-hover)]"
              >
                Browse…
              </button>
            </div>
          </label>
        ) : (
          <Field
            label="Launcher URL"
            value={form.launchUrl ?? ""}
            onChange={(value) => set("launchUrl", value)}
            placeholder="steam://rungameid/620"
          />
        )}

        <Field
          label="Arguments"
          value={form.launchArgs ?? ""}
          onChange={(value) => set("launchArgs", value)}
          placeholder="-windowed -noupdate"
        />
        <Field
          label="Working folder"
          value={form.workingDir ?? ""}
          onChange={(value) => set("workingDir", value)}
        />

        <details className="rounded-[var(--radius-sm)] bg-[var(--surface-2)] p-[var(--sp-3)]">
          <summary className="cursor-pointer text-[var(--text-sm)] font-medium">
            Advanced
          </summary>
          <div className="mt-[var(--sp-3)] flex flex-col gap-[var(--sp-3)]">
            <Field
              label="Track process"
              value={form.trackProcess ?? ""}
              onChange={(value) => set("trackProcess", value)}
              placeholder="Game.exe"
            />
            <label className="flex items-center gap-[var(--sp-2)] text-[var(--text-sm)]">
              <input
                type="checkbox"
                checked={form.runAsAdmin}
                onChange={(event) => set("runAsAdmin", event.target.checked)}
              />
              Run as administrator
            </label>
          </div>
        </details>

        <p className="text-[var(--text-xs)] text-[var(--text-muted)]">
          Artwork is fetched from SteamGridDB once you add your key in Settings.{" "}
          <button
            type="button"
            className="text-[var(--accent)] underline underline-offset-2"
            onClick={() => void openUrl("https://www.steamgriddb.com/profile/preferences")}
          >
            Get a free API key
          </button>
          .
        </p>

        {error && <p className="text-[var(--text-sm)] text-[var(--danger)]">{error}</p>}

        <div className="flex justify-end gap-[var(--sp-2)]">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-2)] text-[var(--text-sm)] hover:bg-[var(--surface-hover)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save()}
            className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[var(--text-sm)] font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Adding…" : queueLength > 1 ? `Add and continue (${queueLength})` : "Add game"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
