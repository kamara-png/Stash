import { getCurrentWindow } from "@tauri-apps/api/window";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { FocusableButton } from "../components/FocusableButton";
import { BellIcon, MagnifierIcon, WifiIcon } from "../components/icons";
import { api } from "../lib/api";
import { useUpdateStore } from "../lib/updater";
import { useUiStore } from "../store/uiStore";

const appWindow = getCurrentWindow();

/** Tauri rejections arrive as `{ message }` objects, not Error instances. */
function errorText(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (
    typeof cause === "object" &&
    cause !== null &&
    "message" in cause &&
    typeof (cause as { message: unknown }).message === "string"
  ) {
    return (cause as { message: string }).message;
  }
  return String(cause);
}

function Icon({ name }: { name: "min" | "max" | "restore" | "close" }) {
  const paths = {
    min: <path d="M4 12h16" />,
    max: <rect x="5" y="5" width="14" height="14" rx="1.5" />,
    restore: (
      <>
        <rect x="4" y="7" width="12" height="12" rx="1.5" />
        <path d="M8 7V5a1.5 1.5 0 0 1 1.5-1.5H18A1.5 1.5 0 0 1 19.5 5V14" />
      </>
    ),
    close: (
      <>
        <path d="M5 5l14 14" />
        <path d="M19 5L5 19" />
      </>
    ),
  };
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

/**
 * Steam-style status cluster at the top-right: notifications (bell, with an
 * unread-news badge), Wi-Fi and the clock. The bell opens News; Wi-Fi opens
 * a menu with connection status, nearby networks, password reveal, forget,
 * radio on/off and settings shortcuts; the clock opens a menu with the full
 * date, a persisted 12/24-hour toggle, and settings shortcuts.
 */
function StatusCluster() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const [now, setNow] = useState(() => new Date());
  const wifiOpen = useUiStore((state) => state.wifiMenuOpen);
  const setWifiOpen = useUiStore((state) => state.setWifiMenuOpen);
  const clockOpen = useUiStore((state) => state.clockMenuOpen);
  const setClockOpen = useUiStore((state) => state.setClockMenuOpen);
  const [showPassword, setShowPassword] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const bellOpen = useUiStore((state) => state.bellMenuOpen);
  const setBellOpen = useUiStore((state) => state.setBellMenuOpen);

  // Badge counts unread news *items* (the same list Quick Access shows).
  const { data: unreadNews } = useQuery({
    queryKey: ["news", null, false, true],
    queryFn: () => api.getNews(null, false, true),
  });
  const unreadNewsCount = unreadNews?.items.length ?? 0;
  // An unseen update is a notification too: it bumps the bell badge and
  // appears as its own entry below.
  const updateVersion = useUpdateStore((state) => state.version);
  const updateUnread = useUpdateStore((state) => state.hasUnreadUpdate());
  const markUpdateRead = useUpdateStore((state) => state.markUpdateRead);
  const setUpdatePromptOpen = useUpdateStore((state) => state.setPromptOpen);
  const unread = unreadNewsCount + (updateUnread ? 1 : 0);

  const markAllRead = useMutation({
    mutationFn: async () => {
      const fresh = await api.getNews(null, false, true).catch(() => unreadNews);
      const ids = (fresh?.items ?? []).map((item) => item.id);
      if (ids.length > 0) await api.markNewsRead(ids);
    },
    onSuccess: () => {
      markUpdateRead();
      void queryClient.invalidateQueries({ queryKey: ["news"] });
      void queryClient.invalidateQueries({ queryKey: ["games"] });
      pushToast("info", "All notifications marked as read.");
    },
    onError: (cause) =>
      pushToast("error", cause instanceof Error ? cause.message : String(cause)),
  });

  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const use24Hour = settings?.timeFormat24h === true;
  const formatTime = (date: Date) =>
    use24Hour
      ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })
      : date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const setTimeFormat = useMutation({
    mutationFn: (value: boolean) => api.updateSettings({ timeFormat24h: value }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["settings"] }),
    onError: (cause) =>
      pushToast("error", cause instanceof Error ? cause.message : String(cause)),
  });

  const { data: wifi, error: wifiStatusError } = useQuery({
    queryKey: ["wifiStatus"],
    queryFn: api.wifiStatus,
    enabled: wifiOpen,
  });
  const { data: networks, isPending: networksPending, error: wifiNetworksError } = useQuery({
    queryKey: ["wifiNetworks"],
    queryFn: api.wifiNetworks,
    enabled: wifiOpen,
  });
  const { data: password, error: wifiPasswordError } = useQuery({
    queryKey: ["wifiPassword", wifi?.ssid],
    queryFn: () => api.wifiPassword(wifi!.ssid!),
    enabled: wifiOpen && showPassword && Boolean(wifi?.connected && wifi.ssid),
  });
  // Query failures used to be silent ("Not connected" / "No networks found"
  // for any error); toast them like the mutations below already do.
  useEffect(() => {
    if (wifiStatusError) pushToast("error", `Wi-Fi status check failed: ${errorText(wifiStatusError)}`);
  }, [wifiStatusError, pushToast]);
  useEffect(() => {
    if (wifiNetworksError) pushToast("error", `Wi-Fi scan failed: ${errorText(wifiNetworksError)}`);
  }, [wifiNetworksError, pushToast]);
  useEffect(() => {
    if (wifiPasswordError) pushToast("error", `Could not read the saved Wi-Fi password: ${errorText(wifiPasswordError)}`);
  }, [wifiPasswordError, pushToast]);
  const onWifiChanged = () => {
    void queryClient.invalidateQueries({ queryKey: ["wifiStatus"] });
    void queryClient.invalidateQueries({ queryKey: ["wifiNetworks"] });
  };
  const wifiError = (cause: unknown) => pushToast("error", errorText(cause));
  const connectWifi = useMutation({
    mutationFn: api.wifiConnect,
    onSuccess: (_data, ssid) => {
      pushToast("info", `Connecting to ${ssid}…`);
      onWifiChanged();
    },
    onError: wifiError,
  });
  const forgetWifi = useMutation({
    mutationFn: api.wifiForget,
    onSuccess: (_data, ssid) => {
      pushToast("info", `Forgot ${ssid}.`);
      onWifiChanged();
    },
    onError: wifiError,
  });
  const setRadio = useMutation({
    mutationFn: api.wifiSetRadio,
    onSuccess: (_data, enabled) => {
      pushToast("info", enabled ? "Wi-Fi turned on." : "Wi-Fi turned off.");
      onWifiChanged();
    },
    onError: wifiError,
  });

  const menuButton =
    "flex w-full items-center justify-between gap-[var(--sp-3)] rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-left text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]";
  const panel =
    "absolute right-0 top-[calc(100%+var(--sp-2))] z-50 w-80 rounded-[var(--radius-card)] border border-[var(--border-strong)] bg-[var(--surface-1)] p-[var(--sp-2)] shadow-[var(--shadow-lg)]";

  return (
    <div className="relative ml-auto flex items-center gap-[var(--sp-1)] pr-[var(--sp-2)]">
      <FocusableButton
        id="status-search"
        group="header"
        aria-label="Search games"
        onSelect={() => {
          const state = useUiStore.getState();
          state.openOsk(state.search, (value) => state.setSearch(value));
        }}
        className="grid h-9 w-9 place-items-center text-[var(--text)]"
      >
        <MagnifierIcon size={19} />
      </FocusableButton>
      <FocusableButton
        id="status-notifications"
        group="header"
        aria-haspopup="menu"
        aria-expanded={bellOpen}
        onSelect={() => {
          setBellOpen(!bellOpen);
          setWifiOpen(false);
          setClockOpen(false);
        }}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative grid h-9 w-9 place-items-center text-[var(--text)]"
      >
        <BellIcon size={19} />
        {unread > 0 && (
          <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--accent-bright)] px-0.5 font-[var(--font-label)] text-[0.625rem] font-bold leading-none text-black">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </FocusableButton>
      <FocusableButton
        id="status-wifi"
        group="header"
        aria-haspopup="menu"
        aria-expanded={wifiOpen}
        onSelect={() => {
          setWifiOpen(!wifiOpen);
          setClockOpen(false);
          setBellOpen(false);
        }}
        aria-label="Wi-Fi menu"
        className="grid h-9 w-9 place-items-center text-[var(--text)]"
      >
        <WifiIcon size={19} />
      </FocusableButton>
      <FocusableButton
        id="status-clock"
        group="header"
        aria-haspopup="menu"
        aria-expanded={clockOpen}
        onSelect={() => {
          setClockOpen(!clockOpen);
          setWifiOpen(false);
          setBellOpen(false);
        }}
        aria-label={`Time ${formatTime(now)}. Time and date menu`}
        className="px-[var(--sp-2)] py-[var(--sp-1)] font-[var(--font-label)] text-[length:var(--text-sm)] tabular-nums text-[var(--text)]"
      >
        {formatTime(now)}
      </FocusableButton>

      {bellOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setBellOpen(false)} />
          <div role="menu" aria-label="Notifications" data-overlay="bell-menu" className={panel}>
            <div className="px-[var(--sp-3)] pb-[var(--sp-2)] pt-[var(--sp-1)]">
              <p className="text-[length:var(--text-sm)] font-semibold">Notifications</p>
              <p className="text-[length:var(--text-xs)] text-[var(--text-muted)]">
                {unread > 0 ? `${unread} unread` : "All caught up"}
              </p>
            </div>
            {updateUnread && (
              <FocusableButton
                id="bell-update"
                group="bell-menu"
                onSelect={() => {
                  setBellOpen(false);
                  setUpdatePromptOpen(true);
                }}
                className={menuButton}
              >
                <span className="flex items-center gap-[var(--sp-2)]">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-bright)]"
                  />
                  <span>
                    <span className="block font-semibold">Update available</span>
                    <span className="block text-[length:var(--text-xs)] text-[var(--text-muted)]">
                      Stash {updateVersion} is ready to install.
                    </span>
                  </span>
                </span>
                <span className="shrink-0 text-[length:var(--text-xs)] text-[var(--text-muted)]">
                  Review
                </span>
              </FocusableButton>
            )}
            <FocusableButton
              id="bell-mark-read"
              group="bell-menu"
              role="switch"
              aria-checked={unread === 0}
              aria-label="Mark all as read"
              disabled={unread === 0 || markAllRead.isPending}
              onSelect={() => markAllRead.mutate()}
              className={`${menuButton} disabled:opacity-50`}
            >
              <span>Mark all as read</span>
              <span
                aria-hidden="true"
                className={`relative h-6 w-11 shrink-0 rounded-full border border-[var(--border-strong)] ${unread === 0 ? "bg-[var(--accent-bright)]" : "bg-[var(--surface-2)]"}`}
              >
                <span
                  className={`absolute top-[3px] h-[18px] w-[18px] rounded-full transition-all ${
                    unread === 0 ? "left-[23px] bg-black" : "left-[3px] bg-white"
                  }`}
                />
              </span>
            </FocusableButton>
            <FocusableButton
              id="bell-open-news"
              group="bell-menu"
              onSelect={() => {
                setBellOpen(false);
                navigate("/news");
              }}
              className={menuButton}
            >
              <span>Open News</span>
            </FocusableButton>
          </div>
        </>
      )}

      {wifiOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setWifiOpen(false)} />
          <div role="menu" aria-label="Wi-Fi" data-overlay="wifi-menu" className={panel}>
            <div className="px-[var(--sp-3)] pb-[var(--sp-2)] pt-[var(--sp-1)]">
              <p className="text-[length:var(--text-sm)] font-semibold">Wi-Fi</p>
              <p className="text-[length:var(--text-xs)] text-[var(--text-muted)]">
                {wifi?.connected
                  ? `Connected to ${wifi.ssid ?? "network"}${wifi.signalPercent != null ? ` · ${wifi.signalPercent}%` : ""}${wifi.band ? ` · ${wifi.band}` : ""}${wifi.channel ? ` · Ch ${wifi.channel}` : ""}`
                  : (wifi?.state ?? "Not connected")}
              </p>
              {showPassword && wifi?.connected && (
                <p className="mt-[var(--sp-1)] break-all text-[length:var(--text-xs)] text-[var(--text)]">
                  {password ?? "No saved password (open network)"}
                </p>
              )}
            </div>

            <div className="max-h-56 overflow-y-auto">
              {networksPending ? (
                <p className="px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
                  Scanning…
                </p>
              ) : (networks ?? []).length > 0 ? (
                (networks ?? []).map((ssid) => (
                  <FocusableButton
                    key={ssid}
                    id={`wifi-net-${ssid}`}
                    group="wifi-menu"
                    onSelect={() => connectWifi.mutate(ssid)}
                    className={menuButton}
                  >
                    <span className="truncate">{ssid}</span>
                    {wifi?.connected && wifi.ssid === ssid && (
                      <span className="shrink-0 text-[length:var(--text-xs)] text-[var(--success)]">
                        Connected
                      </span>
                    )}
                  </FocusableButton>
                ))
              ) : (
                <p className="px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
                  No networks found.
                </p>
              )}
            </div>

            <div className="my-[var(--sp-2)] h-px bg-[var(--border)]" />
            <FocusableButton
              id="wifi-refresh"
              group="wifi-menu"
              onSelect={onWifiChanged}
              className={menuButton}
            >
              <span>Refresh networks</span>
            </FocusableButton>
            {wifi?.connected && wifi.ssid && (
              <>
                <FocusableButton
                  id="wifi-show-password"
                  group="wifi-menu"
                  aria-expanded={showPassword}
                  onSelect={() => setShowPassword((value) => !value)}
                  className={menuButton}
                >
                  <span>{showPassword ? "Hide password" : "Show password"}</span>
                </FocusableButton>
                <FocusableButton
                  id="wifi-forget"
                  group="wifi-menu"
                  onSelect={() => forgetWifi.mutate(wifi.ssid!)}
                  className={`${menuButton} text-[var(--danger)]`}
                >
                  <span>Forget this network</span>
                </FocusableButton>
              </>
            )}
            <FocusableButton
              id="wifi-radio"
              group="wifi-menu"
              onSelect={() => setRadio.mutate(!(wifi?.connected ?? false))}
              className={menuButton}
            >
              <span>{wifi?.connected ? "Turn Wi-Fi off" : "Turn Wi-Fi on"}</span>
            </FocusableButton>
            <FocusableButton
              id="wifi-open-settings"
              group="wifi-menu"
              onSelect={() => {
                setWifiOpen(false);
                void api.wifiOpenSettings().catch(() => undefined);
              }}
              className={menuButton}
            >
              <span>Windows Wi-Fi settings</span>
            </FocusableButton>
            <FocusableButton
              id="wifi-stash-settings"
              group="wifi-menu"
              onSelect={() => {
                setWifiOpen(false);
                navigate("/settings");
              }}
              className={menuButton}
            >
              <span>Stash Settings</span>
            </FocusableButton>
          </div>
        </>
      )}

      {clockOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setClockOpen(false)} />
          <div role="menu" aria-label="Time and date" data-overlay="clock-menu" className={panel}>
            <div className="px-[var(--sp-3)] pb-[var(--sp-2)] pt-[var(--sp-1)]">
              <p className="text-[length:var(--text-xl)] font-semibold tabular-nums">
                {formatTime(now)}
              </p>
              <p className="text-[length:var(--text-xs)] text-[var(--text-muted)]">
                {now.toLocaleDateString([], {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                })}
              </p>
            </div>
            <FocusableButton
              id="clock-format-24h"
              group="clock-menu"
              role="switch"
              aria-checked={use24Hour}
              aria-label="24-hour time"
              onSelect={() => setTimeFormat.mutate(!use24Hour)}
              className={menuButton}
            >
              <span>24-hour time</span>
              <span
                aria-hidden="true"
                className={`relative h-6 w-11 shrink-0 rounded-full border border-[var(--border-strong)] ${use24Hour ? "bg-[var(--accent-bright)]" : "bg-[var(--surface-2)]"}`}
              >
                <span
                  className={`absolute top-[3px] h-[18px] w-[18px] rounded-full transition-all ${
                    use24Hour ? "left-[23px] bg-black" : "left-[3px] bg-white"
                  }`}
                />
              </span>
            </FocusableButton>
            <FocusableButton
              id="clock-open-settings"
              group="clock-menu"
              onSelect={() => {
                setClockOpen(false);
                void api.wifiOpenDatetimeSettings().catch(() => undefined);
              }}
              className={menuButton}
            >
              <span>Windows date and time settings</span>
            </FocusableButton>
            <FocusableButton
              id="clock-stash-settings"
              group="clock-menu"
              onSelect={() => {
                setClockOpen(false);
                navigate("/settings");
              }}
              className={menuButton}
            >
              <span>Stash Settings</span>
            </FocusableButton>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Window controls, always visible at the top-right, including fullscreen
 * Big Art Mode, the way Fortnite keeps minimize/close reachable over the
 * game screen. Transparent so the artwork shows through; the bar remains
 * a drag region when the window is not fullscreen.
 */
