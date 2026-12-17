/**
 * Animation / UI primitives for the Stash docs site.
 *
 * Timing summary (all via `motion`):
 * - PillNavItem: shared-layout pill, spring stiffness 520 / damping 42 / mass 0.9.
 * - SkeletonHandoff: skeleton exit 0.18s -> content enter 0.35s with 0.06s stagger.
 * - OriginAwareMenu: open 0.28s ease [0.22, 1, 0.36, 1] from the anchor button,
 *   close 0.18s. Scale 0.92 -> 1 + opacity + y + clip-path circle from anchor.
 * - ExpandingSearch: width 40px -> 288px over 0.32s ease [0.22, 1, 0.36, 1];
 *   dropdown 0.18s scale/opacity from top-right.
 *
 * `prefers-reduced-motion` (via useReducedMotion) collapses movement/blur/scale
 * to opacity-only (or near-instant) transitions.
 *
 * Colours/borders/radii come from CSS variables defined by the main stylesheet:
 * --bg, --surface-1, --surface-2, --surface-hover, --text, --text-muted,
 * --text-faint, --border, --border-strong, --accent, --accent-bright,
 * --accent-ink, --green, --radius-card.
 */
import { Children, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode, RefObject } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { Variants } from "motion/react";

/* -------------------------------------------------------------------------- */
/* 1. PillNavItem / PillNavGroup — sliding header-nav pill                     */
/* -------------------------------------------------------------------------- */

export interface PillNavItemProps {
  active: boolean;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
}

/**
 * Header nav item. When `active`, a motion.span with the shared
 * `layoutId="header-nav-pill"` renders behind the label; moving `active`
 * between items animates the pill sliding/resizing between them.
 */
export function PillNavItem({ active, onClick, children, className }: PillNavItemProps) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      whileHover={reduceMotion ? undefined : { scale: 1.03 }}
      whileTap={reduceMotion ? undefined : { scale: 0.96 }}
      transition={{ type: "spring", stiffness: 520, damping: 42, mass: 0.9 }}
      className={[
        "relative rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors duration-200",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
        active
          ? "text-[var(--accent-ink)]"
          : "text-[var(--text-muted)] hover:text-[var(--text)]",
        className ?? "",
      ].join(" ")}
    >
      {active && (
        <motion.span
          layoutId="header-nav-pill"
          transition={{ type: "spring", stiffness: 520, damping: 42, mass: 0.9 }}
          className="absolute inset-0 rounded-full bg-[var(--accent)] shadow-sm ring-1 ring-black/5"
        />
      )}
      <span className="relative z-10">{children}</span>
    </motion.button>
  );
}

export interface PillNavGroupProps {
  children: ReactNode;
  className?: string;
}

/** Simple flex wrapper for a set of PillNavItems sharing one layout pill. */
export function PillNavGroup({ children, className }: PillNavGroupProps) {
  return <div className={["flex items-center gap-1", className ?? ""].join(" ")}>{children}</div>;
}

/* -------------------------------------------------------------------------- */
/* 2. SkeletonBlock / PageSkeleton / SkeletonHandoff                           */
/* -------------------------------------------------------------------------- */

export interface SkeletonBlockProps {
  className?: string;
}

/** Single pulsing placeholder block. Size/shape via `className`. */
export function SkeletonBlock({ className }: SkeletonBlockProps) {
  return (
    <div
      aria-hidden="true"
      className={[
        "animate-pulse rounded-[var(--radius-card)] bg-[var(--surface-2)]",
        className ?? "",
      ].join(" ")}
    />
  );
}

export interface PageSkeletonProps {
  variant?: "docs" | "home";
}

