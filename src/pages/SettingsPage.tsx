import { open, save } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { ReactNode } from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { FocusableButton } from "../components/FocusableButton";
import { useFocusableInput } from "../controller/useFocusableInput";
import { api } from "../lib/api";
import { useUiStore } from "../store/uiStore";
import { useUpdateStore } from "../lib/updater";
import type { Settings } from "../types";

function SgdbKeySection() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);
  const keyField = useFocusableInput("settings-sgdb-key", "settings", key, setKey);

  const { data: status } = useQuery({
    queryKey: ["sgdbKeyStatus"],
    queryFn: api.sgdbKeyStatus,
  });

  const test = useMutation({
    mutationFn: () => api.testSgdbKey(key.trim() || undefined),
    onSuccess: (valid) =>
      pushToast(
        valid ? "success" : "error",
        valid ? "The SteamGridDB key works." : "SteamGridDB rejected this key.",
      ),
    onError: (cause) =>
      pushToast("error", cause instanceof Error ? cause.message : String(cause)),
  });

  const save = useMutation({
    mutationFn: () => api.setSgdbKey(key),
    onSuccess: (source) => {
      setKey("");
      void queryClient.invalidateQueries({ queryKey: ["sgdbKeyStatus"] });
      pushToast(
        "success",
        source === "keyring"
          ? "Key saved in Windows Credential Manager."
          : "Key saved (Credential Manager was unavailable).",
      );
    },
    onError: (cause) =>
      pushToast("error", cause instanceof Error ? cause.message : String(cause)),
  });

  const fixMissing = useMutation({
    mutationFn: () => api.fixMissingArtwork(),
    onSuccess: (count) =>
      pushToast("info", `Queued artwork for ${count} game${count === 1 ? "" : "s"}.`),
    onError: (cause) =>
      pushToast("error", cause instanceof Error ? cause.message : String(cause)),
  });

  return (
    <>
      <div className="mb-[var(--sp-3)] flex items-center gap-[var(--sp-2)] text-[length:var(--text-sm)]">
        <span
          className={`h-2 w-2 rounded-full ${
            status?.hasKey ? "bg-[var(--success)]" : "bg-[var(--warning)]"
          }`}
        />
        <span className="text-[var(--text-muted)]">
          {status?.hasKey
            ? status.source === "bundled"
              ? "Bundled key active. Artwork works out of the box, and adding your own key overrides it."
              : `Key stored in ${status.source === "keyring" ? "Windows Credential Manager" : "local settings"}`
            : "No key yet. Artwork will use placeholders."}
        </span>
      </div>

      <div className="flex gap-[var(--sp-2)]">
        <input
          ref={keyField.ref}
          type={show ? "text" : "password"}
          value={key}
          onChange={(event) => setKey(event.target.value)}
          placeholder={status?.hasKey ? "Paste a new key to replace the saved one" : "Paste your SteamGridDB API key"}
          autoComplete="off"
          spellCheck={false}
          className={`min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)] ${keyField.focused ? "focus-ring" : ""}`}
        />
        <FocusableButton
          id="sgdb-show-key"
          group="settings"
          aria-expanded={show}
          onSelect={() => setShow((value) => !value)}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
        >
          {show ? "Hide" : "Show"}
        </FocusableButton>
      </div>

      <div className="mt-[var(--sp-3)] flex flex-wrap items-center gap-[var(--sp-2)]">
        <FocusableButton
          id="sgdb-test-key"
          group="settings"
          disabled={!status?.hasKey && key.trim() === ""}
          onSelect={() => test.mutate()}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
        >
          Test key
        </FocusableButton>
        <FocusableButton
          id="sgdb-save-key"
          group="settings"
          disabled={key.trim() === ""}
          onSelect={() => save.mutate()}
          className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)] disabled:opacity-40"
        >
          Save key
        </FocusableButton>
        <FocusableButton
          id="sgdb-get-key"
          group="settings"
          onSelect={() => void openUrl("https://www.steamgriddb.com/profile/preferences")}
          className="text-[length:var(--text-sm)] text-[var(--accent)]"
        >
          Get a free API key
        </FocusableButton>
      </div>

      <div className="mt-[var(--sp-4)] border-t border-[var(--border)] pt-[var(--sp-3)]">
        <FocusableButton
          id="sgdb-fix-missing"
          group="settings"
          disabled={!status?.hasKey || fixMissing.isPending}
          onSelect={() => fixMissing.mutate()}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
        >
          {fixMissing.isPending ? "Queueing…" : "Fix missing artwork"}
        </FocusableButton>
      </div>
    </>
  );
}

