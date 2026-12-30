import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { FocusableButton } from "./FocusableButton";
import { Modal } from "./Modal";
import { useFocusableInput } from "../controller/useFocusableInput";
import { api } from "../lib/api";
import {
  ROM_PICKER_EXTENSIONS,
  isRomPath,
  prettyRomTitle,
  systemForPath,
} from "../lib/emulation";
import { useDebounced } from "../lib/useDebounced";
import type { GameInput, SgdbGame } from "../types";

function Field({
  label,
  value,
  onChange,
  placeholder,
  inputRef,
  focused = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  focused?: boolean;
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
        className={`w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)] ${focused ? "focus-ring" : ""}`}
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
        <FocusableButton
          key={match.id}
          id={`add-match-${match.id}`}
          group="modal"
          aria-pressed={selected === match.id}
          onSelect={() => onSelect(match.id)}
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
        </FocusableButton>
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
  const urlField = useFocusableInput("add-launch-url", "modal", form.launchUrl ?? "", (value) =>
    set("launchUrl", value),
  );
  const argsField = useFocusableInput("add-args", "modal", form.launchArgs ?? "", (value) =>
    set("launchArgs", value),
  );
  const workingField = useFocusableInput(
    "add-working-dir",
    "modal",
    form.workingDir ?? "",
    (value) => set("workingDir", value),
  );
  const trackField = useFocusableInput(
    "add-track-process",
    "modal",
    form.trackProcess ?? "",
    (value) => set("trackProcess", value),
  );
  const systemField = useFocusableInput("add-system", "modal", form.system ?? "", (value) =>
    set("system", value),
  );
  const [advancedOpen, setAdvancedOpen] = useState(false);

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

  // A changed title invalidates any previously picked SteamGridDB match.
  useEffect(() => {
    set("sgdbGameId", null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedTitle]);

  // The first match is selected by default so artwork never attaches to the
  // wrong game unless the user explicitly picks another one.
  useEffect(() => {
    if (matches && matches.length > 0 && form.sgdbGameId === null) {
      set("sgdbGameId", matches[0].id);
    }
  }, [matches, form.sgdbGameId]);

  // Switch the form to ROM mode for a picked ROM/disc image. The title is
  // only replaced when it is empty or still shows the previous ROM's
  // auto-generated title, so a title the user typed is kept.
  const romFormUpdate = (current: GameInput, picked: string): GameInput => {
    const previousTitle = current.romPath ? prettyRomTitle(current.romPath) : null;
    const title =
      !current.title.trim() || (previousTitle && current.title === previousTitle)
        ? prettyRomTitle(picked)
        : current.title;
    return {
      ...current,
      title,
      launchType: "rom",
      romPath: picked,
      system: systemForPath(picked) ?? current.system ?? null,
    };
  };

  const browse = async () => {
    setError(null);
    const picked = await open({
      multiple: false,
      filters: [
        { name: "Games and shortcuts", extensions: ["exe", "lnk", "url"] },
        { name: "ROMs and disc images", extensions: ROM_PICKER_EXTENSIONS },
      ],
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
    if (isRomPath(picked)) {
      setForm((current) => romFormUpdate(current, picked));
      return;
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

  const browseRom = async () => {
    setError(null);
    const picked = await open({
      multiple: false,
      filters: [
        { name: "ROMs", extensions: ROM_PICKER_EXTENSIONS },
        { name: "All files", extensions: ["*"] },
      ],
    });
    if (typeof picked !== "string") return;
    setForm((current) => romFormUpdate(current, picked));
  };

  const browseEmulator = async () => {
    setError(null);
    const picked = await open({
      multiple: false,
      filters: [{ name: "Emulator executable", extensions: ["exe"] }],
    });
    if (typeof picked !== "string") return;
    set("emulatorPath", picked);
  };

  const save = async () => {
    if (form.launchType === "rom" && (!form.romPath || !form.emulatorPath)) {
      setError("Choose both a ROM file and an emulator executable.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const input: GameInput =
        form.launchType === "rom"
          ? { ...form, exePath: null }
          : form.launchType === "exe"
            ? { ...form, romPath: null, emulatorPath: null }
            : form;
      await onSave({ ...input, title: form.title.trim() || "Untitled game" });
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
          focused={titleField.focused}
        />

        {!hasKey ? (
          <p className="rounded-[var(--radius-sm)] bg-[var(--surface-2)] p-[var(--sp-3)] text-[length:var(--text-xs)] text-[var(--text-muted)]">
            Add a SteamGridDB key in Settings to fetch covers automatically.{" "}
            <FocusableButton
              id="add-get-key"
              group="modal"
              className="text-[var(--accent)] underline underline-offset-2"
              onSelect={() =>
                void openUrl("https://www.steamgriddb.com/profile/preferences")
              }
            >
              Get a free API key
            </FocusableButton>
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
          <FocusableButton
            id="add-type-exe"
            group="modal"
            aria-pressed={form.launchType === "exe"}
            onSelect={() => set("launchType", "exe")}
            className={`rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] ${
              form.launchType === "exe"
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "bg-[var(--surface-2)] text-[var(--text-muted)]"
            }`}
          >
            Executable
          </FocusableButton>
          <FocusableButton
            id="add-type-url"
            group="modal"
            aria-pressed={form.launchType === "url"}
            onSelect={() => set("launchType", "url")}
            className={`rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] ${
              form.launchType === "url"
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "bg-[var(--surface-2)] text-[var(--text-muted)]"
            }`}
          >
            Launcher URL
          </FocusableButton>
          <FocusableButton
            id="add-type-rom"
            group="modal"
            aria-pressed={form.launchType === "rom"}
            onSelect={() => set("launchType", "rom")}
            className={`rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] ${
              form.launchType === "rom"
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "bg-[var(--surface-2)] text-[var(--text-muted)]"
            }`}
          >
            ROM / Emulator
          </FocusableButton>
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
              <FocusableButton
                id="add-browse"
                group="modal"
                onSelect={() => void browse()}
                className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
              >
                Browse…
              </FocusableButton>
            </div>
          </label>
        ) : form.launchType === "rom" ? (
          <div className="flex flex-col gap-[var(--sp-4)]">
            <label className="block">
              <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">
                ROM file
              </span>
              <div className="flex gap-[var(--sp-2)]">
                <input
                  readOnly
                  value={form.romPath ?? ""}
                  placeholder="Choose a ROM or disc image file"
                  className="min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)]"
                />
                <FocusableButton
                  id="add-browse-rom"
                  group="modal"
                  onSelect={() => void browseRom()}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
                >
                  Browse…
                </FocusableButton>
              </div>
            </label>
            <label className="block">
              <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">
                Emulator
              </span>
              <div className="flex gap-[var(--sp-2)]">
                <input
                  readOnly
                  value={form.emulatorPath ?? ""}
                  placeholder="Choose the emulator executable"
                  className="min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)]"
                />
                <FocusableButton
                  id="add-browse-emulator"
                  group="modal"
                  onSelect={() => void browseEmulator()}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
                >
                  Browse…
                </FocusableButton>
              </div>
            </label>
            <Field
              label="System"
              value={form.system ?? ""}
              onChange={(value) => set("system", value)}
              placeholder="snes"
              inputRef={systemField.ref}
              focused={systemField.focused}
            />
          </div>
        ) : (
          <Field
            label="Launcher URL"
            value={form.launchUrl ?? ""}
            onChange={(value) => set("launchUrl", value)}
            placeholder="steam://rungameid/620"
            inputRef={urlField.ref}
            focused={urlField.focused}
          />
        )}

        <Field
          label="Arguments"
          value={form.launchArgs ?? ""}
          onChange={(value) => set("launchArgs", value)}
          placeholder={
            form.launchType === "rom"
              ? '-L "C:\\cores\\snes9x_libretro.dll" {rom}  (RetroArch) - {rom} is replaced with the ROM path; if omitted the ROM path is appended'
              : "-windowed -noupdate"
          }
          inputRef={argsField.ref}
          focused={argsField.focused}
        />
        <Field
          label="Working folder"
          value={form.workingDir ?? ""}
          onChange={(value) => set("workingDir", value)}
          inputRef={workingField.ref}
          focused={workingField.focused}
        />

        <FocusableButton
          id="add-advanced"
          group="modal"
          aria-expanded={advancedOpen}
          onSelect={() => setAdvancedOpen((value) => !value)}
          className="flex items-center justify-between rounded-[var(--radius-sm)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] text-left text-[length:var(--text-sm)] font-medium"
        >
          <span>Advanced</span>
          <span aria-hidden="true">{advancedOpen ? "▾" : "▸"}</span>
        </FocusableButton>
        {advancedOpen && (
          <div className="flex flex-col gap-[var(--sp-3)] rounded-[var(--radius-sm)] bg-[var(--surface-2)] p-[var(--sp-3)]">
            <Field
              label="Track process"
              value={form.trackProcess ?? ""}
              onChange={(value) => set("trackProcess", value)}
              placeholder="Game.exe"
              inputRef={trackField.ref}
              focused={trackField.focused}
            />
            <FocusableButton
              id="add-admin"
              group="modal"
              role="switch"
              aria-checked={form.runAsAdmin}
              onSelect={() => set("runAsAdmin", !form.runAsAdmin)}
              className="flex items-center gap-[var(--sp-2)] text-[length:var(--text-sm)]"
            >
              <span
                aria-hidden="true"
                className={`relative h-6 w-11 shrink-0 rounded-full border border-[var(--border-strong)] ${form.runAsAdmin ? "bg-[var(--accent-bright)]" : "bg-[var(--surface-1)]"}`}
              >
                <span
                  className={`absolute top-[3px] h-[18px] w-[18px] rounded-full transition-all ${form.runAsAdmin ? "bg-black" : "bg-white"} ${
                    form.runAsAdmin ? "left-[23px]" : "left-[3px]"
                  }`}
                />
              </span>
              Run as administrator
            </FocusableButton>
          </div>
        )}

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
