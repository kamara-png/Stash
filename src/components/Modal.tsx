import { motion } from "motion/react";
import { useEffect } from "react";
import type { ReactNode } from "react";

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
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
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
        className="max-h-[90vh] overflow-auto rounded-[var(--radius-modal)] border border-[var(--border-strong)] bg-[var(--surface-1)] shadow-[var(--shadow-lg)]"
        style={{ width }}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-[var(--sp-5)] py-[var(--sp-4)]">
          <h2 className="text-display text-[var(--text-lg)]">{title}</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-[var(--radius-sm)] px-[var(--sp-2)] py-[var(--sp-1)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            ✕
          </button>
        </div>
        <div className="p-[var(--sp-5)]">{children}</div>
      </motion.div>
    </div>
  );
}