const settingsKey = ["settings"] as const;

function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-[var(--sp-6)] border-b border-[var(--border)] py-[var(--sp-3)] last:border-0">
      <div>
        <div className="text-[length:var(--text-base)] font-medium">{label}</div>
        {description && (
          <div className="text-[length:var(--text-sm)] text-[var(--text-muted)]">{description}</div>
        )}
      </div>
      <FocusableButton
        id={`setting-${label}`}
        group="settings"
        onSelect={() => onChange(!checked)}
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`relative h-6 w-11 shrink-0 rounded-full border border-[var(--border-strong)] transition-colors ${
          checked ? "bg-[var(--accent-bright)]" : "bg-[var(--surface-2)]"
        }`}
      >
        <span
          className={`absolute top-[3px] h-[18px] w-[18px] rounded-full transition-all ${checked ? "bg-black" : "bg-white"} ${
            checked ? "left-[23px]" : "left-[3px]"
          }`}
        />
      </FocusableButton>
    </div>
  );
}

function SelectRow({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  // A cycle button instead of a native <select>: fully operable with
  // keyboard/controller (selecting it advances to the next option).
  const current = options.find((option) => option.value === value) ?? options[0];
  const cycle = () => {
    const index = options.findIndex((option) => option.value === current?.value);
    const next = options[(index + 1) % options.length];
    if (next) onChange(next.value);
  };
  return (
    <div className="flex items-center justify-between gap-[var(--sp-6)] border-b border-[var(--border)] py-[var(--sp-3)] last:border-0">
      <span className="text-[length:var(--text-base)] font-medium">{label}</span>
      <FocusableButton
        id={`setting-select-${label}`}
        group="settings"
        onSelect={cycle}
        aria-label={`${label}: ${current?.label ?? value}. Activate to change`}
        className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)]"
      >
        {current?.label ?? value} ›
      </FocusableButton>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-[var(--sp-8)]">
      <h2 className="mb-[var(--sp-2)] border-b border-[var(--border-strong)] pb-[var(--sp-2)] text-[length:var(--text-base)] font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function SettingsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: settings } = useQuery({
    queryKey: settingsKey,
    queryFn: () => api.getSettings(),
  });

  const pushToast = useUiStore((state) => state.pushToast);
  const mutation = useMutation({
    mutationFn: (patch: Settings) => api.updateSettings(patch),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: settingsKey }),
    onError: (cause) =>
      pushToast("error", cause instanceof Error ? cause.message : String(cause)),
  });

  const update = (key: string, value: string | number | boolean) => {
    mutation.mutate({ [key]: value });
  };

  const bool = (key: string, fallback = false) => Boolean(settings?.[key] ?? fallback);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-[var(--sp-6)] text-[length:var(--text-2xl)] font-semibold">Settings</h1>

      <Section title="Home">
        <Toggle
          label="Screensaver in Big Picture"
          description="After 90 seconds idle in Big Picture, cycle artwork from your recent games. Any input dismisses it."
          checked={bool("screensaver", true)}
          onChange={(value) => update("screensaver", value)}
        />
      </Section>

      <Section title="Launching">
        <SelectRow
          label="When a game starts"
          value={String(settings?.windowOnLaunch ?? "minimizeToTray")}
          options={[
            { value: "minimizeToTray", label: "Minimize to tray" },
            { value: "minimize", label: "Minimize" },
            { value: "doNothing", label: "Do nothing" },
          ]}
          onChange={(value) => update("windowOnLaunch", value)}
        />
        <Toggle
          label="Restore Stash when a game closes"
          checked={bool("restoreOnGameClose", true)}
          onChange={(value) => update("restoreOnGameClose", value)}
        />
        <Toggle
          label="Track games launched outside Stash"
          checked={bool("trackOutsideLaunches")}
          onChange={(value) => update("trackOutsideLaunches", value)}
        />
      </Section>

      <RuntimesSection />

      <Section title="Controller">
        <Toggle
          label="Vibration"
          checked={bool("vibration", true)}
          onChange={(value) => update("vibration", value)}
        />
        <Toggle
          label="Interface sounds"
          description="Soft clicks while navigating with a controller or keyboard."
          checked={bool("interfaceSounds", true)}
          onChange={(value) => update("interfaceSounds", value)}
        />
        <div className="flex items-center justify-between gap-[var(--sp-6)] border-b border-[var(--border)] py-[var(--sp-3)]">
          <div>
            <div className="text-[length:var(--text-base)] font-medium">Controller layouts</div>
            <div className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
              What every button does on Xbox, PlayStation, generic pads and keyboard.
            </div>
          </div>
          <FocusableButton
            id="settings-controls"
            group="settings"
            onSelect={() => navigate("/controls")}
            className="shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
          >
            View layouts
          </FocusableButton>
        </div>
        <SelectRow
          label="Button glyphs"
          value={String(settings?.buttonGlyphs ?? "auto")}
          options={[
            { value: "auto", label: "Auto" },
            { value: "xbox", label: "Xbox" },
            { value: "playstation", label: "PlayStation" },
            { value: "generic", label: "Generic" },
          ]}
          onChange={(value) => update("buttonGlyphs", value)}
        />
      </Section>

      <Section title="Startup">
        <Toggle
          label="Start with Windows"
          checked={bool("startWithWindows")}
          onChange={(value) => update("startWithWindows", value)}
        />
        <Toggle
          label="Close button hides to tray"
          checked={bool("closeHidesToTray", true)}
          onChange={(value) => update("closeHidesToTray", value)}
        />
        <Toggle
          label="Start minimized to tray"
          checked={bool("startMinimized")}
          onChange={(value) => update("startMinimized", value)}
        />
      </Section>

      <Section title="News">
        <Toggle
          label="Show game news"
          checked={bool("newsEnabled", true)}
          onChange={(value) => update("newsEnabled", value)}
        />
        <Toggle
          label="Official news only"
          checked={bool("newsOfficialOnly", true)}
          onChange={(value) => update("newsOfficialOnly", value)}
        />
        <SelectRow
          label="Refresh interval"
          value={String(settings?.newsRefreshMinutes ?? 360)}
          options={[
            { value: "60", label: "Every hour" },
            { value: "360", label: "Every 6 hours" },
            { value: "720", label: "Every 12 hours" },
            { value: "1440", label: "Every day" },
          ]}
          onChange={(value) => update("newsRefreshMinutes", Number(value))}
        />
      </Section>

      <Section title="Library">
        <SelectRow
          label="Default sort"
          value={String(settings?.defaultSort ?? "recent")}
          options={[
            { value: "recent", label: "Recently played" },
            { value: "az", label: "A to Z" },
            { value: "played", label: "Most played" },
            { value: "added", label: "Recently added" },
            { value: "rating", label: "Highest rated" },
          ]}
          onChange={(value) => update("defaultSort", value)}
        />
        <Toggle
          label="Show hidden games in the library"
          checked={bool("showHidden")}
          onChange={(value) => update("showHidden", value)}
        />
        <Toggle
          label="Back up saves before launching"
          description="For games with a save folder set in Properties, Stash snapshots it before each launch (keeps the last 10)."
          checked={bool("saveBackups", true)}
          onChange={(value) => update("saveBackups", value)}
        />
      </Section>

      <HealthSection />
      <SteamSection />
      <DataSection />
      <Section title="SteamGridDB">
        <p className="mb-[var(--sp-3)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
          Artwork fetches with a bundled SteamGridDB key, so no setup is
          needed. Add your own free key and Stash will use that instead; it is
          stored securely on this PC and is never included in exports.
        </p>
        <SgdbKeySection />
      </Section>

      <AboutSection />
    </div>
  );
}

