import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

/** The installed Tauri API declares ResizeDirection without exporting it. */
type ResizeDirection =
  | "East" | "North" | "NorthEast" | "NorthWest"
  | "South" | "SouthEast" | "SouthWest" | "West";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { Outlet, useLocation } from "react-router-dom";

import { NavDrawer } from "./NavDrawer";
import { TitleBar } from "./TitleBar";
import { AddGameModal } from "../components/AddGameModal";
import { ArtworkModal } from "../components/ArtworkModal";
import { ButtonHints } from "../components/ButtonHints";
import { OnScreenKeyboard } from "../components/OnScreenKeyboard";
import { QuickAccess } from "../components/QuickAccess";
import { Screensaver } from "../components/Screensaver";
import { PropertiesModal } from "../components/PropertiesModal";
import { ScanModal } from "../components/ScanModal";
import { WhatsNew } from "../components/WhatsNew";
import { ToastHost } from "../components/ToastHost";
import { ControllerNav } from "../controller/ControllerNav";
import { enterPage } from "../controller/registry";
import { pathToDraft } from "../lib/addGame";
import { api } from "../lib/api";
import { useAppEvents, useRunningSessions } from "../lib/events";
import { useUpdateStore } from "../lib/updater";
import { useUiStore } from "../store/uiStore";

const backdropGradient = (url: string) =>
  `linear-gradient(to bottom, rgba(0,0,0,0.3) 0%, rgba(0,0,0,0.42) 38%, rgba(0,0,0,0.72) 68%, rgba(0,0,0,0.97) 100%), url("${url}")`;

/**
 * Crossfading backdrop artwork, Steam Big Picture style: when the focused
 * or hovered game changes, its art fades in over the previous image instead
 * of snapping. Only the newest two layers are kept.
 */
function BackdropArtwork({ url }: { url: string | null }) {
  const [stack, setStack] = useState<string[]>([]);
  useEffect(() => {
    if (url) {
      setStack((prev) =>
        prev[prev.length - 1] === url ? prev : [...prev.slice(-1), url],
      );
    } else {
      // No backdrop (e.g. leaving Home): keep only the top layer so it can
      // fade out alone instead of revealing the layer beneath forever.
      setStack((prev) => prev.slice(-1));
    }
  }, [url]);

  return (
    <>
      {stack.map((layerUrl, index) => {
        const isTop = index === stack.length - 1;
        return (
          <motion.div
            key={`${layerUrl}-${index}`}
            aria-hidden="true"
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: backdropGradient(layerUrl) }}
            initial={{ opacity: isTop ? 0 : 1 }}
            animate={{ opacity: isTop && !url ? 0 : 1 }}
            transition={{ duration: isTop ? 0.6 : 0.2, ease: "easeOut" }}
          />
        );
      })}
    </>
  );
}

/**
 * Visible-in-code resize grips for the frameless window. Windows gives a
 * frameless window no native borders to grab, so without these the window
 * looks unscalable: only the Maximize button worked. Thin edge/corner
 * strips hand the drag to Tauri's resize loop.
 */
function ResizeHandles() {
  const start =
    (direction: ResizeDirection) => (event: React.PointerEvent) => {
      if (event.button !== 0) return;
      void getCurrentWindow()
        .startResizeDragging(direction)
        .catch((error) => console.error("window resize drag unavailable:", error));
    };
  const grip = "absolute z-[70] touch-none";
  return (
    <>
      <div aria-hidden="true" onPointerDown={start("North")} className={`${grip} inset-x-3 top-0 h-[7px] cursor-ns-resize`} />
      <div aria-hidden="true" onPointerDown={start("South")} className={`${grip} inset-x-3 bottom-0 h-[7px] cursor-ns-resize`} />
      <div aria-hidden="true" onPointerDown={start("West")} className={`${grip} inset-y-3 left-0 w-[7px] cursor-ew-resize`} />
      <div aria-hidden="true" onPointerDown={start("East")} className={`${grip} inset-y-3 right-0 w-[7px] cursor-ew-resize`} />
      <div aria-hidden="true" onPointerDown={start("NorthWest")} className={`${grip} left-0 top-0 h-3 w-3 cursor-nwse-resize`} />
      <div aria-hidden="true" onPointerDown={start("NorthEast")} className={`${grip} right-0 top-0 h-3 w-3 cursor-nesw-resize`} />
      <div aria-hidden="true" onPointerDown={start("SouthWest")} className={`${grip} bottom-0 left-0 h-3 w-3 cursor-nesw-resize`} />
      <div aria-hidden="true" onPointerDown={start("SouthEast")} className={`${grip} bottom-0 right-0 h-3 w-3 cursor-nwse-resize`} />
    </>
  );
}

