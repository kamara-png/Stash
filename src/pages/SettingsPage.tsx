import { open, save } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { ReactNode } from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { FocusableButton } from "../components/FocusableButton";
import { useFocusableInput } from "../controller/useFocusableInput";
import { api } from "../lib/api";
import { useUiStore } from "../store/uiStore";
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
      <div className="mb-[var(--sp-3)] flex items-center gap-[var(--sp-2)] text-[var(--text-sm)]">
        <span
          className={`h-2 w-2 rounded-full ${
            status?.hasKey ? "bg-[var(--success)]" : "bg-[var(--warning)]"
          }`}
        />
        <span className="text-[var(--text-muted)]">
          {status?.hasKey
            ? `Key stored in ${status.source === "keyring" ? "Windows Credential Manager" : "local settings"}`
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
          className="min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)]"
        />
        <button
          type="button"
          onClick={() => setShow((value) => !value)}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[var(--text-sm)] hover:bg-[var(--surface-hover)]"
        >
          {show ? "Hide" : "Show"}
        </button>
      </div>

      <div className="mt-[var(--sp-3)] flex flex-wrap items-center gap-[var(--sp-2)]">
        <button
          type="button"
          disabled={!status?.hasKey && key.trim() === ""}
          onClick={() => test.mutate()}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[var(--text-sm)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
        >
          Test key
        </button>
        <button
          type="button"
          disabled={key.trim() === ""}
          onClick={() => save.mutate()}
          className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-3)] py-[var(--sp-2)] text-[var(--text-sm)] font-semibold text-white disabled:opacity-40"
        >
          Save key
        </button>
        <button
          type="button"
          onClick={() => void openUrl("https://www.steamgriddb.com/profile/preferences")}
          className="text-[var(--text-sm)] text-[var(--accent)] underline underline-offset-2"
        >
          Get a free API key
        </button>
      </div>

      <div className="mt-[var(--sp-4)] border-t border-[var(--border)] pt-[var(--sp-3)]">
        <button
          type="button"
          disabled={!status?.hasKey || fixMissing.isPending}
          onClick={() => fixMissing.mutate()}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[var(--text-sm)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
        >
          {fixMissing.isPending ? "Queueing…" : "Fix missing artwork"}
        </button>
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
        <div className="text-[var(--text-base)] font-medium">{label}</div>
        {description && (
          <div className="text-[var(--text-sm)] text-[var(--text-muted)]">{description}</div>
        )}
      </div>
      <FocusableButton
        id={`setting-${label}`}
        group="settings"
        onSelect={() => onChange(!checked)}
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
          checked ? "bg-[var(--accent)]" : "bg-[var(--surface-2)]"
        }`}
      >
        <span
          className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white transition-all ${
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
  return (
    <label className="flex items-center justify-between gap-[var(--sp-6)] border-b border-[var(--border)] py-[var(--sp-3)] last:border-0">
      <span className="text-[var(--text-base)] font-medium">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] text-[var(--text-sm)] outline-none focus:border-[var(--accent)]"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-[var(--sp-6)] rounded-[var(--radius-card)] bg-[var(--surface-1)] p-[var(--sp-5)]">
      <h2 className="text-display mb-[var(--sp-3)] text-[var(--text-lg)]">{title}</h2>
      {children}
    </section>
  );
}

export function SettingsPage() {
  const queryClient = useQueryClient();
  const { data: settings } = useQuery({
    queryKey: settingsKey,
    queryFn: () => api.getSettings(),
  });

  const mutation = useMutation({
    mutationFn: (patch: Settings) => api.updateSettings(patch),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: settingsKey }),
  });

  const update = (key: string, value: string | number | boolean) => {
    mutation.mutate({ [key]: value });
  };

  const bool = (key: string, fallback = false) => Boolean(settings?.[key] ?? fallback);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-display mb-[var(--sp-6)] text-[var(--text-2xl)]">Settings</h1>

      <Section title="SteamGridDB">
        <p className="mb-[var(--sp-3)] text-[var(--text-sm)] text-[var(--text-muted)]">
          Stash uses your own free SteamGridDB key to fetch artwork. The key is
          stored securely on this PC and is never included in exports.
        </p>
        <SgdbKeySection />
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

      <Section title="Controller">
        <Toggle
          label="Big Picture when a controller connects"
          checked={bool("bigPictureOnController")}
          onChange={(value) => update("bigPictureOnController", value)}
        />
        <Toggle
          label="Vibration"
          checked={bool("vibration", true)}
          onChange={(value) => update("vibration", value)}
        />
        <SelectRow
          label="Button glyphs"
          value={String(settings?.buttonGlyphs ?? "auto")}
          options={[
            { value: "auto", label: "Auto" },
            { value: "xbox", label: "Xbox" },
            { value: "playstation", label: "PlayStation" },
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
          ]}
          onChange={(value) => update("defaultSort", value)}
        />
        <Toggle
          label="Show hidden games in the library"
          checked={bool("showHidden")}
          onChange={(value) => update("showHidden", value)}
        />
      </Section>

      <DataSection />
      <AboutSection />
    </div>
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

  const item =
    "rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[var(--text-sm)] hover:bg-[var(--surface-hover)]";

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
      </div>
      <p className="mt-[var(--sp-3)] text-[var(--text-xs)] text-[var(--text-muted)]">
        Exports contain your games, sessions and settings, never your API key.
        Importing merges into the current library and skips duplicates.
      </p>
    </Section>
  );
}

function AboutSection() {
  const { data: version } = useQuery({
    queryKey: ["appVersion"],
    queryFn: api.getAppVersion,
  });

  return (
    <Section title="About">
      <p className="text-[var(--text-base)]">Stash {version ?? ""}</p>
      <p className="mt-[var(--sp-1)] text-[var(--text-sm)] text-[var(--text-muted)]">
        A fast, controller-friendly game launcher for Windows. Made by Ckay.
      </p>
    </Section>
  );
}