function RuntimesSection() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const { data: status } = useQuery({
    queryKey: ["runtimeStatus"],
    queryFn: api.runtimeStatus,
  });
  const install = useMutation({
    mutationFn: api.installRuntime,
    onSuccess: (_data, kind) => {
      void queryClient.invalidateQueries({ queryKey: ["runtimeStatus"] });
      pushToast(
        "success",
        kind === "directx"
          ? "Legacy DirectX runtime installed."
          : "Visual C++ runtime installed.",
      );
    },
    onError: (cause) =>
      pushToast("error", cause instanceof Error ? cause.message : String(cause)),
  });

  const rows = [
    {
      kind: "directx" as const,
      label: "Legacy DirectX runtime",
      detail: "The June 2010 side-by-side components older games use. Windows itself already includes DirectX 11/12; this adds the legacy pieces. Installing downloads them from Microsoft, so it needs the internet.",
      installed: status?.directxLegacy ?? false,
      bundled: status?.directxBundled ?? false,
    },
    {
      kind: "vcX64" as const,
      label: "Visual C++ runtime (64-bit)",
      detail: "Microsoft Visual C++ Redistributable 2015–2022 (x64), bundled with Stash — installs offline.",
      installed: status?.vcX64 ?? false,
      bundled: status?.vcX64Bundled ?? false,
    },
    {
      kind: "vcX86" as const,
      label: "Visual C++ runtime (32-bit)",
      detail: "Microsoft Visual C++ Redistributable 2015–2022 (x86), bundled with Stash — installs offline. Some older games need the 32-bit one.",
      installed: status?.vcX86 ?? false,
      bundled: status?.vcX86Bundled ?? false,
    },
  ];

  return (
    <Section title="Game runtimes">
      <p className="mb-[var(--sp-3)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
        Pieces some games need to start. If one is missing, install it here —
        Stash bundles Microsoft&apos;s official installers and only runs one
        when you click, behind the usual Windows administrator prompt. GPU
        drivers aren&apos;t included: keep those up to date through Windows
        Update or your graphics app (NVIDIA, AMD, Intel).
      </p>
      {rows.map((row) => (
        <div
          key={row.kind}
          className="flex items-center justify-between gap-[var(--sp-6)] border-b border-[var(--border)] py-[var(--sp-3)] last:border-0"
        >
          <div>
            <div className="text-[length:var(--text-base)] font-medium">{row.label}</div>
            <div className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
              {row.detail}
            </div>
            <div
              className={`mt-[var(--sp-1)] text-[length:var(--text-sm)] ${
                row.installed ? "text-[var(--success)]" : "text-[var(--warning)]"
              }`}
            >
              {status === undefined
                ? "Checking…"
                : row.installed
                  ? "Installed."
                  : row.bundled
                    ? "Not installed on this PC yet."
                    : "Not installed, and this build didn't bundle the installer — reinstall Stash to restore it."}
            </div>
          </div>
          {!row.installed && (
            <FocusableButton
              id={`runtime-install-${row.kind}`}
              group="settings"
              disabled={!row.bundled || install.isPending}
              onSelect={() => install.mutate(row.kind)}
              className="shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
            >
              {install.isPending && install.variables === row.kind
                ? "Installing…"
                : "Install (administrator)"}
            </FocusableButton>
          )}
        </div>
      ))}
    </Section>
  );
}

