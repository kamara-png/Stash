import { useNavigate } from "react-router-dom";

import { FocusableButton } from "./FocusableButton";
import { Modal } from "./Modal";
import { useUiStore } from "../store/uiStore";

export function MainMenu({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const bigPicture = useUiStore((state) => state.bigPicture);
  const toggleBigPicture = useUiStore((state) => state.toggleBigPicture);

  const go = (path: string) => {
    onClose();
    navigate(path);
  };

  const item =
    "w-full rounded-[var(--radius-sm)] px-[var(--sp-4)] py-[var(--sp-3)] text-left text-[var(--text-base)] hover:bg-[var(--surface-hover)]";

  return (
    <Modal title="Menu" onClose={onClose} width="min(420px, 92vw)">
      <div className="flex flex-col gap-[var(--sp-1)]">
        <FocusableButton id="menu-bigpicture" group="modal" onSelect={toggleBigPicture} className={item}>
          {bigPicture ? "Exit Big Picture" : "Big Picture mode"}
        </FocusableButton>
        <FocusableButton id="menu-library" group="modal" onSelect={() => go("/library")} className={item}>
          Library
        </FocusableButton>
        <FocusableButton id="menu-news" group="modal" onSelect={() => go("/news")} className={item}>
          News
        </FocusableButton>
        <FocusableButton id="menu-settings" group="modal" onSelect={() => go("/settings")} className={item}>
          Settings
        </FocusableButton>
      </div>
    </Modal>
  );
}
