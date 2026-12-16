import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { FocusableButton } from "./FocusableButton";
import { captureFocus, focusFirstInGroup, restoreFocus } from "../controller/registry";
import { api } from "../lib/api";
import { relativeTime } from "../lib/format";
import { useNewsActions } from "../lib/useNewsActions";
import { useUiStore } from "../store/uiStore";
import type { NewsResponse, Settings } from "../types";

function QamRow({
  id,
  label,
  children,
  onSelect,
}: {
  id: string;
  label: string;
  children?: ReactNode;
  onSelect?: () => void;
}) {
  return (
    <FocusableButton
      id={id}
      group="qam"
      onSelect={onSelect ?? (() => undefined)}
      className="flex w-full items-center justify-between gap-[var(--sp-3)] rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-3)] text-left hover:bg-[var(--surface-2)]"
    >
      <span className="text-[length:var(--text-base)] font-medium">{label}</span>
      {children}
    </FocusableButton>
  );
}

function TogglePill({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`relative h-6 w-11 shrink-0 rounded-full border border-[var(--border-strong)] ${checked ? "bg-[var(--accent-bright)]" : "bg-[var(--surface-2)]"}`}
    >
      <span
        className={`absolute top-[3px] h-[18px] w-[18px] rounded-full transition-all ${checked ? "bg-black" : "bg-white"} ${
          checked ? "left-[23px]" : "left-[3px]"
        }`}
      />
    </span>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h3 className="mt-[var(--sp-5)] mb-[var(--sp-2)] px-[var(--sp-3)] font-[var(--font-label)] text-[length:var(--text-sm)] font-semibold uppercase tracking-[0.16em] text-[var(--text-faint)] first:mt-0">
      {children}
    </h3>
  );
}

/**
 * Quick Access panel: slides in from the right over the current screen
 * (F1, or the avatar button in the header). Shows unread news as
 * notifications and the settings worth reaching without leaving the game
 * library. Stash has no friends service, so there is no friends section —
 * recent activity lives on the Big Art home's Friends tab.
 */
export function QuickAccess() {
  const open = useUiStore((state) => state.qamOpen);
  const setOpen = useUiStore((state) => state.setQamOpen);
  const toasts = useUiStore((state) => state.toasts);
  const queryClient = useQueryClient();
  const newsActions = useNewsActions();

  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
    enabled: open,
  });
  const { data: unreadNews } = useQuery<NewsResponse>({
    queryKey: ["news", null, false, true],
    queryFn: () => api.getNews(null, false, true),
    enabled: open,
  });
  const { data: games } = useQuery({
    queryKey: ["games"],
    queryFn: api.listGames,
    enabled: open,
  });

  const updateSettings = useMutation({
    mutationFn: (patch: Settings) => api.updateSettings(patch),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["settings"] }),
  });

  const [confirmPower, setConfirmPower] = useState<string | null>(null);
  const power = useMutation({
    mutationFn: (action: "sleep" | "restart" | "shutdown" | "cancel_shutdown") =>
      api.systemPower(action),
    onSuccess: () => {
      setConfirmPower(null);
      setOpen(false);
    },
    onError: (cause) =>
      useUiStore.getState().pushToast("error", cause instanceof Error ? cause.message : String(cause)),
  });

  const powerRow = (action: "sleep" | "restart" | "shutdown", label: string) => (
    <QamRow
      key={action}
      id={`qam-power-${action}`}
      label={confirmPower === action ? `Confirm ${label.toLowerCase()}?` : label}
      onSelect={() => {
        if (confirmPower === action) power.mutate(action);
        else setConfirmPower(action);
      }}
    >
      <span className="text-[length:var(--text-xs)] text-[var(--text-muted)]">
        {confirmPower === action ? "Activate again" : ""}
      </span>
    </QamRow>
  );

  useEffect(() => {
    if (!open) return;
    const previous = captureFocus();
    const timer = window.setTimeout(() => focusFirstInGroup("qam"), 0);
    return () => {
      window.clearTimeout(timer);
      restoreFocus(previous);
    };
  }, [open]);

  const titles = new Map((games ?? []).map((game) => [game.id, game.title]));

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.div
            className="absolute inset-0 bg-black/55"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setOpen(false)}
          />
          <motion.aside
            role="dialog"
            data-overlay="qam"
            aria-label="Quick access"
            className="absolute inset-y-0 right-0 flex w-[min(460px,92vw)] flex-col overflow-y-auto border-l border-[var(--border-strong)] bg-[var(--panel)] p-[var(--sp-4)] shadow-[var(--shadow-lg)] backdrop-blur-md"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex items-center justify-between px-[var(--sp-3)]">
              <h2 className="text-display text-[length:var(--text-lg)]">Quick access</h2>
              <FocusableButton
                id="qam-close"
                group="qam"
                aria-label="Close quick access"
                onSelect={() => setOpen(false)}
                className="rounded-[var(--radius-sm)] px-[var(--sp-2)] py-[var(--sp-1)] text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
              >
                ✕
              </FocusableButton>
            </div>

            <nav aria-label="Quick access" className="mt-[var(--sp-3)] flex flex-col">
              <SectionTitle>Notifications</SectionTitle>
              {(unreadNews?.items ?? []).slice(0, 5).map((item) => (
                <QamRow
                  key={item.id}
                  id={`qam-news-${item.id}`}
                  label={item.title}
                  onSelect={() => {
                    setOpen(false);
                    void newsActions.select(item);
                  }}
                >
                  <span className="shrink-0 font-[var(--font-label)] text-[length:var(--text-xs)] text-[var(--text-faint)]">
                    {titles.get(item.gameId) ?? relativeTime(item.publishedAt)}
                  </span>
                </QamRow>
              ))}
              {(unreadNews?.items.length ?? 0) === 0 && (
                <p className="px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
                  No unread news.
                </p>
              )}
              {toasts.map((toast) => (
                <p
                  key={toast.id}
                  className="px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] text-[var(--text-muted)]"
                >
                  {toast.message}
                </p>
              ))}

              <SectionTitle>Quick settings</SectionTitle>
              <QamRow
                id="qam-screensaver"
                label="Screensaver"
                onSelect={() =>
                  updateSettings.mutate({ screensaver: !(settings?.screensaver ?? true) })
                }
              >
                <TogglePill checked={settings?.screensaver !== false} />
              </QamRow>
              <QamRow
                id="qam-sounds"
                label="Interface sounds"
                onSelect={() =>
                  updateSettings.mutate({
                    interfaceSounds: !(settings?.interfaceSounds ?? true),
                  })
                }
              >
                <TogglePill checked={settings?.interfaceSounds !== false} />
              </QamRow>

              <SectionTitle>Power</SectionTitle>
              {powerRow("sleep", "Sleep")}
              {powerRow("restart", "Restart PC")}
              {powerRow("shutdown", "Shut down")}
              {confirmPower === "shutdown" && (
                <QamRow
                  id="qam-power-cancel"
                  label="Cancel shutdown"
                  onSelect={() => power.mutate("cancel_shutdown")}
                />
              )}
              {confirmPower && (
                <QamRow
                  id="qam-power-abort"
                  label="Never mind"
                  onSelect={() => setConfirmPower(null)}
                />
              )}
            </nav>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
