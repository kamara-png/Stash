import { open } from "@tauri-apps/plugin-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import { FocusableButton } from "./FocusableButton";
import { InputProfileEditor } from "./InputProfileEditor";
import { Modal } from "./Modal";
import { useFocusableInput } from "../controller/useFocusableInput";
import { api } from "../lib/api";
import { ROM_PICKER_EXTENSIONS, systemForPath } from "../lib/emulation";
import { lineToPresets, parsePresets, presetsToJson, presetsToLine } from "../lib/presets";
import type { Game, GameStatus, ProcessInfo } from "../types";

const STATUSES: GameStatus[] = ["owned", "backlog", "playing", "completed", "abandoned"];

function DetectProcess({
  onPick,
  onClose,
}: {
  onPick: (name: string) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState("");
  const filterField = useFocusableInput("detect-filter", "modal", filter, setFilter);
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
        ref={filterField.ref}
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        placeholder="Filter by process or window title"
        className={`mb-[var(--sp-3)] w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)] ${filterField.focused ? "focus-ring" : ""}`}
      />
      <div className="max-h-[50vh] overflow-auto">
        {isPending ? (
          <p className="text-[var(--text-muted)]">Reading processes…</p>
        ) : visible.length === 0 ? (
          <p className="text-[var(--text-muted)]">No matching processes.</p>
        ) : (
          visible.map((process) => (
            <FocusableButton
              key={process.pid}
              id={`detect-${process.pid}`}
              group="modal"
              onSelect={() => onPick(process.name)}
              className="flex w-full items-center justify-between gap-[var(--sp-3)] rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-left hover:bg-[var(--surface-hover)]"
            >
              <span className="font-medium">{process.name}</span>
              <span className="truncate text-[length:var(--text-xs)] text-[var(--text-muted)]">
                {process.windowTitle || `PID ${process.pid}`}
              </span>
            </FocusableButton>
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
  const field = useFocusableInput(
    `prop-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    "modal",
    value,
    onChange,
  );
  return (
    <label className="block">
      <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">
        {label}
      </span>
      <input
        ref={field.ref}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)] ${field.focused ? "focus-ring" : ""}`}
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
  const [editingInput, setEditingInput] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [collectionSel, setCollectionSel] = useState<string[] | null>(null);
  const [presetsLine, setPresetsLine] = useState<string | null>(null);
  const [newCollection, setNewCollection] = useState("");
  const newCollectionField = useFocusableInput(
    "prop-new-collection",
    "modal",
    newCollection,
    setNewCollection,
  );
  const { data: collections } = useQuery({
    queryKey: ["collections"],
    queryFn: api.listCollections,
  });

  useEffect(() => {
    if (game && collectionSel === null) setCollectionSel(game.collectionIds);
  }, [game, collectionSel]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!form) return;
      await api.updateGame(gameId, {
        title: form.title,
        exePath: form.exePath ?? undefined,
        launchUrl: form.launchUrl ?? undefined,
        romPath:
          form.launchType === "rom" ? (form.romPath ?? "") : undefined,
        system: form.launchType === "rom" ? (form.system ?? "") : undefined,
        emulatorPath:
          form.launchType === "rom" ? (form.emulatorPath ?? "") : undefined,
        workingDir: form.workingDir ?? undefined,
        launchArgs: form.launchArgs ?? undefined,
        trackProcess: form.trackProcess ?? undefined,
        runAsAdmin: form.runAsAdmin,
        steamAppId: form.steamAppId ?? undefined,
        sgdbGameId: form.sgdbGameId ?? undefined,
        newsSource: form.newsSource,
        description: form.description ?? "",
        developer: form.developer ?? "",
        releaseYear: form.releaseYear ?? 0,
        userRating: form.userRating,
        status: form.status,
        notes: form.notes ?? "",
        tags: form.tags,
        savePath: form.savePath ?? "",
        launchPresets:
          presetsLine !== null ? presetsToJson(lineToPresets(presetsLine)) : form.launchPresets ?? "",
        inputEnabled: form.inputEnabled,
        inputProfile: form.inputProfile ?? "",
      });
      if (collectionSel !== null) {
        await api.setGameCollections(gameId, collectionSel);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["games"] });
      void queryClient.invalidateQueries({ queryKey: ["game", gameId] });
      void queryClient.invalidateQueries({ queryKey: ["collections"] });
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

  const applyField = <K extends keyof Game>(key: K, value: Game[K]) =>
    setForm((previous) => {
      const base = previous ?? game;
      return base ? { ...base, [key]: value } : null;
    });

  const steamAppField = useFocusableInput(
    "prop-steam-appid",
    "modal",
    String(form?.steamAppId ?? game?.steamAppId ?? ""),
    (value) => applyField("steamAppId", value ? Number(value) : null),
  );
  const sgdbIdField = useFocusableInput(
    "prop-sgdb-id",
    "modal",
    String(form?.sgdbGameId ?? game?.sgdbGameId ?? ""),
    (value) => applyField("sgdbGameId", value ? Number(value) : null),
  );

  if (!game) {
    return <Modal title="Properties" onClose={onClose}><p className="text-[var(--text-muted)]">Loading…</p></Modal>;
  }

  const current = form ?? game;
  const set = applyField;

  return (
    <Modal title={`Properties - ${game.title}`} onClose={onClose}>
      <div className="flex flex-col gap-[var(--sp-4)]">
        <Field label="Title" value={current.title} onChange={(value) => set("title", value)} />
        {current.launchType === "exe" ? (
          <Field label="Executable" value={current.exePath ?? ""} onChange={(value) => set("exePath", value)} />
        ) : current.launchType === "rom" ? (
          <>
            <div className="flex items-end gap-[var(--sp-2)]">
              <div className="flex-1">
                <Field label="ROM path" value={current.romPath ?? ""} onChange={(value) => set("romPath", value)} />
              </div>
              <FocusableButton
                id="prop-rom-browse"
                group="modal"
                onSelect={() => {
                  void open({
                    multiple: false,
                    filters: [
                      { name: "ROMs", extensions: ROM_PICKER_EXTENSIONS },
                      { name: "All files", extensions: ["*"] },
                    ],
                  }).then((picked) => {
                    if (typeof picked !== "string") return;
                    set("romPath", picked);
                    const detected = systemForPath(picked);
                    if (detected) set("system", detected);
                  });
                }}
                className="mb-[1px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
              >
                Browse…
              </FocusableButton>
            </div>
            <div className="flex items-end gap-[var(--sp-2)]">
              <div className="flex-1">
                <Field label="Emulator path" value={current.emulatorPath ?? ""} onChange={(value) => set("emulatorPath", value)} />
              </div>
              <FocusableButton
                id="prop-emulator-browse"
                group="modal"
                onSelect={() => {
                  void open({
                    multiple: false,
                    filters: [{ name: "Emulator executable", extensions: ["exe"] }],
                  }).then((picked) => {
                    if (typeof picked === "string") set("emulatorPath", picked);
                  });
                }}
                className="mb-[1px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
              >
                Browse…
              </FocusableButton>
            </div>
            <Field label="System" value={current.system ?? ""} onChange={(value) => set("system", value)} />
          </>
        ) : (
          <Field label="Launcher URL" value={current.launchUrl ?? ""} onChange={(value) => set("launchUrl", value)} />
        )}
        <Field label="Arguments" value={current.launchArgs ?? ""} onChange={(value) => set("launchArgs", value)} />
        <Field label="Working folder" value={current.workingDir ?? ""} onChange={(value) => set("workingDir", value)} />
        <div className="flex items-end gap-[var(--sp-2)]">
          <div className="flex-1">
            <Field label="Track process" value={current.trackProcess ?? ""} onChange={(value) => set("trackProcess", value)} />
          </div>
          <FocusableButton
            id="prop-detect"
            group="modal"
            onSelect={() => setDetecting(true)}
            className="mb-[1px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
          >
            Detect…
          </FocusableButton>
        </div>
        {/Fortnite/i.test(current.title) && (
          <p className="-mt-[var(--sp-2)] text-[length:var(--text-xs)] text-[var(--text-muted)]">
            Fortnite tip: launch with FortniteLauncher.exe (Epic) or gamelaunchhelper.exe (Xbox),
            and set Track process to FortniteClient-Win64-Shipping.exe so playtime follows the real
            game process after the boot helper exits. Fortnite runs EasyAntiCheat: Stash Input
            will ask for ban-risk confirmation before it starts.
          </p>
        )}

        <div className="grid grid-cols-2 gap-[var(--sp-3)]">
          <label className="block">
            <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">Steam AppID</span>
            <input
              ref={steamAppField.ref}
              type="number"
              value={current.steamAppId ?? ""}
              onChange={(event) =>
                set("steamAppId", event.target.value ? Number(event.target.value) : null)
              }
              className={`w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)] ${steamAppField.focused ? "focus-ring" : ""}`}
            />
          </label>
          <label className="block">
            <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">SteamGridDB game ID</span>
            <input
              ref={sgdbIdField.ref}
              type="number"
              value={current.sgdbGameId ?? ""}
              onChange={(event) =>
                set("sgdbGameId", event.target.value ? Number(event.target.value) : null)
              }
              className={`w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)] ${sgdbIdField.focused ? "focus-ring" : ""}`}
            />
          </label>
        </div>

        <div className="block">
          <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">News source</span>
          <FocusableButton
            id="prop-news-source"
            group="modal"
            aria-label={`News source: ${current.newsSource}. Activate to change`}
            onSelect={() => {
              const order: Game["newsSource"][] = ["steam", "web", "off"];
              const next = order[(order.indexOf(current.newsSource) + 1) % order.length];
              set("newsSource", next);
            }}
            className="flex w-full items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)]"
          >
            <span className="capitalize">{current.newsSource === "off" ? "Off" : current.newsSource}</span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">›</span>
          </FocusableButton>
        </div>

        <div className="grid grid-cols-2 gap-[var(--sp-3)]">
          <div className="block">
            <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">Status</span>
            <FocusableButton
              id="prop-status"
              group="modal"
              aria-label={`Status: ${current.status}. Activate to change`}
              onSelect={() => {
                const next = STATUSES[(STATUSES.indexOf(current.status) + 1) % STATUSES.length];
                set("status", next);
              }}
              className="flex w-full items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] capitalize"
            >
              <span>{current.status}</span>
              <span aria-hidden="true" className="text-[var(--text-muted)]">›</span>
            </FocusableButton>
          </div>
          <div className="block">
            <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">Your rating</span>
            <FocusableButton
              id="prop-rating"
              group="modal"
              aria-label={`Your rating: ${current.userRating} of 5. Activate to change`}
              onSelect={() => set("userRating", (current.userRating + 1) % 6)}
              className="flex w-full items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)]"
            >
              <span>{current.userRating === 0 ? "Not rated" : "★".repeat(current.userRating)}</span>
              <span aria-hidden="true" className="text-[var(--text-muted)]">›</span>
            </FocusableButton>
          </div>
        </div>

        <div className="block">
          <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">Collections</span>
          <div className="flex flex-wrap items-center gap-[var(--sp-2)]">
            {(collections ?? []).map((collection) => {
              const checked = (collectionSel ?? current.collectionIds).includes(collection.id);
              return (
                <FocusableButton
                  key={collection.id}
                  id={`prop-collection-${collection.id}`}
                  group="modal"
                  aria-pressed={checked}
                  onSelect={() =>
                    setCollectionSel((prev) => {
                      const base = prev ?? current.collectionIds;
                      return checked ? base.filter((id) => id !== collection.id) : [...base, collection.id];
                    })
                  }
                  className={`rounded-[var(--radius-pill)] border px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] ${checked ? "border-[var(--accent)] bg-[var(--accent)] font-semibold text-[var(--accent-ink)]" : "border-[var(--border)] bg-[var(--surface-2)]"}`}
                >
                  {collection.name}
                </FocusableButton>
              );
            })}
            {(collections ?? []).length === 0 && (
              <span className="text-[length:var(--text-sm)] text-[var(--text-muted)]">No collections yet.</span>
            )}
          </div>
          <div className="mt-[var(--sp-2)] flex gap-[var(--sp-2)]">
            <input
              ref={newCollectionField.ref}
              value={newCollection}
              onChange={(event) => setNewCollection(event.target.value)}
              placeholder="New collection name"
              className={`min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)] ${newCollectionField.focused ? "focus-ring" : ""}`}
            />
            <FocusableButton
              id="prop-collection-add"
              group="modal"
              disabled={!newCollection.trim()}
              onSelect={() => {
                const name = newCollection.trim();
                if (!name) return;
                void api.createCollection(name).then((created) => {
                  void queryClient.invalidateQueries({ queryKey: ["collections"] });
                  setCollectionSel((prev) => [...(prev ?? current.collectionIds), created.id]);
                  setNewCollection("");
                });
              }}
              className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
            >
              Create
            </FocusableButton>
          </div>
        </div>

        <Field label="Description" value={current.description ?? ""} onChange={(value) => set("description", value)} />
        <div className="grid grid-cols-2 gap-[var(--sp-3)]">
          <Field label="Developer" value={current.developer ?? ""} onChange={(value) => set("developer", value)} />
          <Field
            label="Release year"
            value={current.releaseYear ? String(current.releaseYear) : ""}
            onChange={(value) => set("releaseYear", value ? Number(value) : null)}
          />
        </div>
        <Field
          label="Tags (comma separated)"
          value={current.tags.join(", ")}
          onChange={(value) => set("tags", value ? value.split(",") : [])}
        />
        <Field label="Notes" value={current.notes ?? ""} onChange={(value) => set("notes", value)} />

        <div className="flex items-end gap-[var(--sp-2)]">
          <div className="flex-1">
            <Field label="Save folder" value={current.savePath ?? ""} onChange={(value) => set("savePath", value)} />
          </div>
          <FocusableButton
            id="prop-save-browse"
            group="modal"
            onSelect={() => {
              void open({ multiple: false, directory: true }).then((picked) => {
                if (typeof picked === "string") set("savePath", picked);
              });
            }}
            className="mb-[1px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
          >
            Browse…
          </FocusableButton>
        </div>
        <p className="-mt-[var(--sp-2)] text-[length:var(--text-xs)] text-[var(--text-muted)]">
          Backed up automatically before launch (Settings → Library) and on demand from the game menu.
        </p>
        <Field
          label="Launch presets (Name = args; …)"
          value={presetsLine ?? presetsToLine(parsePresets(current.launchPresets))}
          onChange={(value) => setPresetsLine(value)}
        />

        <FocusableButton
          id="prop-admin"
          group="modal"
          role="switch"
          aria-checked={current.runAsAdmin}
          onSelect={() => set("runAsAdmin", !current.runAsAdmin)}
          className="flex items-center gap-[var(--sp-2)] text-[length:var(--text-sm)]"
        >
          <span
            aria-hidden="true"
            className={`relative h-6 w-11 shrink-0 rounded-full border border-[var(--border-strong)] ${current.runAsAdmin ? "bg-[var(--accent-bright)]" : "bg-[var(--surface-2)]"}`}
          >
            <span
              className={`absolute top-[3px] h-[18px] w-[18px] rounded-full transition-all ${current.runAsAdmin ? "bg-black" : "bg-white"} ${
                current.runAsAdmin ? "left-[23px]" : "left-[3px]"
              }`}
            />
          </span>
          Run as administrator
        </FocusableButton>

        <div className="flex flex-col gap-[var(--sp-1)] border-t border-[var(--border)] pt-[var(--sp-3)]">
          <FocusableButton
            id="prop-input"
            group="modal"
            role="switch"
            aria-checked={current.inputEnabled}
            onSelect={() => set("inputEnabled", !current.inputEnabled)}
            className="flex items-center gap-[var(--sp-2)] text-[length:var(--text-sm)]"
          >
            <span
              aria-hidden="true"
              className={`relative h-6 w-11 shrink-0 rounded-full border border-[var(--border-strong)] ${current.inputEnabled ? "bg-[var(--accent-bright)]" : "bg-[var(--surface-2)]"}`}
            >
              <span
                className={`absolute top-[3px] h-[18px] w-[18px] rounded-full transition-all ${current.inputEnabled ? "bg-black" : "bg-white"} ${
                  current.inputEnabled ? "left-[23px]" : "left-[3px]"
                }`}
              />
            </span>
            Stash Input (keyboard and mouse as Xbox pad)
          </FocusableButton>
          {current.anticheatDetected && (
            <p className="text-[length:var(--text-xs)] text-[var(--warning)]">
              Anti-cheat detected for this game ({current.anticheatDetail ?? "protected game"}).
              Stash Input still works, but every launch asks you to confirm the ban risk first.
              No detection never proves a game is safe.
            </p>
          )}
          {current.inputEnabled && (
            <>
              <p className="text-[length:var(--text-xs)] text-[var(--warning)]">
                Heads up: online games with anti-cheat may block virtual or simulated input, and can
                ban accounts for it. Only enable this for offline games you trust.
              </p>
              <p className="text-[length:var(--text-xs)] text-[var(--text-muted)]">
                Needs the VIIPER daemon and the usbip-win2 driver (admin install, asked separately,
                never automatic). Ctrl+Alt+F10 turns it off instantly.
              </p>
              <FocusableButton
                id="prop-input-edit"
                group="modal"
                onSelect={() => setEditingInput(true)}
                className="mt-[var(--sp-1)] w-fit rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
              >
                Edit bindings…
              </FocusableButton>
            </>
          )}
        </div>

        {error && <p className="text-[length:var(--text-sm)] text-[var(--danger)]">{error}</p>}

        <div className="flex items-center justify-between border-t border-[var(--border)] pt-[var(--sp-4)]">
          {confirmRemove ? (
            <div className="flex items-center gap-[var(--sp-2)]">
              <span className="text-[length:var(--text-sm)] text-[var(--danger)]">Remove this game?</span>
              <FocusableButton
                id="prop-remove-yes"
                group="modal"
                onSelect={() => remove.mutate()}
                className="rounded-[var(--radius-sm)] bg-[var(--danger)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-white"
              >
                Yes, remove
              </FocusableButton>
              <FocusableButton id="prop-remove-cancel" group="modal" onSelect={() => setConfirmRemove(false)} className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
                Cancel
              </FocusableButton>
            </div>
          ) : (
            <FocusableButton
              id="prop-remove"
              group="modal"
              onSelect={() => setConfirmRemove(true)}
              className="text-[length:var(--text-sm)] text-[var(--danger)]"
            >
              Remove game
            </FocusableButton>
          )}
          <div className="flex gap-[var(--sp-2)]">
            <FocusableButton id="prop-cancel" group="modal" onSelect={onClose} className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)]">
              Cancel
            </FocusableButton>
            <FocusableButton
              id="prop-save"
              group="modal"
              disabled={mutation.isPending}
              onSelect={() => mutation.mutate()}
              className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)] disabled:opacity-50"
            >
              Save
            </FocusableButton>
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

      {editingInput && (
        <InputProfileEditor
          gameId={gameId}
          gameTitle={game.title}
          onClose={() => setEditingInput(false)}
          onSaved={(profile) => set("inputProfile", JSON.stringify(profile))}
        />
      )}
    </Modal>
  );
}
