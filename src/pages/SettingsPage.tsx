import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { invoke } from "../lib/invoke";
import type { Settings } from "../types";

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
        <p className="text-[var(--text-sm)] text-[var(--text-muted)]">
          Add your own API key to fetch artwork. Key setup arrives with the artwork build.
        </p>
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