export function Layout() {
  const location = useLocation();
  const queryClient = useQueryClient();
  const activeModal = useUiStore((state) => state.activeModal);
  const drafts = useUiStore((state) => state.drafts);
  const propertiesGameId = useUiStore((state) => state.propertiesGameId);
  const artworkGameId = useUiStore((state) => state.artworkGameId);
  const queueDrafts = useUiStore((state) => state.queueDrafts);
  const popDraft = useUiStore((state) => state.popDraft);
  const clearDrafts = useUiStore((state) => state.clearDrafts);
  const closeProperties = useUiStore((state) => state.closeProperties);
  const closeScan = useUiStore((state) => state.closeScan);
  const closeArtwork = useUiStore((state) => state.closeArtwork);
  const setActiveModal = useUiStore((state) => state.setActiveModal);

  useAppEvents();

  // Quietly check once on startup so an available update shows its dot on
  // "Check for updates" and its entry in the notification panel without the
  // user having to look. Failures (offline, dev) stay silent.
  useEffect(() => {
    void useUpdateStore.getState().checkForUpdates({ silent: true });
  }, []);

  // Remember the focused element per page so Back returns to the same card.
  useEffect(() => {
    enterPage(location.pathname);
  }, [location.pathname]);

  // Pause animations while a game is running (performance target).
  const running = useRunningSessions();
  useEffect(() => {
    document.documentElement.dataset.gaming =
      Object.keys(running).length > 0 ? "true" : "false";
  }, [running]);

  // The tray's "Big Picture mode" entry asks the UI to switch.
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen("big-picture-requested", () => {
      useUiStore.getState().setBigPicture(true);
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const addFiles = async (paths: string[]) => {
    if (paths.length === 0) return;
    const drafts = await Promise.all(paths.map(pathToDraft));
    queueDrafts(drafts);
  };

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow()
      .onDragDropEvent((event) => {
        if (event.payload.type === "drop" && event.payload.paths.length > 0) {
          void addFiles(event.payload.paths);
        }
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch((error) => console.error("drag and drop unavailable:", error));
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const pageTransition: CSSProperties = { height: "100%" };

  const backdrop = useUiStore((state) => state.backdrop);

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-transparent text-[var(--text)]">
      {/* Game art behind the whole app while a card is hovered or focused,
          crossfading to the next game's art as focus moves. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      >
        <BackdropArtwork url={location.pathname === "/library" ? (backdrop?.url ?? null) : null} />
      </div>
      <div className="relative z-10 flex h-full min-h-0 flex-col">
      <ControllerNav />
      {/* Always visible, even fullscreen, Fortnite-style window controls. */}
      <TitleBar />
      {/* Full-height overlay drawer: slides over the whole left edge. */}
      <NavDrawer />
      <div className="flex min-h-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <main
        id="main-scroll"
        className="page-pad min-h-0 flex-1 overflow-auto py-[var(--sp-6)]"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={location.pathname}
            style={pageTransition}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>

      {activeModal === "addGame" && drafts.length > 0 && (
        <AddGameModal
          key={`${drafts.length}-${drafts[0].exePath ?? drafts[0].romPath ?? ""}-${drafts[0].title}`}
          draft={drafts[0]}
          queueLength={drafts.length}
          onSave={async (input) => {
            const game = await api.addGame(input);
            void queryClient.invalidateQueries({ queryKey: ["games"] });
            // Fetch artwork in the background; the card updates via events.
            void api.refreshMetadata(game.id).catch(() => undefined);
            popDraft();
          }}
          onCancel={() => {
            clearDrafts();
            setActiveModal(null);
          }}
        />
      )}

      {activeModal === "properties" && propertiesGameId && (
        <PropertiesModal gameId={propertiesGameId} onClose={closeProperties} />
      )}

      {activeModal === "scan" && <ScanModal onClose={closeScan} />}

      <WhatsNew />

      {activeModal === "artwork" && artworkGameId && (
        <ArtworkModal gameId={artworkGameId} onClose={closeArtwork} />
      )}

      <OnScreenKeyboard />
      <QuickAccess />
      <Screensaver />
      <ButtonHints />
      <ToastHost />
      </div>
      </div>
      </div>
      <ResizeHandles />
    </div>
  );
}