/** Realistic whole-page skeleton: docs article layout or home hero + cards. */
export function PageSkeleton({ variant = "docs" }: PageSkeletonProps) {
  if (variant === "home") {
    return (
      <div aria-hidden="true" className="w-full">
        <div className="mx-auto flex max-w-3xl flex-col items-center px-4 pt-16 text-center sm:px-6 sm:pt-24">
          <SkeletonBlock className="h-6 w-40 rounded-full" />
          <SkeletonBlock className="mt-6 h-11 w-4/5 max-w-xl" />
          <SkeletonBlock className="mt-3 h-11 w-3/5 max-w-md" />
          <SkeletonBlock className="mt-6 h-4 w-2/3 max-w-lg" />
          <SkeletonBlock className="mt-2 h-4 w-1/2 max-w-md" />
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <SkeletonBlock className="h-11 w-36 rounded-full" />
            <SkeletonBlock className="h-11 w-32 rounded-full" />
          </div>
          <SkeletonBlock className="mt-14 h-56 w-full max-w-2xl sm:h-72" />
        </div>
        <div className="mx-auto grid max-w-5xl gap-4 px-4 py-16 sm:grid-cols-3 sm:px-6">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-1)] p-5"
            >
              <SkeletonBlock className="h-10 w-10" />
              <SkeletonBlock className="mt-4 h-4 w-3/4" />
              <SkeletonBlock className="mt-3 h-3 w-full" />
              <SkeletonBlock className="mt-2 h-3 w-5/6" />
              <SkeletonBlock className="mt-2 h-3 w-2/3" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div aria-hidden="true" className="w-full">
      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <SkeletonBlock className="h-3 w-24 rounded-full" />
        <SkeletonBlock className="mt-4 h-9 w-3/4" />
        <SkeletonBlock className="mt-3 h-5 w-1/2" />
        <div className="mt-8 space-y-2.5">
          <SkeletonBlock className="h-4 w-full" />
          <SkeletonBlock className="h-4 w-11/12" />
          <SkeletonBlock className="h-4 w-full" />
          <SkeletonBlock className="h-4 w-4/6" />
        </div>
        <SkeletonBlock className="mt-10 h-6 w-1/3" />
        <div className="mt-4 space-y-2.5">
          <SkeletonBlock className="h-4 w-10/12" />
          <SkeletonBlock className="h-4 w-full" />
          <SkeletonBlock className="h-4 w-3/5" />
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-1)] p-5"
            >
              <SkeletonBlock className="h-4 w-2/3" />
              <SkeletonBlock className="mt-3 h-3 w-full" />
              <SkeletonBlock className="mt-2 h-3 w-4/5" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export interface SkeletonHandoffProps {
  /**
   * When explicitly `true`, the skeleton stays. When it flips true -> false
   * (or is false/undefined on mount), the skeleton is shown for `delay` ms,
   * then exits and the content enters.
   */
  loading?: boolean;
  /** Skeleton to show while waiting. Defaults to `<PageSkeleton variant="docs" />`. */
  skeleton?: ReactNode;
  /** Real content revealed after the handoff. */
  children: ReactNode;
  /** Minimum skeleton display time in ms before revealing content. `0` skips the skeleton. Default 350. */
  delay?: number;
}

/**
 * Skeleton -> content handoff.
 *
 * Sequence: skeleton visible (minimum `delay` ms after mount, or after
 * `loading` becomes false) -> skeleton fades/scales to 0.99 + blurs out over
 * 0.18s -> content fades/slides/blurs in over 0.35s, staggering direct
 * children by 0.06s when there are several. `AnimatePresence mode="wait"`
 * guarantees the two never overlap. If `loading` is explicitly true the
 * skeleton is kept indefinitely; flipping it back to false re-runs the timer.
 * With `delay={0}` (and `loading` not true) no skeleton is shown at all.
 */
