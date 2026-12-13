import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { FocusableButton } from "./FocusableButton";
import { Modal } from "./Modal";
import { useFocusableInput } from "../controller/useFocusableInput";
import { api } from "../lib/api";
import { useDebounced } from "../lib/useDebounced";
import type { GameInput, SgdbGame } from "../types";

function Field({
  label,
  value,
  onChange,
  placeholder,
  inputRef,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  return (
    <label className="block">
      <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">
        {label}
      </span>
      <input
        ref={inputRef}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)]"
      />
    </label>
  );
}

function MatchList({
  matches,
  selected,
  onSelect,
}: {
  matches: SgdbGame[];
  selected: number | null;
  onSelect: (id: number) => void;
}) {
  return (
    <div className="flex flex-col gap-[var(--sp-1)]">
      {matches.map((match) => (
        <button
          key={match.id}
          type="button"
          onClick={() => onSelect(match.id)}
          className={`flex items-center gap-[var(--sp-3)] rounded-[var(--radius-sm)] border p-[var(--sp-2)] text-left transition-colors ${
            selected === match.id
              ? "border-[var(--accent)] bg-[var(--surface-2)]"
              : "border-transparent hover:bg-[var(--surface-2)]"
          }`}
        >
          <div className="h-14 w-10 shrink-0 overflow-hidden rounded-[4px] bg-[var(--surface-2)]">
            {match.thumb ? (
              <img src={match.thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
            ) : (
              <div className="grid h-full w-full place-items-center text-[length:var(--text-xs)] text-[var(--text-muted)]">
                ?
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[length:var(--text-sm)] font-medium">{match.name}</div>
            {match.year && (
              <div className="text-[length:var(--text-xs)] text-[var(--text-muted)]">{match.year}</div>
            )}
          </div>
          {selected === match.id && (
            <span className="text-[length:var(--text-xs)] text-[var(--accent)]">Selected</span>
          )}
        </button>
      ))}
    </div>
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

  const titleField = useFocusableInput("add-title", "modal", form.title, (value) =>
    set("title", value),
  );

  const { data: keyStatus } = useQuery({
    queryKey: ["sgdbKeyStatus"],
    queryFn: api.sgdbKeyStatus,
  });
  const hasKey = keyStatus?.hasKey ?? false;

  const debouncedTitle = useDebounced(form.title.trim(), 350);
  const { data: matches, isFetching: searching } = useQuery({
    queryKey: ["sgdbSearch", debouncedTitle],
    queryFn: () => api.sgdbSearch(debouncedTitle),
    enabled: hasKey && debouncedTitle.length >= 2,
    staleTime: 60_000,
  });

  // The first match is selected by default so artwork never attaches to the
  // wrong game unless the user explicitly picks another one.
  useEffect(() => {
    if (matches && matches.length > 0 && form.sgdbGameId === null) {
      set("sgdbGameId", matches[0].id);
    }
  }, [matches, form.sgdbGameId]);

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
        setForm(await api.resolveShortcut(picked));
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
      workingDir: current.workingDir ?? picked.replace(/\\[^\\]+$/, ""),
      trackProcess: current.trackProcess ?? picked.split(/[\\/]/).pop() ?? null,
    }));
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave({ ...form, title: form.title.trim() || "Untitled game" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={form.launchType === "url" ? "Add a game by URL" : "Add a game"}
      onClose={onCancel}
    >
      <div className="flex flex-col gap-[var(--sp-4)]">
        <Field
          label="Title"
          value={form.title}
          onChange={(value) => set("title", value)}
          placeholder="Game title"
          inputRef={titleField.ref}
        />

        {!hasKey ? (
          <p className="rounded-[var(--radius-sm)] bg-[var(--surface-2)] p-[var(--sp-3)] text-[length:var(--text-xs)] text-[var(--text-muted)]">
            Add a SteamGridDB key in Settings to fetch covers automatically.{" "}
            <button
              type="button"
              className="text-[var(--accent)] underline underline-offset-2"
              onClick={() =>
                void openUrl("https://www.steamgriddb.com/profile/preferences")
              }
            >
              Get a free API key
            </button>
          </p>
        ) : (
          <div>
            <div className="mb-[var(--sp-1)] flex items-center justify-between">
              <span className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
                SteamGridDB match
              </span>
              {searching && (
                <span className="text-[length:var(--text-xs)] text-[var(--text-muted)]">
                  Searching…
                </span>
              )}
            </div>
            {matches && matches.length > 0 ? (
              <MatchList
                matches={matches}
                selected={form.sgdbGameId}
                onSelect={(id) => set("sgdbGameId", id)}
              />
            ) : (
              <p className="text-[length:var(--text-xs)] text-[var(--text-muted)]">
                {debouncedTitle.length < 2
                  ? "Type a title to search SteamGridDB."
                  : searching
                    ? "Searching SteamGridDB…"
                    : "No match yet. Artwork will use the first search result."}
              </p>
            )}
          </div>
        )}

        <div className="flex gap-[var(--sp-2)]">
          <button
            type="button"
            onClick={() => set("launchType", "exe")}
            className={`rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] ${
              form.launchType === "exe"
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "bg-[var(--surface-2)] text-[var(--text-muted)]"
            }`}
          >
            Executable
          </button>
          <button
            type="button"
            onClick={() => set("launchType", "url")}
            className={`rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] ${
              form.launchType === "url"
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "bg-[var(--surface-2)] text-[var(--text-muted)]"
            }`}
          >
            Launcher URL
          </button>
        </div>

        {form.launchType === "exe" ? (
          <label className="block">
            <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">
              Launch target
            </span>
            <div className="flex gap-[var(--sp-2)]">
              <input
                readOnly
                value={form.exePath ?? ""}
                placeholder="Choose an .exe, .lnk or .url"
                className="min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)]"
              />
              <button
                type="button"
                onClick={() => void browse()}
                className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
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
          <summary className="cursor-pointer text-[length:var(--text-sm)] font-medium">
            Advanced
          </summary>
          <div className="mt-[var(--sp-3)] flex flex-col gap-[var(--sp-3)]">
            <Field
              label="Track process"
              value={form.trackProcess ?? ""}
              onChange={(value) => set("trackProcess", value)}
              placeholder="Game.exe"
            />
            <label className="flex items-center gap-[var(--sp-2)] text-[length:var(--text-sm)]">
              <input
                type="checkbox"
                checked={form.runAsAdmin}
                onChange={(event) => set("runAsAdmin", event.target.checked)}
              />
              Run as administrator
            </label>
          </div>
        </details>

        {error && <p className="text-[length:var(--text-sm)] text-[var(--danger)]">{error}</p>}

        <div className="flex justify-end gap-[var(--sp-2)]">
          <FocusableButton
            id="add-cancel"
            group="modal"
            onSelect={onCancel}
            className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
          >
            Cancel
          </FocusableButton>
          <FocusableButton
            id="add-save"
            group="modal"
            disabled={busy}
            onSelect={() => void save()}
            className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)] disabled:opacity-50"
          >
            {busy ? "Adding…" : queueLength > 1 ? `Add and continue (${queueLength})` : "Add game"}
          </FocusableButton>
        </div>
      </div>
    </Modal>
  );
}
