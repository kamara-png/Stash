import { create } from "zustand";
import type { GameInput } from "../types";

export type InputMode = "mouse" | "keyboard" | "controller";
export type ModalName =
  | "addGame"
  | "properties"
  | "artwork"
  | "confirm"
  | null;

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
  workingDir: null,
  launchArgs: null,
  trackProcess: null,
  runAsAdmin: false,
  steamAppId: null,
  sgdbGameId: null,
  newsSource: "steam",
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
  setInputMode: (mode: InputMode) => void;
  setBigPicture: (value: boolean) => void;
  toggleBigPicture: () => void;
  setActiveModal: (modal: ModalName) => void;
  setSearch: (value: string) => void;
  queueDrafts: (drafts: GameInput[]) => void;
  popDraft: () => void;
  clearDrafts: () => void;
  openProperties: (id: string) => void;
  closeProperties: () => void;
  openArtwork: (id: string) => void;
  closeArtwork: () => void;
  pushToast: (level: Toast["level"], message: string) => void;
  dismissToast: (id: number) => void;
}

let toastId = 0;

export const useUiStore = create<UiState>((set) => ({
  inputMode: "mouse",
  bigPicture: false,
  activeModal: null,
  search: "",
  drafts: [],
  propertiesGameId: null,
  artworkGameId: null,
  toasts: [],
  setInputMode: (inputMode) => set({ inputMode }),
  setBigPicture: (bigPicture) => set({ bigPicture }),
  toggleBigPicture: () => set((state) => ({ bigPicture: !state.bigPicture })),
  setActiveModal: (activeModal) => set({ activeModal }),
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
  openArtwork: (artworkGameId) =>
    set({ artworkGameId, activeModal: "artwork" }),
  closeArtwork: () => set({ artworkGameId: null, activeModal: null }),
  pushToast: (level, message) =>
    set((state) => ({
      toasts: [...state.toasts, { id: ++toastId, level, message }].slice(-4),
    })),
  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}));
