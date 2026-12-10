import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";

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
      width="12"
      height="12"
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

export function TitleBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let disposed = false;
    void appWindow.isMaximized().then((value) => {
      if (!disposed) setMaximized(value);
    });
    let removeListener: (() => void) | undefined;
    void appWindow.onResized(() => {
      void appWindow.isMaximized().then((value) => {
        if (!disposed) setMaximized(value);
      });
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
      className="flex shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--surface-1)] pl-[var(--sp-4)]"
      style={{ height: "var(--titlebar-h)" }}
    >
      <div data-tauri-drag-region className="flex items-center gap-[var(--sp-2)] select-none">
        <span className="h-2 w-2 rounded-full bg-[var(--accent)]" aria-hidden="true" />
        <span className="text-display text-[var(--text-sm)] tracking-wide">STASH</span>
      </div>
      <div className="flex h-full">
        <button
          type="button"
          aria-label="Minimize"
          onClick={() => void appWindow.minimize()}
          className="grid h-full w-11 place-items-center text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
        >
          <Icon name="min" />
        </button>
        <button
          type="button"
          aria-label={maximized ? "Restore" : "Maximize"}
          onClick={toggleMaximize}
          className="grid h-full w-11 place-items-center text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
        >
          <Icon name={maximized ? "restore" : "max"} />
        </button>
        <button
          type="button"
          aria-label="Close"
          onClick={() => void appWindow.close()}
          className="grid h-full w-11 place-items-center text-[var(--text-muted)] transition-colors hover:bg-[var(--danger)] hover:text-white"
        >
          <Icon name="close" />
        </button>
      </div>
    </div>
  );
}
