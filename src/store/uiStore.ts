import { create } from "zustand";
import type { GameInput } from "../types";

export type InputMode = "mouse" | "keyboard" | "controller";
export type ModalName = "addGame" | "properties" | "artwork" | "confirm" | null;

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
}

export const useUiStore = create<UiState>((set) => ({
  inputMode: "mouse",
  bigPicture: false,
  activeModal: null,
  search: "",
  drafts: [],
  propertiesGameId: null,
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
      return {
        drafts,
        activeModal: drafts.length > 0 ? "addGame" : null,
      };
    }),
  clearDrafts: () => set({ drafts: [], activeModal: null }),
  openProperties: (propertiesGameId) =>
    set({ propertiesGameId, activeModal: "properties" }),
  closeProperties: () => set({ propertiesGameId: null, activeModal: null }),
}));
