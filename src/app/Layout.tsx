import { AnimatePresence, motion } from "motion/react";
import { Outlet, useLocation } from "react-router-dom";
import type { CSSProperties } from "react";

import { NavTabs } from "./NavTabs";
import { TitleBar } from "./TitleBar";
import { useUiStore } from "../store/uiStore";

export function Layout() {
  const location = useLocation();
  const search = useUiStore((state) => state.search);
  const setSearch = useUiStore((state) => state.setSearch);

  const pageTransition: CSSProperties = {
    height: "100%",
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg)] text-[var(--text)]">
      <TitleBar />
      <header className="flex shrink-0 items-center gap-[var(--sp-4)] border-b border-[var(--border)] px-[var(--sp-6)]">
        <NavTabs />
        <div className="ml-auto flex items-center gap-[var(--sp-3)]">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search games"
            aria-label="Search games"
            className="w-56 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-1)] px-[var(--sp-3)] py-[var(--sp-2)] text-[var(--text-sm)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
          />
          <button
            type="button"
            disabled
            title="Add Game — available in the next build"
            className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[var(--text-sm)] font-semibold text-white opacity-50"
          >
            Add Game
          </button>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-auto px-[var(--sp-6)] py-[var(--sp-6)]">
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
    </div>
  );
}
