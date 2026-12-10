import { create } from "zustand";

export type InputMode = "mouse" | "keyboard" | "controller";
export type ModalName = "addGame" | "properties" | "artwork" | "confirm" | null;

interface UiState {
  inputMode: InputMode;
  bigPicture: boolean;
  activeModal: ModalName;
  search: string;
  setInputMode: (mode: InputMode) => void;
  setBigPicture: (value: boolean) => void;
  toggleBigPicture: () => void;
  setActiveModal: (modal: ModalName) => void;
  setSearch: (value: string) => void;
}

export const useUiStore = create<UiState>((set) => ({
  inputMode: "mouse",
  bigPicture: false,
  activeModal: null,
  search: "",
  setInputMode: (inputMode) => set({ inputMode }),
  setBigPicture: (bigPicture) => set({ bigPicture }),
  toggleBigPicture: () => set((state) => ({ bigPicture: !state.bigPicture })),
  setActiveModal: (activeModal) => set({ activeModal }),
  setSearch: (search) => set({ search }),
}));
