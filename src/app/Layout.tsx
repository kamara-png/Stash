import { open } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import type { CSSProperties } from "react";
import { Outlet, useLocation } from "react-router-dom";

import { NavDrawer } from "./NavDrawer";
import { TitleBar } from "./TitleBar";
import { AddGameModal } from "../components/AddGameModal";
import { ArtworkModal } from "../components/ArtworkModal";
import { ButtonHints } from "../components/ButtonHints";
import { OnScreenKeyboard } from "../components/OnScreenKeyboard";
import { PropertiesModal } from "../components/PropertiesModal";
import { ToastHost } from "../components/ToastHost";
import { FocusableButton } from "../components/FocusableButton";
import { ControllerNav } from "../controller/ControllerNav";
import { enterPage } from "../controller/registry";
import { useOskInput } from "../controller/useOskInput";
import { api } from "../lib/api";
import { useAppEvents, useRunningSessions } from "../lib/events";
import { emptyDraft, useUiStore } from "../store/uiStore";
import type { GameInput } from "../types";

async function pathToDraft(path: string): Promise<GameInput> {
  const lower = path.toLowerCase();
  if (lower.endsWith(".lnk") || lower.endsWith(".url")) {
    return api.resolveShortcut(path);
  }
  const title = await api.suggestTitle(path).catch(() => "");
  const name = path.split(/[\\/]/).pop() ?? path;
  return {
    ...emptyDraft(),
    title: title || name,
    exePath: path,
    workingDir: path.replace(/\\[^\\]+$/, ""),
    trackProcess: name,
  };
}

export function Layout() {
  const location = useLocation();
  const queryClient = useQueryClient();
  const search = useUiStore((state) => state.search);
  const setSearch = useUiStore((state) => state.setSearch);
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
  const searchOsk = useOskInput(search, setSearch);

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

  const browse = async () => {
    const picked = await open({
      multiple: true,
      filters: [{ name: "Games and shortcuts", extensions: ["exe", "lnk", "url"] }],
    });
    if (!picked) return;
    await addFiles(Array.isArray(picked) ? picked : [picked]);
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

  const bigPicture = useUiStore((state) => state.bigPicture);
  const backdrop = useUiStore((state) => state.backdrop);

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-transparent text-[var(--text)]">
      {/* Game art behind the whole app while a card is hovered or focused. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 bg-cover bg-center transition-opacity duration-200"
        style={
          backdrop
            ? {
                backgroundImage: `linear-gradient(rgba(27,20,36,0.72), rgba(35,26,46,0.92)), url("${backdrop.url}")`,
                opacity: 1,
              }
            : { opacity: 0 }
        }
      />
      <div className="relative z-10 flex h-full min-h-0 flex-col">
      <ControllerNav />
      {/* Big Picture is fullscreen, so the custom window bar is pointless. */}
      {!bigPicture && <TitleBar />}
      <div className="flex min-h-0 flex-1 flex-col">
      <header
        className="flex shrink-0 items-center gap-[var(--sp-4)] border-b border-[var(--border)] px-[var(--sp-6)]"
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
            <div className="grid h-8 w-8 place-items-center rounded-[9px] bg-gradient-to-br from-[var(--accent)] to-[#7c4dff] font-[var(--font-display)] text-[17px] font-extrabold text-[var(--accent-ink)]">
              S
            </div>
            <span className="text-display text-[var(--text-lg)] text-[var(--text)]">Stash</span>
          </FocusableButton>
        </div>
        <div className="ml-auto flex items-center gap-[var(--sp-3)]">
          <input
            id="app-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            {...searchOsk}
            placeholder="Search games"
            aria-label="Search games"
            className="w-64 rounded-[var(--radius-pill)] border border-transparent bg-[var(--surface-1)] px-[var(--sp-4)] py-[var(--sp-2)] text-[var(--text-sm)] outline-none transition-colors placeholder:text-[var(--text-faint)] focus:border-[var(--accent)]"
          />
          <FocusableButton
            id="header-add-game"
            group="header"
            onSelect={() => void browse()}
            className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[var(--text-sm)] font-bold text-[var(--accent-ink)]"
          >
            Add Game
          </FocusableButton>
        </div>
      </header>

      <main
        id="main-scroll"
        className="min-h-0 flex-1 overflow-auto px-[var(--sp-6)] py-[var(--sp-6)]"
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
      <NavDrawer />
      <ButtonHints />
      <ToastHost />
      </div>
      </div>
    </div>
  );
}