export function TitleBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let disposed = false;
    let removeListener: (() => void) | undefined;
    void appWindow.isMaximized().then((value) => {
      if (!disposed) setMaximized(value);
    });
    void appWindow.onResized(() => {
      if (disposed) return;
      void appWindow.isMaximized().then(setMaximized);
    }).then((fn) => {
      if (disposed) fn();
      else removeListener = fn;
    });
    return () => {
      disposed = true;
      removeListener?.();
    };
  }, []);

  const toggleMaximize = () => {
    void (maximized ? appWindow.unmaximize() : appWindow.maximize());
  };

  return (
    <div
      data-tauri-drag-region
      className="flex shrink-0 items-center justify-between bg-transparent"
      style={{ height: "var(--titlebar-h)" }}
    >
      {/* Menu button + logo sit at the very top-left of the window. */}
      <FocusableButton
        id="header-drawer"
        group="header"
        onSelect={() => useUiStore.getState().toggleDrawer()}
        aria-label="Open menu"
        className="flex items-center gap-[var(--sp-3)] px-[var(--sp-4)] py-[var(--sp-1)] text-[var(--text)]"
      >
        <img
          // White logo (white everywhere since 0.3.2) with a soft dark
          // shadow behind it, so it stays readable when bright game
          // artwork passes under the title bar.
          src="/logo.svg"
          alt="Stash"
          style={{
            height: "calc(28px * var(--scale))",
            width: "auto",
            filter:
              "drop-shadow(0 0 5px rgba(0,0,0,0.85)) drop-shadow(0 0 14px rgba(0,0,0,0.45))",
          }}
        />
      </FocusableButton>
      <div className="flex h-full items-center">
        <StatusCluster />
        <FocusableButton
          id="window-minimize"
          group="window"
          aria-label="Minimize"
          onSelect={() => void appWindow.minimize()}
          className="grid h-full w-12 place-items-center bg-black/25 text-[var(--text)] backdrop-blur-sm transition-colors hover:bg-white/10 hover:text-[var(--text)]"
        >
          <Icon name="min" />
        </FocusableButton>
        <FocusableButton
          id="window-maximize"
          group="window"
          aria-label={maximized ? "Restore" : "Maximize"}
          onSelect={toggleMaximize}
          className="grid h-full w-12 place-items-center bg-black/25 text-[var(--text)] backdrop-blur-sm transition-colors hover:bg-white/10 hover:text-[var(--text)]"
        >
          <Icon name={maximized ? "restore" : "max"} />
        </FocusableButton>
        <FocusableButton
          id="window-close"
          group="window"
          aria-label="Close"
          onSelect={() => void appWindow.close()}
          className="grid h-full w-12 place-items-center bg-black/25 text-[var(--text)] backdrop-blur-sm transition-colors hover:bg-[var(--danger)] hover:text-white"
        >
          <Icon name="close" />
        </FocusableButton>
      </div>
    </div>
  );
}
