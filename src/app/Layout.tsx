import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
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
import { ToastHost } from "../components/ToastHost";
import { FocusableButton } from "../components/FocusableButton";
import { ControllerNav } from "../controller/ControllerNav";
import { enterPage } from "../controller/registry";
import { ControllerIcon, MagnifierIcon, WifiIcon } from "../components/icons";
import { pathToDraft, pickGamesToAdd } from "../lib/addGame";
import { api } from "../lib/api";
import { useAppEvents, useRunningSessions } from "../lib/events";
import { useUiStore } from "../store/uiStore";

/** Live clock for the header, styled like the Figma status cluster. */
function HeaderClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <span className="flex items-center gap-[var(--sp-2)] font-[var(--font-label)] text-[length:var(--text-lg)] text-[var(--text-muted)]">
      <WifiIcon size={20} />
      {now
        .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
        .toLowerCase()}
    </span>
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
  const closeArtwork = useUiStore((state) => state.closeArtwork);
  const setActiveModal = useUiStore((state) => state.setActiveModal);

  useAppEvents();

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

  const browse = () => pickGamesToAdd();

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
  const search = useUiStore((state) => state.search);
  const setSearch = useUiStore((state) => state.setSearch);

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-transparent text-[var(--text)]">
      {/* Game art behind the whole app while a card is hovered or focused. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 bg-cover bg-center transition-opacity duration-200"
        style={
          backdrop
            ? {
                // Big Art treatment: vivid up top, darkening to the carousel.
                backgroundImage: `linear-gradient(to bottom, rgba(33,23,46,0.38) 0%, rgba(33,23,46,0.5) 38%, rgba(33,23,46,0.78) 68%, rgba(33,23,46,0.97) 100%), url("${backdrop.url}")`,
                opacity: 1,
              }
            : { opacity: 0 }
        }
      />
      <div className="relative z-10 flex h-full min-h-0 flex-col">
      <ControllerNav />
      {/* Always visible, even fullscreen — Fortnite-style window controls. */}
      <TitleBar />
      <div className="flex min-h-0 flex-1">
      <NavDrawer />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header
        className="page-pad flex shrink-0 items-center gap-[var(--sp-4)]"
        style={{ height: "var(--tabbar-h)" }}
      >
        <div className="flex items-center gap-[var(--sp-3)]">
          <FocusableButton
            id="header-drawer"
            group="header"
            onSelect={() => useUiStore.getState().toggleDrawer()}
            aria-label="Open menu"
            className="flex items-center gap-[var(--sp-2)] rounded-[var(--radius-sm)] px-[var(--sp-2)] py-[var(--sp-1)] text-[var(--text-muted)] hover:bg-[var(--surface-1)] hover:text-[var(--text)]"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
            <span className="text-display text-[length:var(--text-2xl)] text-[var(--text)]">Stash</span>
          </FocusableButton>
        </div>
        <div className="ml-auto flex items-center gap-[var(--sp-4)]">
          <FocusableButton
            id="header-add-game"
            group="header"
            onSelect={() => void browse()}
            className="rounded-[var(--radius-sm)] px-[var(--sp-2)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            Add a game
          </FocusableButton>
          {search ? (
            <FocusableButton
              id="header-search-clear"
              group="header"
              onSelect={() => setSearch("")}
              aria-label={`Clear search for ${search}`}
              className="max-w-40 truncate rounded-[var(--radius-pill)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] text-[var(--text)]"
            >
              {search} ✕
            </FocusableButton>
          ) : (
            <FocusableButton
              id="header-search"
              group="header"
              onSelect={() =>
                useUiStore.getState().openOsk(search, (value) => setSearch(value))
              }
              aria-label="Search games"
              className="grid h-[calc(40px*var(--scale))] w-[calc(40px*var(--scale))] place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-1)] hover:text-[var(--text)]"
            >
              <MagnifierIcon size={20} />
            </FocusableButton>
          )}
          <HeaderClock />
          <FocusableButton
            id="header-qam"
            group="header"
            onSelect={() => useUiStore.getState().toggleQam()}
            aria-label="Quick access"
            className="grid h-[calc(36px*var(--scale))] w-[calc(36px*var(--scale))] place-items-center rounded-full bg-[var(--accent)] text-[var(--bg)]"
          >
            <ControllerIcon size={19} />
          </FocusableButton>
        </div>
      </header>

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
    </div>
  );
}
