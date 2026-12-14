import { getCurrentWindow } from "@tauri-apps/api/window";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { FocusableButton } from "../components/FocusableButton";
import { BellIcon, WifiIcon } from "../components/icons";
import { api } from "../lib/api";
import { useUiStore } from "../store/uiStore";

const appWindow = getCurrentWindow();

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
 * unread-news badge), Wi-Fi and the clock. Wi-Fi and the clock open
 * Settings; the bell opens News where the unread items live.
 */
function StatusCluster() {
  const navigate = useNavigate();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const { data: games } = useQuery({ queryKey: ["games"], queryFn: api.listGames });
  const unread = (games ?? []).reduce((count, game) => count + (game.unreadNews ? 1 : 0), 0);

  return (
    <div className="ml-auto flex items-center gap-[var(--sp-1)] pr-[var(--sp-2)]">
      <FocusableButton
        id="status-notifications"
        group="header"
        onSelect={() => navigate("/news")}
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
        onSelect={() => navigate("/settings")}
        aria-label="Wi-Fi settings"
        className="grid h-9 w-9 place-items-center text-[var(--text)]"
      >
        <WifiIcon size={19} />
      </FocusableButton>
      <FocusableButton
        id="status-clock"
        group="header"
        onSelect={() => navigate("/settings")}
        aria-label={`Time ${now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}. Open Settings`}
        className="px-[var(--sp-2)] py-[var(--sp-1)] font-[var(--font-label)] text-[length:var(--text-sm)] tabular-nums text-[var(--text)]"
      >
        {now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
      </FocusableButton>
    </div>
  );
}

/**
 * Window controls, always visible at the top-right — including fullscreen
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
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
        <img src="/logo.svg" alt="Stash" style={{ height: "calc(28px * var(--scale))", width: "auto" }} />
      </FocusableButton>
      <div className="flex h-full items-center">
        <StatusCluster />
        <button
          type="button"
          aria-label="Minimize"
          onClick={() => void appWindow.minimize()}
          className="grid h-full w-12 place-items-center bg-black/25 text-[var(--text)] backdrop-blur-sm transition-colors hover:bg-white/10 hover:text-[var(--text)]"
        >
          <Icon name="min" />
        </button>
        <button
          type="button"
          aria-label={maximized ? "Restore" : "Maximize"}
          onClick={toggleMaximize}
          className="grid h-full w-12 place-items-center bg-black/25 text-[var(--text)] backdrop-blur-sm transition-colors hover:bg-white/10 hover:text-[var(--text)]"
        >
          <Icon name={maximized ? "restore" : "max"} />
        </button>
        <button
          type="button"
          aria-label="Close"
          onClick={() => void appWindow.close()}
          className="grid h-full w-12 place-items-center bg-black/25 text-[var(--text)] backdrop-blur-sm transition-colors hover:bg-[var(--danger)] hover:text-white"
        >
          <Icon name="close" />
        </button>
      </div>
    </div>
  );
}
