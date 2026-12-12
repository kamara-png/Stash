import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import { NavLink, useNavigate } from "react-router-dom";

import { captureFocus, focusFirstInGroup, restoreFocus } from "../controller/registry";
import { useFocusable } from "../controller/useFocusable";
import { api } from "../lib/api";
import { useUiStore } from "../store/uiStore";

const items = [
  { to: "/library", label: "Library" },
  { to: "/news", label: "News" },
  { to: "/settings", label: "Settings" },
] as const;

function DrawerItem({
  to,
  label,
  onNavigate,
}: {
  to: string;
  label: string;
  onNavigate: () => void;
}) {
  const navigate = useNavigate();
  const { ref, focused } = useFocusable({
    id: `tab-${to}`,
    group: "tabs",
    onSelect: () => {
      navigate(to);
      onNavigate();
    },
  });

  return (
    <NavLink
      ref={ref as React.RefObject<HTMLAnchorElement>}
      to={to}
      onClick={onNavigate}
      data-focusable="true"
      className={({ isActive }) =>
        `block rounded-[var(--radius-card)] px-[var(--sp-4)] py-[var(--sp-3)] text-[var(--text-lg)] font-semibold transition-colors ${
          isActive
            ? "bg-[var(--surface-2)] text-[var(--text)] shadow-[inset_3px_0_0_var(--accent)]"
            : "text-[var(--text-muted)] hover:bg-[var(--surface-1)] hover:text-[var(--text)]"
        } ${focused ? "focus-ring" : ""}`
      }
    >
      {label}
    </NavLink>
  );
}

/**
 * Steam-Big-Picture-style quick menu: a drawer from the left holding the
 * main navigation, Big Picture and the version.
 */
export function NavDrawer() {
  const open = useUiStore((state) => state.drawerOpen);
  const setOpen = useUiStore((state) => state.setDrawerOpen);
  const bigPicture = useUiStore((state) => state.bigPicture);
  const toggleBigPicture = useUiStore((state) => state.toggleBigPicture);
  const { data: version } = useQuery({
    queryKey: ["appVersion"],
    queryFn: api.getAppVersion,
  });

  useEffect(() => {
    if (!open) return;
    const previous = captureFocus();
    // Items register in their own effects, which run before this one.
    const timer = window.setTimeout(() => focusFirstInGroup("tabs"), 0);
    return () => {
      window.clearTimeout(timer);
      restoreFocus(previous);
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.div
            className="absolute inset-0 bg-black/60"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => setOpen(false)}
          />
          <motion.aside
            role="dialog"
            aria-label="Menu"
            className="absolute inset-y-0 left-0 flex w-[min(340px,80vw)] flex-col gap-[var(--sp-2)] border-r border-[var(--border-strong)] bg-[var(--surface-1)] p-[var(--sp-4)] shadow-[var(--shadow-lg)]"
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: "-100%" }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex items-center gap-[var(--sp-2)] px-[var(--sp-2)] pb-[var(--sp-2)]">
              <div className="grid h-9 w-9 place-items-center rounded-[10px] bg-gradient-to-br from-[var(--accent)] to-[#7c4dff] font-[var(--font-display)] text-[20px] font-extrabold text-[var(--accent-ink)]">
                S
              </div>
              <span className="text-display text-[var(--text-xl)]">Stash</span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setOpen(false)}
                className="ml-auto rounded-[var(--radius-sm)] px-[var(--sp-2)] py-[var(--sp-1)] text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
              >
                ✕
              </button>
            </div>

            <nav aria-label="Main navigation" className="flex flex-col gap-[var(--sp-1)]">
              {items.map((item) => (
                <DrawerItem
                  key={item.to}
                  to={item.to}
                  label={item.label}
                  onNavigate={() => setOpen(false)}
                />
              ))}
            </nav>

            <div className="mt-auto flex flex-col gap-[var(--sp-1)]">
              <button
                type="button"
                onClick={toggleBigPicture}
                className="rounded-[var(--radius-card)] px-[var(--sp-4)] py-[var(--sp-3)] text-left text-[var(--text-base)] font-semibold text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
              >
                {bigPicture ? "Exit Big Picture" : "Big Picture mode"}
              </button>
              <p className="px-[var(--sp-4)] text-[var(--text-xs)] text-[var(--text-faint)]">
                Stash {version ?? ""}
              </p>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
