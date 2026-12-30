import { create } from "zustand";
import type { GameInput } from "../types";

export type InputMode = "mouse" | "keyboard" | "controller";
export type ModalName =
  | "addGame"
  | "properties"
  | "artwork"
  | "scan"
  | null;

export type GlyphStyle = "xbox" | "playstation" | "generic";
export type GlyphOverride = "auto" | GlyphStyle;

export interface Hint {
  button: string;
  label: string;
}

/** Actions a page offers to the controller buttons (View, LT/RT…). */
export interface PageActions {
  view?: () => void;
  pageUp?: () => void;
  pageDown?: () => void;
  /** LB/RB overrides (e.g. Big Art home tabs). Return true when handled. */
  tabPrev?: () => boolean;
  tabNext?: () => boolean;
  hints?: Hint[];
}

export interface OskState {
  value: string;
  onCommit: (value: string) => void;
}

export interface Toast {
  id: number;
  level: "info" | "success" | "error";
  message: string;
}

export const emptyDraft = (): GameInput => ({
  title: "",
  launchType: "exe",
  exePath: null,
  launchUrl: null,
  romPath: null,
  system: null,
  emulatorPath: null,
  workingDir: null,
  launchArgs: null,
  trackProcess: null,
  runAsAdmin: false,
  steamAppId: null,
  sgdbGameId: null,
  newsSource: "steam",
  description: null,
  developer: null,
  releaseYear: null,
  userRating: 0,
  status: "owned",
  notes: null,
  tags: [],
  savePath: null,
  launchPresets: null,
});

interface UiState {
  inputMode: InputMode;
  bigPicture: boolean;
  activeModal: ModalName;
  search: string;
  drafts: GameInput[];
  propertiesGameId: string | null;
  artworkGameId: string | null;
  toasts: Toast[];
  osk: OskState | null;
  controllerKind: GlyphStyle;
  /** Friendly name of the connected gamepad ("Xbox controller"…), or null. */
  controllerLabel: string | null;
  glyphOverride: GlyphOverride;
  pageActions: PageActions;
  drawerOpen: boolean;
  /** Quick Access panel (right slide-over; F1 or the header avatar). */
  qamOpen: boolean;
  /** Title-bar Wi-Fi dropdown open. */
  wifiMenuOpen: boolean;
  /** Title-bar clock dropdown open. */
  clockMenuOpen: boolean;
  /** Title-bar notifications (bell) dropdown open. */
  bellMenuOpen: boolean;
  /** Game art shown behind the app while a card is hovered or focused. */
  backdrop: { id: string; url: string } | null;

  setInputMode: (mode: InputMode) => void;
  setBigPicture: (value: boolean) => void;
  setActiveModal: (modal: ModalName) => void;
  closeActiveModal: () => void;
  setSearch: (value: string) => void;
  queueDrafts: (drafts: GameInput[]) => void;
  popDraft: () => void;
  clearDrafts: () => void;
  openProperties: (id: string) => void;
  closeProperties: () => void;
  openScan: () => void;
  closeScan: () => void;
  openArtwork: (id: string) => void;
  closeArtwork: () => void;
  pushToast: (level: Toast["level"], message: string) => void;
  dismissToast: (id: number) => void;
  openOsk: (value: string, onCommit: (value: string) => void) => void;
  closeOsk: () => void;
  setControllerKind: (kind: GlyphStyle) => void;
  setControllerLabel: (label: string | null) => void;
  setGlyphOverride: (value: GlyphOverride) => void;
  setPageActions: (actions: PageActions) => void;
  setDrawerOpen: (open: boolean) => void;
  toggleDrawer: () => void;
  setQamOpen: (open: boolean) => void;
  setWifiMenuOpen: (open: boolean) => void;
  setClockMenuOpen: (open: boolean) => void;
  setBellMenuOpen: (open: boolean) => void;
  toggleQam: () => void;
  setBackdrop: (id: string, url: string) => void;
  clearBackdrop: (id: string) => void;
}

let toastId = 0;

export const useUiStore = create<UiState>((set) => ({
  inputMode: "mouse",
  // Stash is a 10-foot-first launcher: it opens in Big Picture mode.
  bigPicture: true,
  activeModal: null,
  search: "",
  drafts: [],
  propertiesGameId: null,
  artworkGameId: null,
  toasts: [],
  osk: null,
  controllerKind: "xbox",
  controllerLabel: null,
  glyphOverride: "auto",
  pageActions: {},

  setInputMode: (inputMode) => set({ inputMode }),
  setBigPicture: (bigPicture) => set({ bigPicture }),
  setActiveModal: (activeModal) => set({ activeModal }),
  closeActiveModal: () =>
    set({
      activeModal: null,
      propertiesGameId: null,
      artworkGameId: null,
      drafts: [],
    }),
  setSearch: (search) => set({ search }),
  queueDrafts: (drafts) =>
    set((state) => ({
      drafts: [...state.drafts, ...drafts],
      activeModal: state.activeModal ?? "addGame",
    })),
  popDraft: () =>
    set((state) => {
      const drafts = state.drafts.slice(1);
      return { drafts, activeModal: drafts.length > 0 ? "addGame" : null };
    }),
  clearDrafts: () => set({ drafts: [], activeModal: null }),
  openProperties: (propertiesGameId) =>
    set({ propertiesGameId, activeModal: "properties" }),
  closeProperties: () => set({ propertiesGameId: null, activeModal: null }),
  openScan: () => set({ activeModal: "scan" }),
  closeScan: () => set({ activeModal: null }),
  openArtwork: (artworkGameId) =>
    set({ artworkGameId, activeModal: "artwork" }),
  closeArtwork: () => set({ artworkGameId: null, activeModal: null }),
  pushToast: (level, message) =>
    set((state) => ({
      toasts: [...state.toasts, { id: ++toastId, level, message }].slice(-4),
    })),
  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
  openOsk: (value, onCommit) => set({ osk: { value, onCommit } }),
  closeOsk: () => set({ osk: null }),
  setControllerKind: (controllerKind) => set({ controllerKind }),
  setControllerLabel: (controllerLabel) => set({ controllerLabel }),
  setGlyphOverride: (glyphOverride) => set({ glyphOverride }),
  setPageActions: (pageActions) => set({ pageActions }),
  drawerOpen: false,
  backdrop: null,
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  toggleDrawer: () => set((state) => ({ drawerOpen: !state.drawerOpen })),
  qamOpen: false,
  setQamOpen: (qamOpen) => set({ qamOpen }),
  wifiMenuOpen: false,
  setWifiMenuOpen: (wifiMenuOpen) => set({ wifiMenuOpen }),
  clockMenuOpen: false,
  setClockMenuOpen: (clockMenuOpen) => set({ clockMenuOpen }),
  bellMenuOpen: false,
  setBellMenuOpen: (bellMenuOpen) => set({ bellMenuOpen }),
  toggleQam: () => set((state) => ({ qamOpen: !state.qamOpen })),
  // No-op when the same backdrop is already showing: callers re-assert the
  // backdrop on every render/focus change, and minting a fresh object each
  // time needlessly re-renders everything subscribed to `backdrop`.
  setBackdrop: (id, url) =>
    set((state) =>
      state.backdrop?.id === id && state.backdrop?.url === url
        ? {}
        : { backdrop: { id, url } },
    ),
  // Only the card that set the backdrop may clear it, so moving between two
  // cards never flashes back to the plain background.
  clearBackdrop: (id) =>
    set((state) => (state.backdrop?.id === id ? { backdrop: null } : state)),
}));
