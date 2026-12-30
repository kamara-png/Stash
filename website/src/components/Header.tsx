import { useMemo, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ExpandingSearch, OriginAwareMenu, PillNavItem } from "./anim/ui";
import type { SearchItem } from "./anim/ui";
import { DOCS } from "../content/docs";
import { RELEASES_LATEST_URL, REPO_URL } from "../lib/site";

const NAV = [
  { to: "/", label: "Home", match: (p: string) => p === "/" },
  { to: "/docs", label: "Documentation", match: (p: string) => p.startsWith("/docs") },
  { to: "/#features", label: "Features", match: () => false },
  { to: "/#faq", label: "FAQ", match: () => false },
];

export function Header() {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const burgerRef = useRef<HTMLButtonElement>(null);

  const searchItems = useMemo<SearchItem[]>(
    () => [
      ...DOCS.map((d) => ({
        id: `doc-${d.slug}`,
        title: d.title,
        category: d.category,
        route: `/docs/${d.slug}`,
        keywords: `${d.keywords} ${d.summary}`,
      })),
      { id: "home", title: "Overview", category: "Home", route: "/", keywords: "stash launcher home" },
      { id: "features", title: "Features", category: "Home", route: "/#features", keywords: "features scanner artwork playtime controller news backups emulation rom emulator stash input virtual pad" },
      { id: "download", title: "Download Stash", category: "Home", route: "/#download", keywords: "download install windows installer update" },
      { id: "faq", title: "FAQ", category: "Home", route: "/#faq", keywords: "faq questions help troubleshooting" },
    ],
    [],
  );

  const onSearchNavigate = (item: SearchItem) => {
    setMenuOpen(false);
    if (item.route.includes("#")) {
      const [path, anchor] = item.route.split("#");
      navigate(path || "/");
      // Let the route render first, then scroll to the anchor.
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" }),
        ),
      );
    } else {
      navigate(item.route);
    }
  };

  const isActive = (item: (typeof NAV)[number]) =>
    item.match(pathname) || (item.to.includes("#") && hash === item.to.split("#")[1] ? true : false) ||
    (item.to === "/#features" && hash === "#features") ||
    (item.to === "/#faq" && hash === "#faq");

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-[var(--border)] bg-[rgba(11,11,11,0.82)] backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex shrink-0 items-center gap-2.5" aria-label="Stash home">
          <img src="/logo.svg" alt="" className="h-8 w-8 drop-shadow-[0_2px_10px_rgba(255,255,255,0.25)]" />
          <span className="text-display text-xl tracking-tight text-[var(--text)]">Stash</span>
        </Link>

        {/* Desktop nav with sliding tap pill */}
        <nav className="ml-6 hidden items-center gap-1 lg:flex" aria-label="Primary">
          {NAV.map((item) => (
            <PillNavItem key={item.label} active={isActive(item)} onClick={() => navigate(item.to)}>
              {item.label}
            </PillNavItem>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <ExpandingSearch items={searchItems} onNavigate={onSearchNavigate} placeholder="Search the docs…" />

          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            aria-label="Stash on GitHub"
            className="hidden h-10 w-10 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-white sm:flex"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55v-2.17c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.59.23 2.76.11 3.05.74.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 1.28.54.88 1.54.41.88 1.8 0 .41-.01.91-.01 2.07 0 .55.2 1.13.79.94A10.52 10.52 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
            </svg>
          </a>

          <a
            href={RELEASES_LATEST_URL}
            target="_blank"
            rel="noreferrer"
            className="hidden items-center gap-2 rounded-[3px] bg-[var(--green)] px-4 py-2 text-sm font-bold text-white shadow-[0_0_24px_rgba(93,161,48,0.35)] transition hover:bg-[var(--green-bright)] md:inline-flex"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12m0 0 4.5-4.5M12 15 7.5 10.5M4 20h16" />
            </svg>
            Download
          </a>

          {/* Mobile hamburger: the origin anchor for OriginAwareMenu */}
          <button
            ref={burgerRef}
            type="button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text)] transition hover:bg-[var(--surface-2)] lg:hidden"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              {menuOpen ? <path d="M5 5l14 14M19 5L5 19" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      <NavLink to="/" className="sr-only" aria-hidden="true" tabIndex={-1} />
      <OriginAwareMenu open={menuOpen} anchorRef={burgerRef} onClose={() => setMenuOpen(false)}>
        <nav className="flex flex-col gap-1 p-3" aria-label="Mobile">
          {NAV.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setMenuOpen(false);
                navigate(item.to);
              }}
              className={`rounded-[3px] px-4 py-3 text-left text-base font-semibold transition ${
                isActive(item)
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "text-[var(--text)] hover:bg-[var(--surface-2)]"
              }`}
            >
              {item.label}
            </button>
          ))}
          <a
            href={RELEASES_LATEST_URL}
            target="_blank"
            rel="noreferrer"
            onClick={() => setMenuOpen(false)}
            className="mt-2 flex items-center justify-center gap-2 rounded-[3px] bg-[var(--green)] px-4 py-3 text-base font-bold text-white"
          >
            Download for Windows
          </a>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            onClick={() => setMenuOpen(false)}
            className="flex items-center justify-center rounded-[3px] px-4 py-3 text-base font-semibold text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-white"
          >
            View on GitHub
          </a>
        </nav>
      </OriginAwareMenu>
    </header>
  );
}
