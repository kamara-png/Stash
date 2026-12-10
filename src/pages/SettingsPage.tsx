import { openUrl } from "@tauri-apps/plugin-opener";
import type { ReactNode } from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "../lib/api";
import { invoke } from "../lib/invoke";
import { useUiStore } from "../store/uiStore";
import type { Settings } from "../types";

function SgdbKeySection() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);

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
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
          checked ? "bg-[var(--accent)]" : "bg-[var(--surface-2)]"
        }`}
      >
        <span
          className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white transition-all ${
            checked ? "left-[23px]" : "left-[3px]"
          }`}
        />
      </button>
    </div>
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
    queryFn: () => invoke<Settings>("get_settings"),
  });

  const mutation = useMutation({
    mutationFn: (patch: Settings) => invoke<void>("update_settings", { patch }),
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

      <Section title="Startup">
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
      </Section>
    </div>
  );
}
