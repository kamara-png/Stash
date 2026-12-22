import { motion } from "motion/react";
import { useEffect, useId } from "react";
import type { ReactNode } from "react";

import { captureFocus, focusFirstInGroup, restoreFocus } from "../controller/registry";
import { useFocusable } from "../controller/useFocusable";

export function Modal({
  title,
  onClose,
  children,
  width = "min(640px, 92vw)",
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: string;
}) {
  const closeId = useId();
  const { ref: closeRef, focused: closeFocused } = useFocusable({
    id: closeId,
    group: "modal",
    onSelect: onClose,
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // While typing in a field, Escape blurs it (global handler) instead of
      // losing the whole form.
      const target = event.target as HTMLElement;
      if (
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
        target.isContentEditable
      ) {
        return;
      }
      onClose();
    };
    const onCloseSignal = () => onClose();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("stash:close-modal", onCloseSignal);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("stash:close-modal", onCloseSignal);
    };
  }, [onClose]);

  // Move controller focus into the modal, and give it back when it closes.
  useEffect(() => {
    const previous = captureFocus();
    // Children register their focusables in their own effects, which run
    // before this one, so the first modal element is available now.
    const timer = window.setTimeout(() => focusFirstInGroup("modal"), 0);
    return () => {
      window.clearTimeout(timer);
      restoreFocus(previous);
    };
  }, []);

  return (
    <div
      data-overlay="modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-[var(--sp-6)]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className="max-h-[90vh] max-w-[94vw] overflow-auto rounded-[var(--radius-modal)] border border-[var(--border-strong)] bg-[var(--surface-1)] shadow-[var(--shadow-lg)]"
        style={{ width, resize: "both", minWidth: "min(320px, 92vw)", minHeight: 180 }}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-[var(--sp-5)] py-[var(--sp-4)]">
          <h2 className="text-display text-[length:var(--text-lg)]">{title}</h2>
          <button
            ref={closeRef as React.RefObject<HTMLButtonElement>}
            type="button"
            aria-label="Close"
            onClick={onClose}
            className={`rounded-[var(--radius-sm)] px-[var(--sp-2)] py-[var(--sp-1)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] ${
              closeFocused ? "focus-ring" : ""
            }`}
          >
            ✕
          </button>
        </div>
        <div className="p-[var(--sp-5)]">{children}</div>
      </motion.div>
    </div>
  );
}