export function SkeletonHandoff({ loading, skeleton, children, delay = 350 }: SkeletonHandoffProps) {
  const reduceMotion = useReducedMotion();
  const [timerDone, setTimerDone] = useState<boolean>(delay <= 0);

  useEffect(() => {
    if (loading === true) {
      setTimerDone(false);
      return;
    }
    if (delay <= 0) {
      setTimerDone(true);
      return;
    }
    setTimerDone(false);
    const timer = window.setTimeout(() => setTimerDone(true), delay);
    return () => window.clearTimeout(timer);
  }, [loading, delay]);

  const showSkeleton = loading === true || !timerDone;

  const contentContainerVariants: Variants = {
    hidden: {},
    show: {
      transition: {
        staggerChildren: reduceMotion ? 0 : 0.06,
        delayChildren: 0.02,
      },
    },
  };

  const contentItemVariants: Variants = {
    hidden: {
      opacity: 0,
      y: reduceMotion ? 0 : 10,
      filter: reduceMotion ? "blur(0px)" : "blur(4px)",
    },
    show: {
      opacity: 1,
      y: 0,
      filter: "blur(0px)",
      transition: { duration: reduceMotion ? 0.01 : 0.35, ease: [0.22, 1, 0.36, 1] },
    },
  };

  const childArray = Children.toArray(children);

  const content =
    childArray.length > 1 ? (
      <motion.div key="content" variants={contentContainerVariants} className="w-full">
        {childArray.map((child, index) => (
          <motion.div key={index} variants={contentItemVariants}>
            {child}
          </motion.div>
        ))}
      </motion.div>
    ) : (
      <motion.div key="content" variants={contentContainerVariants} className="w-full">
        <motion.div variants={contentItemVariants}>{children}</motion.div>
      </motion.div>
    );

  return (
    <AnimatePresence mode="wait" initial={false}>
      {showSkeleton ? (
        <motion.div
          key="skeleton"
          initial={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          exit={{
            opacity: 0,
            scale: reduceMotion ? 1 : 0.99,
            filter: reduceMotion ? "blur(0px)" : "blur(4px)",
          }}
          transition={{ duration: reduceMotion ? 0.01 : 0.18, ease: "easeOut" }}
          aria-hidden="true"
        >
          {skeleton ?? <PageSkeleton />}
        </motion.div>
      ) : (
        <motion.div
          key="content"
          initial="hidden"
          animate="show"
          exit={{ opacity: 0, y: reduceMotion ? 0 : -6, transition: { duration: 0.18, ease: "easeIn" } }}
          className="w-full"
        >
          {content}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. OriginAwareMenu — menu opening from the hamburger/anchor button          */
/* -------------------------------------------------------------------------- */

export interface OriginAwareMenuProps {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

/**
 * Menu that grows out of its anchor button (e.g. the header hamburger).
 *
 * The panel is fixed at top 76px / right 16px. On open (and on resize/scroll
 * while open) the anchor centre is measured; `transform-origin` and the
 * clip-path circle are placed at that point relative to the panel
 * (`calc(100% - rightOffset)` horizontally, anchor-centre-y minus 76px
 * vertically). Animation: clip-path circle 0px -> covering radius, scale
 * 0.92 -> 1, opacity, y 0.28s ease [0.22, 1, 0.36, 1]; exit 0.18s.
 * Reduced motion: opacity only. Clicking the overlay or pressing Escape closes.
 */
export function OriginAwareMenu({ open, anchorRef, onClose, children, className }: OriginAwareMenuProps) {
  const reduceMotion = useReducedMotion();
  const [origin, setOrigin] = useState<{ rightOffset: number; yOffset: number; radius: number } | null>(null);

  const measure = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    setOrigin({
      // Panel sits at right: 16px, so the anchor centre is this far left of
      // the panel's right edge: viewportW - anchorCenterX - 16.
      rightOffset: Math.max(0, window.innerWidth - centerX - 16),
      // Panel top is 76px; the anchor centre may sit above it (negative).
      yOffset: centerY - 76,
      // Large enough that the final circle covers the whole ~380px-wide panel
      // even at maximum height (viewport height minus the 76px header offset).
      radius: Math.hypot(380, window.innerHeight) + 40,
    });
  }, [anchorRef]);

  useEffect(() => {
    if (!open) return;
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const originPoint = origin
    ? `calc(100% - ${origin.rightOffset}px) ${origin.yOffset}px`
    : "calc(100% - 32px) 8px";
  const radius = origin?.radius ?? 900;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="menu-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px]"
            aria-hidden="true"
          />
          <motion.div
            key="menu-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            initial={
              reduceMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.92, y: -6, clipPath: `circle(0px at ${originPoint})` }
            }
            animate={
              reduceMotion
                ? { opacity: 1 }
                : {
                    opacity: 1,
                    scale: 1,
                    y: 0,
                    clipPath: `circle(${radius}px at ${originPoint})`,
                  }
            }
            exit={
              reduceMotion
                ? { opacity: 0, transition: { duration: 0.12 } }
                : {
                    opacity: 0,
                    scale: 0.92,
                    y: -6,
                    clipPath: `circle(0px at ${originPoint})`,
                    transition: { duration: 0.18, ease: "easeIn" },
                  }
            }
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: originPoint }}
            className={[
              "fixed right-4 top-[76px] z-50 max-h-[calc(100dvh-96px)] w-[min(88vw,360px)] overflow-y-auto",
              "rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-1)] p-3 shadow-2xl shadow-black/30",
              className ?? "",
            ].join(" ")}
          >
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. ExpandingSearch — icon button that expands into a combobox search        */
/* -------------------------------------------------------------------------- */

export interface SearchItem {
  id: string;
  title: string;
  category: string;
  route: string;
  keywords?: string;
}

export interface ExpandingSearchProps {
  items: SearchItem[];
  onNavigate: (item: SearchItem) => void;
  placeholder?: string;
  /**
   * Single key used with Cmd (macOS) / Ctrl (elsewhere) to toggle the search
   * open/closed from anywhere. Defaults to "k" (the ⌘K hint chip).
   */
  autoFocusKey?: string;
}

export interface SearchIconProps {
  className?: string;
}

/** Inline magnifier SVG. */
export function SearchIcon({ className }: SearchIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className ?? "h-5 w-5"}
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

/**
 * Collapsed: circular magnifier button (+ ⌘K hint chip on sm+ screens).
 * Expanded: pill animates 40px -> 288px wide (capped at min(72vw, 288px))
 * over 0.32s ease [0.22, 1, 0.36, 1], input autofocuses, and typing filters
 * `items` (title/category/keywords, case-insensitive) into a dropdown that
 * drops from the top-right. Arrow keys move the active result, Enter selects,
 * Escape collapses, clicking outside collapses, selecting navigates then
 * collapses. Cmd/Ctrl + `autoFocusKey` (default "k") toggles from anywhere.
 */
export function ExpandingSearch({ items, onNavigate, placeholder, autoFocusKey }: ExpandingSearchProps) {
  const reduceMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const [focused, setFocused] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listId = `${useId().replace(/[^a-zA-Z0-9_-]/g, "")}-results`;

  const shortcutKey = (autoFocusKey?.trim().toLowerCase() || "k").slice(0, 1);

  const expandSearch = useCallback(() => {
    setExpanded(true);
  }, []);

  const collapseSearch = useCallback((refocus = false) => {
    setExpanded(false);
    setFocused(false);
    setQuery("");
    setActiveIndex(0);
    if (refocus) {
      // The circular button remounts once collapsed; focus it on the next tick.
      window.setTimeout(() => buttonRef.current?.focus({ preventScroll: true }), 0);
    }
  }, []);

  // Autofocus the input whenever the search opens.
  useEffect(() => {
    if (expanded) inputRef.current?.focus({ preventScroll: true });
  }, [expanded]);

  // Cmd/Ctrl + shortcut key toggles the search from anywhere.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === shortcutKey) {
        event.preventDefault();
        if (expanded) {
          collapseSearch(true);
        } else {
          expandSearch();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcutKey, expanded, expandSearch, collapseSearch]);

  // Click outside collapses.
  useEffect(() => {
    if (!expanded) return;
    const onMouseDown = (event: MouseEvent) => {
      const root = rootRef.current;
      if (root && event.target instanceof Node && !root.contains(event.target)) {
        collapseSearch();
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [expanded, collapseSearch]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) =>
      [item.title, item.category, item.keywords ?? ""].some((field) =>
        field.toLowerCase().includes(needle),
      ),
    );
  }, [items, query]);

  const displayItems = query.trim() ? filtered : filtered.slice(0, 8);
  const safeActiveIndex = displayItems.length > 0 ? Math.min(activeIndex, displayItems.length - 1) : 0;
  const activeItem = displayItems[safeActiveIndex];
  const dropdownVisible = expanded && (focused || query.trim().length > 0);

  const selectItem = useCallback(
    (item: SearchItem) => {
      onNavigate(item);
      collapseSearch(true);
    },
    [onNavigate, collapseSearch],
  );

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      collapseSearch(true);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) => Math.min(current + 1, Math.max(0, displayItems.length - 1)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter") {
      if (activeItem) {
        event.preventDefault();
        selectItem(activeItem);
      }
    }
  };

  return (
    <div ref={rootRef} className="relative flex shrink-0 items-center gap-2">
      <motion.div
        initial={false}
        animate={{ width: expanded ? 288 : 40 }}
        transition={{ duration: reduceMotion ? 0.01 : 0.32, ease: [0.22, 1, 0.36, 1] }}
        className={[
          "flex h-10 max-w-[min(72vw,288px)] items-center overflow-hidden rounded-full border bg-[var(--surface-1)]",
          expanded
            ? "border-[var(--border-strong)] shadow-lg shadow-black/20"
            : "border-[var(--border)]",
        ].join(" ")}
      >
        {!expanded ? (
          <motion.button
            ref={buttonRef}
            type="button"
            aria-label="Search"
            aria-expanded={false}
            onClick={expandSearch}
            whileHover={reduceMotion ? undefined : { scale: 1.06 }}
            whileTap={reduceMotion ? undefined : { scale: 0.94 }}
            className="grid h-full w-full shrink-0 place-items-center text-[var(--text-muted)] transition-colors hover:text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <SearchIcon className="h-5 w-5 shrink-0" />
          </motion.button>
        ) : (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduceMotion ? 0.01 : 0.18 }}
            className="flex w-full min-w-0 items-center"
          >
            <SearchIcon className="ml-3.5 h-4 w-4 shrink-0 text-[var(--text-faint)]" />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-label="Search"
              aria-expanded={dropdownVisible}
              aria-controls={listId}
              aria-activedescendant={
                dropdownVisible && activeItem ? `${listId}-option-${safeActiveIndex}` : undefined
              }
              autoComplete="off"
              spellCheck={false}
              value={query}
              placeholder={placeholder ?? "Search docs…"}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onInputKeyDown}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              className="min-w-0 flex-1 bg-transparent px-2.5 text-sm text-[var(--text)] outline-none placeholder:text-[var(--text-faint)]"
            />
            <button
              type="button"
              aria-label={query ? "Clear search" : "Close search"}
              // preventDefault keeps input focus so the click lands before blur.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (query) {
                  setQuery("");
                  inputRef.current?.focus({ preventScroll: true });
                } else {
                  collapseSearch(true);
                }
              }}
              className="mr-2 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
                focusable="false"
                className="h-3.5 w-3.5"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </motion.div>
        )}
      </motion.div>

      {!expanded && (
        <kbd
          aria-hidden="true"
          className="hidden items-center rounded-md border border-[var(--border)] bg-[var(--surface-1)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-faint)] sm:inline-flex"
        >
          ⌘{shortcutKey.toUpperCase()}
        </kbd>
      )}

      <AnimatePresence>
        {dropdownVisible && (
          <motion.div
            key="search-results"
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -4 }}
            style={{ transformOrigin: "top right" }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              reduceMotion
                ? { opacity: 0, transition: { duration: 0.1 } }
                : { opacity: 0, scale: 0.96, y: -4, transition: { duration: 0.15, ease: "easeIn" } }
            }
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="absolute right-0 top-[calc(100%+8px)] z-50 w-[min(88vw,340px)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-1)] shadow-2xl shadow-black/30"
          >
            {displayItems.length > 0 ? (
              <ul
                id={listId}
                role="listbox"
                aria-label="Search results"
                className="max-h-[320px] overflow-y-auto p-1.5"
              >
                {displayItems.map((item, index) => (
                  <li
                    key={item.id}
                    id={`${listId}-option-${index}`}
                    role="option"
                    aria-selected={index === safeActiveIndex}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      selectItem(item);
                    }}
                    className={[
                      "flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2",
                      index === safeActiveIndex ? "bg-[var(--surface-hover)]" : "",
                    ].join(" ")}
                  >
                    <span className="min-w-0 truncate text-sm text-[var(--text)]">{item.title}</span>
                    <span className="shrink-0 text-[10px] font-medium uppercase tracking-wider text-[var(--text-faint)]">
                      {item.category}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status" className="px-4 py-5 text-center text-sm text-[var(--text-muted)]">
                No results for “{query.trim()}”
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