function HealthSection() {
  const pushToast = useUiStore((state) => state.pushToast);
  const openProperties = useUiStore((state) => state.openProperties);
  const [result, setResult] = useState<Awaited<ReturnType<typeof api.libraryHealth>> | null>(null);
  const [busy, setBusy] = useState(false);

  const check = async () => {
    setBusy(true);
    try {
      setResult(await api.libraryHealth());
    } catch (cause) {
      pushToast("error", cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const itemBtn =
    "rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]";

  const renderList = (title: string, items: { id: string; title: string; detail: string }[], action?: string) =>
    items.length > 0 ? (
      <div className="mt-[var(--sp-3)]">
        <p className="mb-[var(--sp-1)] text-[length:var(--text-sm)] font-medium">
          {title} ({items.length})
        </p>
        <div className="flex flex-col">
          {items.slice(0, 8).map((entry) => (
            <FocusableButton
              key={entry.id}
              id={`health-${title}-${entry.id}`}
              group="settings"
              onSelect={() => openProperties(entry.id)}
              className="flex items-center justify-between gap-[var(--sp-3)] rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-left text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
            >
              <span className="truncate">
                {entry.title}
                <span className="text-[var(--text-muted)]">, {entry.detail}</span>
              </span>
              {action && <span className="shrink-0 text-[var(--accent)]">{action}</span>}
            </FocusableButton>
          ))}
          {items.length > 8 && (
            <p className="px-[var(--sp-3)] text-[length:var(--text-xs)] text-[var(--text-muted)]">
              …and {items.length - 8} more. Open one to fix it in Properties.
            </p>
          )}
        </div>
      </div>
    ) : null;

  return (
    <Section title="Library health">
      <p className="mb-[var(--sp-3)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
        Finds games whose executable has moved, games with no artwork, games never
        played, and duplicate launch targets. Activate an entry to open it in Properties.
      </p>
      <FocusableButton id="health-check" group="settings" disabled={busy} onSelect={() => void check()} className={`${itemBtn} disabled:opacity-40`}>
        {busy ? "Checking…" : "Check library health"}
      </FocusableButton>
      {result && (
        <>
          {result.missing.length === 0 &&
          result.missingArtwork.length === 0 &&
          result.duplicates.length === 0 &&
          result.neverPlayed.length === 0 ? (
            <p className="mt-[var(--sp-3)] text-[length:var(--text-sm)] text-[var(--success)]">
              Everything looks healthy.
            </p>
          ) : (
            <>
              {renderList("Missing executable", result.missing, "Relink ›")}
              {renderList("Missing artwork", result.missingArtwork)}
              {renderList("Never played", result.neverPlayed)}
              {result.duplicates.length > 0 && (
                <div className="mt-[var(--sp-3)]">
                  <p className="mb-[var(--sp-1)] text-[length:var(--text-sm)] font-medium">
                    Duplicates ({result.duplicates.length})
                  </p>
                  <div className="flex flex-col">
                    {result.duplicates.slice(0, 8).map((group) => (
                      <FocusableButton
                        key={group.title}
                        id={`health-dupe-${group.title}`}
                        group="settings"
                        onSelect={() => group.ids[0] && openProperties(group.ids[0])}
                        className="flex items-center justify-between gap-[var(--sp-3)] rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-left text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
                      >
                        <span className="truncate">
                          {group.title}
                          <span className="text-[var(--text-muted)]">, {group.detail}</span>
                        </span>
                      </FocusableButton>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </Section>
  );
}

function SteamSection() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const [key, setKey] = useState("");
  const keyField = useFocusableInput("settings-steam-key", "settings", key, setKey);
  const { data: status } = useQuery({ queryKey: ["steamKeyStatus"], queryFn: api.steamKeyStatus });
  const { data: settings } = useQuery({ queryKey: settingsKey, queryFn: api.getSettings });
  const [steamId, setSteamId] = useState<string | null>(null);
  const idField = useFocusableInput(
    "settings-steam-id",
    "settings",
    steamId ?? String(settings?.steamId64 ?? ""),
    (value) => setSteamId(value),
  );

  const saveKey = useMutation({
    mutationFn: () => api.setSteamKey(key.trim()),
    onSuccess: () => {
      setKey("");
      void queryClient.invalidateQueries({ queryKey: ["steamKeyStatus"] });
      void queryClient.invalidateQueries({ queryKey: ["achievements"] });
      pushToast("success", "Steam API key saved.");
    },
    onError: (cause) => pushToast("error", cause instanceof Error ? cause.message : String(cause)),
  });
  const saveId = useMutation({
    mutationFn: () => api.updateSettings({ steamId64: (steamId ?? String(settings?.steamId64 ?? "")).trim() }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: settingsKey });
      void queryClient.invalidateQueries({ queryKey: ["achievements"] });
      pushToast("success", "SteamID saved.");
    },
    onError: (cause) => pushToast("error", cause instanceof Error ? cause.message : String(cause)),
  });

  const itemBtn =
    "rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]";

  return (
    <Section title="Steam achievements (optional)">
      <p className="mb-[var(--sp-3)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
        Add your own Steam Web API key and SteamID64 to see real achievement progress
        on Steam games. Both stay on this PC; your profile achievements must be public.
      </p>
      <div className="mb-[var(--sp-3)] flex items-center gap-[var(--sp-2)] text-[length:var(--text-sm)]">
        <span className={`h-2 w-2 rounded-full ${status?.hasKey ? "bg-[var(--success)]" : "bg-[var(--warning)]"}`} />
        <span className="text-[var(--text-muted)]">
          {status?.hasKey ? "Steam key saved." : "No Steam key yet, achievements stay hidden."}
        </span>
      </div>
      <label className="mb-[var(--sp-3)] block">
        <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">SteamID64</span>
        <div className="flex gap-[var(--sp-2)]">
          <input
            ref={idField.ref}
            value={steamId ?? String(settings?.steamId64 ?? "")}
            onChange={(event) => setSteamId(event.target.value)}
            placeholder="7656119…"
            autoComplete="off"
            spellCheck={false}
            className={`min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)] ${idField.focused ? "focus-ring" : ""}`}
          />
          <FocusableButton id="steam-save-id" group="settings" disabled={saveId.isPending} onSelect={() => saveId.mutate()} className={`${itemBtn} disabled:opacity-40`}>
            Save ID
          </FocusableButton>
        </div>
      </label>
      <label className="block">
        <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">Steam Web API key</span>
        <div className="flex gap-[var(--sp-2)]">
          <input
            ref={keyField.ref}
            type="password"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder={status?.hasKey ? "Paste a new key to replace the saved one" : "Paste your Steam Web API key"}
            autoComplete="off"
            spellCheck={false}
            className={`min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)] ${keyField.focused ? "focus-ring" : ""}`}
          />
          <FocusableButton id="steam-save-key" group="settings" disabled={!key.trim() || saveKey.isPending} onSelect={() => saveKey.mutate()} className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)] disabled:opacity-40">
            Save key
          </FocusableButton>
        </div>
      </label>
    </Section>
  );
}

function DataSection() {
  const pushToast = useUiStore((state) => state.pushToast);
  const queryClient = useQueryClient();

  const run = async (task: () => Promise<string>) => {
    try {
      pushToast("info", await task());
    } catch (cause) {
      pushToast("error", cause instanceof Error ? cause.message : String(cause));
    }
  };

  const exportLibrary = () =>
    run(async () => {
      const path = await save({
        defaultPath: "stash-library.json",
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!path) return "Export cancelled.";
      const count = await api.exportLibrary(path);
      return `Exported ${count} game${count === 1 ? "" : "s"}.`;
    });

  const importLibrary = () =>
    run(async () => {
      const path = await open({
        multiple: false,
        filters: [{ name: "Stash export", extensions: ["json"] }],
      });
      if (typeof path !== "string") return "Import cancelled.";
      const count = await api.importLibrary(path);
      void queryClient.invalidateQueries();
      return `Imported ${count} game${count === 1 ? "" : "s"}.`;
    });

  const clearNews = () =>
    run(async () => {
      await api.clearNewsCache();
      void queryClient.invalidateQueries({ queryKey: ["news"] });
      return "News cache cleared.";
    });

  const exportBundle = () =>
    run(async () => {
      const picked = await open({ multiple: false, directory: true });
      if (typeof picked !== "string") return "Backup cancelled.";
      const count = await api.exportBundle(picked);
      return `Full backup created in ${picked} (${count} games, artwork included).`;
    });

  const importBundle = () =>
    run(async () => {
      const picked = await open({ multiple: false, directory: true });
      if (typeof picked !== "string") return "Restore cancelled.";
      const count = await api.importBundle(picked);
      void queryClient.invalidateQueries();
      return `Restored ${count} game${count === 1 ? "" : "s"} from the backup in ${picked}.`;
    });

  const item =
    "rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]";

  return (
    <Section title="Data">
      <div className="flex flex-wrap gap-[var(--sp-2)]">
        <FocusableButton
          id="data-folder"
          group="settings"
          onSelect={() => void run(async () => { await api.openDataFolder(); return "Opened the data folder."; })}
          className={item}
        >
          Open data folder
        </FocusableButton>
        <FocusableButton
          id="data-logs"
          group="settings"
          onSelect={() => void run(async () => { await api.openLogsFolder(); return "Opened the logs folder."; })}
          className={item}
        >
          Open logs folder
        </FocusableButton>
        <FocusableButton id="data-export" group="settings" onSelect={() => void exportLibrary()} className={item}>
          Export library…
        </FocusableButton>
        <FocusableButton id="data-import" group="settings" onSelect={() => void importLibrary()} className={item}>
          Import library…
        </FocusableButton>
        <FocusableButton id="data-clear-news" group="settings" onSelect={() => void clearNews()} className={item}>
          Clear news cache
        </FocusableButton>
        <FocusableButton id="data-export-bundle" group="settings" onSelect={() => void exportBundle()} className={item}>
          Create full backup…
        </FocusableButton>
        <FocusableButton id="data-import-bundle" group="settings" onSelect={() => void importBundle()} className={item}>
          Restore full backup…
        </FocusableButton>
      </div>
      <p className="mt-[var(--sp-3)] text-[length:var(--text-xs)] text-[var(--text-muted)]">
        Exports contain your games, sessions and settings, never your API key.
        Importing merges into the current library and skips duplicates. A full
        backup also includes artwork, screenshots and a database snapshot.
      </p>
    </Section>
  );
}

function UpdateButton() {
  const state = useUpdateStore((s) => s.status);
  const version = useUpdateStore((s) => s.version);
  const progress = useUpdateStore((s) => s.progress);
  const error = useUpdateStore((s) => s.error);
  const checkForUpdates = useUpdateStore((s) => s.checkForUpdates);
  const installUpdate = useUpdateStore((s) => s.installUpdate);
  const available = state === "available" || state === "installing";

  const label =
    state === "checking"
      ? "Checking…"
      : state === "installing"
        ? `Installing… ${Math.round(progress * 100)}%`
        : "Check for updates";

  return (
    <div className="mt-[var(--sp-3)]">
      <div className="flex flex-wrap items-center gap-[var(--sp-2)]">
        <FocusableButton
          id="about-check-updates"
          group="settings"
          disabled={state === "checking" || state === "installing"}
          onSelect={() => void checkForUpdates()}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
        >
          {label}
        </FocusableButton>
        {available && (
          <>
            <FocusableButton
              id="about-install-update"
              group="settings"
              disabled={state === "installing"}
              onSelect={() => void installUpdate("restart")}
              className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)] disabled:opacity-50"
            >
              Install {version} and restart
            </FocusableButton>
            <FocusableButton
              id="about-install-update-close"
              group="settings"
              disabled={state === "installing"}
              onSelect={() => void installUpdate("close")}
              className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
            >
              Install {version} and close
            </FocusableButton>
          </>
        )}
        {state === "uptodate" && (
          <span className="text-[length:var(--text-sm)] text-[var(--success)]">
            You&apos;re up to date.
          </span>
        )}
      </div>
      {state === "installing" && (
        <div className="mt-[var(--sp-2)] h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-[var(--surface-2)]">
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-[width]"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
      )}
      {error && (
        <p className="mt-[var(--sp-2)] text-[length:var(--text-sm)] text-[var(--danger)]">
          Couldn&apos;t check for updates: {error}
        </p>
      )}
    </div>
  );
}

function AboutSection() {
  const { data: version } = useQuery({
    queryKey: ["appVersion"],
    queryFn: api.getAppVersion,
  });

  return (
    <Section title="About">
      <p className="text-[length:var(--text-base)]">Stash {version ?? "0.4.6"}</p>
      <p className="mt-[var(--sp-1)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
        A fast, controller-friendly game launcher for Windows with inspiration taken from mainly Steam and Heroic. Made by Calvin Kamara.
      </p>
      <UpdateButton />
    </Section>
  );
}
