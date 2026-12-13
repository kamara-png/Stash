import { useEffect } from "react";

import { useUiStore } from "../store/uiStore";
import type { Toast } from "../store/uiStore";

function ToastItem({ toast }: { toast: Toast }) {
  const dismiss = useUiStore((state) => state.dismissToast);

  useEffect(() => {
    const timer = window.setTimeout(() => dismiss(toast.id), 5000);
    return () => window.clearTimeout(timer);
  }, [dismiss, toast.id]);

  const accent =
    toast.level === "error"
      ? "border-[var(--danger)]"
      : toast.level === "success"
        ? "border-[var(--success)]"
        : "border-[var(--border-strong)]";

  return (
    <div
      role="status"
      className={`pointer-events-auto flex max-w-sm items-start gap-[var(--sp-3)] rounded-[var(--radius-card)] border ${accent} bg-[var(--surface-2)] px-[var(--sp-4)] py-[var(--sp-3)] shadow-[var(--shadow-lg)]`}
    >
      <p className="min-w-0 flex-1 text-[length:var(--text-sm)]">{toast.message}</p>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => dismiss(toast.id)}
        className="text-[var(--text-muted)] hover:text-[var(--text)]"
      >
        ✕
      </button>
    </div>
  );
}

export function ToastHost() {
  const toasts = useUiStore((state) => state.toasts);
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed bottom-[var(--sp-6)] right-[var(--sp-6)] z-[60] flex flex-col items-end gap-[var(--sp-2)]">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
