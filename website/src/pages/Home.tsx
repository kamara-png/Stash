import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { APP_VERSION, RELEASES_URL, REPO_URL } from "../lib/site";

const EASE = [0.22, 1, 0.36, 1] as const;

function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.55, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

/* ------------------------------ screenshots ------------------------------ */

const SHOTS = [
  {
    src: "/screenshots/home.webp",
    alt: "Stash Big Art home screen: the selected game's artwork fills the screen above a Recently Played carousel",
    title: "Big Art home",
    text: "The selected game's art fills the screen; focus a cover and the backdrop follows.",
    to: "/docs/library-and-home",
  },
  {
    src: "/screenshots/library.webp",
    alt: "Stash Library grid with sort pills (Recently played, A to Z, Most played) and filter pills (All games, Favorites, Unplayed, Backlog, Completed)",
    title: "Library grid",
    text: "Sorts, filters, collections, ratings and completion status across your whole library.",
    to: "/docs/library-and-home",
  },
  {
    src: "/screenshots/game-page.webp",
    alt: "Stash game page with full-bleed artwork, Ready to play and the green PLAY button",
    title: "Game page",
    text: "One place for PLAY, playtime, launch presets, save backups and artwork.",
    to: "/docs/game-page",
  },
];

function ScreenshotCarousel() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const shot = SHOTS[index];

  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => setIndex((s) => (s + 1) % SHOTS.length), 5000);
    return () => window.clearInterval(id);
  }, [paused, index]);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="relative aspect-[16/9] overflow-hidden rounded-[3px] border border-[var(--border-strong)] bg-[var(--surface-1)] shadow-[0_32px_90px_rgba(0,0,0,0.65)]">
        <AnimatePresence mode="popLayout">
          <motion.img
            key={shot.src}
            src={shot.src}
            alt={shot.alt}
            className="absolute inset-0 h-full w-full object-cover object-top"
            initial={{ opacity: 0, scale: 1.02 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease: "easeInOut" }}
          />
        </AnimatePresence>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-[linear-gradient(to_top,rgba(11,11,11,0.88),transparent)]" />
        <AnimatePresence mode="wait">
          <motion.div
            key={shot.title}
            className="absolute bottom-0 left-0 max-w-md p-4 sm:p-5"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.35, ease: EASE }}
          >
            <p className="text-display text-lg text-white drop-shadow sm:text-xl">{shot.title}</p>
            <p className="mt-0.5 hidden text-sm leading-snug text-white/85 drop-shadow sm:block">{shot.text}</p>
          </motion.div>
        </AnimatePresence>
        <Link
          to={shot.to}
          className="absolute right-4 bottom-4 hidden rounded-[3px] bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent-ink)] transition hover:bg-white sm:block"
        >
          Read the guide →
        </Link>
      </div>

      <div className="mt-3 flex items-center justify-center gap-2" role="tablist" aria-label="Screenshots">
        {SHOTS.map((s, i) => {
          const active = i === index;
          return (
            <button
              key={s.src}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={`Show screenshot: ${s.title}`}
              onClick={() => setIndex(i)}
              className="relative h-7 overflow-hidden rounded-[3px] transition"
              style={{
                outline: active ? "3px solid #ffffff" : "1px solid var(--border-strong)",
                outlineOffset: "2px",
                transform: active ? "scale(1.04)" : "scale(1)",
              }}
            >
              <img src={s.src} alt="" className="h-full w-14 object-cover object-top sm:w-20" loading="lazy" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------- features -------------------------------- */

const FEATURES: { title: string; text: string; to: string; icon: React.ReactNode }[] = [
  {
    title: "Big Art home",
    text: "Your most recent game's art fills the screen, with a Recently Played carousel pinned to the bottom. Opens fullscreen in Big Picture scale, 10-foot first.",
    to: "/docs/library-and-home",
    icon: <path d="M4 5h16M4 5v14h16V5M8 15l2.5-3 2 2.5L15 12l1.5 3" />,
  },
  {
    title: "Import in seconds",
    text: "Scan your Steam and Epic libraries or a folder, tick what you want, done. Or add an .exe, shortcut or launcher link by hand: duplicates are refused, never silently doubled.",
    to: "/docs/adding-games",
    icon: <path d="M12 4v10m0 0 4-4m-4 4-4-4M5 20h14" />,
  },
  {
    title: "Emulation and ROMs",
    text: "New in 0.5.0: add a ROM file, pick the emulator you already use (RetroArch, Dolphin, PCSX2, PPSSPP and more), and play. Stash launches the emulator with your ROM and tracks playtime like any other game.",
    to: "/docs/emulation",
    icon: <><rect x="4" y="6" width="16" height="13" rx="1" /><path d="M8 6v3M12 6v3M16 6v3M8 15h8" /></>,
  },
  {
    title: "Artwork that looks after itself",
    text: "Covers, horizontal covers, banners, logos and icons from SteamGridDB. A bundled key works out of the box, your own free key is optional. Swap any tile for a local image, or promote a screenshot to hero art.",
    to: "/docs/artwork",
    icon: <><rect x="4" y="5" width="16" height="14" rx="1" /><circle cx="9" cy="10" r="1.6" /><path d="m4 17 5-4 4 3 3-2 4 3" /></>,
  },
  {
    title: "Playtime, handled",
    text: "Sessions tracked automatically, sleep time excluded, crashes recovered with at most 30 seconds lost. Optionally track games you launched outside Stash too.",
    to: "/docs/game-page",
    icon: <><circle cx="12" cy="12" r="8.5" /><path d="M12 8v4.5l3 2" /></>,
  },
  {
    title: "News without the noise",
    text: "Official Steam announcements and web coverage per game, unread dots for official news, cached for offline reading with a “Last updated” note.",
    to: "/docs/news",
    icon: <path d="M5 5h13v14H5zM18 9h2v10H5M8 9h7M8 13h7M8 17h4" />,
  },
  {
    title: "Organise your way",
    text: "Collections, tags, 0–5 star ratings, completion status (backlog to completed), notes and favourites, plus sorts and filters across the whole library.",
    to: "/docs/library-and-home",
    icon: <path d="M4 6h7M4 12h7M4 18h7M14 6h6M14 12h6M14 18h6" />,
  },
  {
    title: "Controller-first",
    text: "Full gamepad, keyboard and mouse navigation with Xbox, PlayStation and generic glyphs that follow your pad, an on-screen keyboard, rumble and interface sounds.",
    to: "/docs/controller-and-big-picture",
    icon: <><path d="M7 8h10a5 5 0 0 1 5 5c0 2-1.2 3.5-3 3.5-1 0-1.8-.5-2.4-1.2H7.4c-.6.7-1.4 1.2-2.4 1.2-1.8 0-3-1.5-3-3.5A5 5 0 0 1 7 8Z" /><path d="M7.5 11v3M6 12.5h3M16 11h.01M18 13.5h.01" /></>,
  },
  {
    title: "Stash Input (optional)",
    text: "Per-game keyboard and mouse to virtual Xbox 360 pad profiles for games with no pad support, built for offline and single-player play. Off by default, with a clear anti-cheat warning before use online. Ctrl+Alt+F10 is the panic stop.",
    to: "/docs/stash-input",
    icon: <><rect x="3" y="7" width="18" height="10" rx="1" /><path d="M6.5 10.5h.01M10 10.5h.01M13.5 10.5h.01M17 10.5h.01M7 14h10" /></>,
  },
  {
    title: "Backups and stats",
    text: "Daily library backups, automatic save snapshots before launch, full backup bundles with artwork, a library health check, and a “Pick from my backlog” decider on the Stats page.",
    to: "/docs/settings-tray-and-data",
    icon: <path d="M5 4h11l3 3v13H5zM9 4v5h8M9 20v-6h6v6" />,
  },
];
const FAQS: { q: string; a: string }[] = [
  { q: "Is Stash a store? Does it download games?", a: "No. Stash does not sell, download or install games. You add games that are already on your PC (or import them with the scanner), and Stash handles artwork, launching, playtime and news." },
  { q: "Which platforms does it support?", a: "Windows 10 or 11 (x64), with the WebView2 runtime (present on most Windows 11 installs). Since 0.5.0 Stash also supports emulation: add a ROM file for a system like NES, SNES, Game Boy, N64, GameCube, PS1, PS2 or PSP, pick your own emulator executable, and Stash launches the emulator with that ROM. Stash bundles and downloads no ROMs, cores or emulators." },
  { q: "Do I need an account, or any keys?", a: "No Stash account, no cloud sync and no telemetry, ever. Artwork fetching works out of the box with a bundled SteamGridDB key (since 0.4.6). Using your own free SteamGridDB key is optional and is stored in Windows Credential Manager. Real Steam achievements remain optional behind your own Steam Web API key and SteamID64." },
  { q: "What is Stash Input, and is it safe online?", a: "Stash Input is an optional, off by default tool that maps a game's keyboard and mouse to a virtual Xbox 360 pad, per game. It is designed for offline and single-player games. Stash warns you before use in games with anti-cheat and asks you to confirm, and no tool can guarantee a game or anti-cheat will accept it. Do not rely on it for online play. Ctrl+Alt+F10 stops it immediately." },
  { q: "Does it work offline?", a: "Yes. Launching, playtime, downloaded artwork and cached news keep working offline. News simply shows a “Last updated” note until the next successful refresh." },
  { q: "What controllers and button layouts work?", a: "Xbox, PlayStation and generic pads, plus keyboard and mouse. Button glyphs auto-detect your pad, or you can force Xbox, PlayStation or Generic in Settings. Quick Access opens with F1 or the header avatar; the Xbox Guide button is not bound." },
  { q: "How do updates work, and where is my data?", a: `Stash checks for updates itself: watch for the dot and bell, or use Settings, About, Check for updates. You can install and restart, or close and apply later, and a "What's New" note explains each version. You can also grab the NSIS installer from GitHub Releases. Everything stays local under %APPDATA%\\com.ckay.stash: the SQLite library, artwork, daily backups (last 5) and logs (last 7 days).` },
];

function FaqItem({ q, a, open, onToggle }: { q: string; a: string; open: boolean; onToggle: () => void }) {
  return (
    <div className="border-b border-[var(--border)]">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center justify-between gap-4 py-4 text-left">
        <span className="text-base font-semibold text-[var(--text)]">{q}</span>
        <motion.span animate={{ rotate: open ? 45 : 0 }} transition={{ duration: 0.25, ease: EASE }} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] text-[var(--text-muted)]">
          +
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.32, ease: EASE }}
            className="overflow-hidden"
          >
            <p className="max-w-3xl pb-5 leading-[1.75] text-[var(--text-muted)]">{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------------------------------- page ---------------------------------- */

export function Home() {
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <main>
      {/* Hero */}
      <section className="relative overflow-hidden pt-28 sm:pt-36">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div
            className="mx-auto max-w-3xl text-center"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: EASE }}
          >
            <img src="/logo.svg" alt="" className="mx-auto h-16 w-16 drop-shadow-[0_4px_24px_rgba(255,255,255,0.25)] sm:h-20 sm:w-20" />
            <h1 className="text-display mt-6 text-4xl leading-[1.08] text-[var(--text)] sm:text-6xl">
              Your PC games,
              <br />
              on the big screen.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-[var(--text-muted)]">
              Stash is a fast, beautiful, controller-friendly game launcher for Windows. Bring the games
              you already own, including ROMs you launch through your own emulator: Stash adds the artwork, playtime tracking and news.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <a
                href={RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-[3px] bg-[var(--green)] px-6 py-3 text-base font-bold text-white shadow-[0_0_32px_rgba(93,161,48,0.4)] transition hover:bg-[var(--green-bright)]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3v12m0 0 4.5-4.5M12 15 7.5 10.5M4 20h16" />
                </svg>
                Download for Windows
              </a>
              <Link
                to="/docs/getting-started"
                className="inline-flex items-center gap-2 rounded-[3px] border border-[var(--border-strong)] bg-[var(--surface-1)] px-6 py-3 text-base font-semibold text-[var(--text)] transition hover:bg-[var(--surface-2)]"
              >
                Read the docs
              </Link>
            </div>
            <p className="font-label mt-4 text-xs text-[var(--text-faint)]">
              v{APP_VERSION} · Windows 10/11 (x64) · NSIS installer · updates itself from Settings → About
            </p>
          </motion.div>

          <motion.div
            className="mx-auto mt-12 max-w-5xl sm:mt-16"
            initial={{ opacity: 0, y: 36, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.15, ease: EASE }}
          >
            <ScreenshotCarousel />
            <p className="font-label mt-3 text-center text-xs text-[var(--text-faint)]">
              Real screenshots from Stash. The Big Art home crossfades its artwork behind the whole screen as you move focus.
            </p>
          </motion.div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-24 py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Reveal>
            <p className="font-label text-xs font-bold tracking-[0.16em] text-[var(--text-faint)] uppercase">Features</p>
            <h2 className="text-display mt-2 text-3xl text-[var(--text)] sm:text-4xl">Everything around your games, handled</h2>
            <p className="mt-3 max-w-2xl text-lg text-[var(--text-muted)]">
              No store, no downloads, no cloud sync: Stash launches the games you already own, beautifully.
            </p>
          </Reveal>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f, i) => (
              <Reveal key={f.title} delay={(i % 4) * 0.07}>
                <Link
                  to={f.to}
                  className="group flex h-full flex-col rounded-[3px] border border-[var(--border)] bg-[var(--surface-1)] p-5 transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)]"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-[3px] bg-[var(--surface-2)] text-[var(--accent)] transition group-hover:bg-[var(--accent)] group-hover:text-[var(--accent-ink)]">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      {f.icon}
                    </svg>
                  </span>
                  <span className="text-display mt-4 text-[var(--text)]">{f.title}</span>
                  <span className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">{f.text}</span>
                  <span className="mt-auto pt-4 text-sm font-semibold text-[var(--accent)]">
                    Guide <span aria-hidden="true">→</span>
                  </span>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="border-y border-[var(--border)] bg-[var(--surface-1)] py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Reveal>
            <h2 className="text-display text-3xl text-[var(--text)] sm:text-4xl">Up and running in three steps</h2>
          </Reveal>
          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {[
              { n: "1", title: "Import games you already own", text: "Run the Steam or Epic scan, scan a folder, or add one executable, shortcut or launcher link. For emulation, add a ROM file and pick your emulator instead. Nothing is added until you confirm, and duplicates are skipped.", to: "/docs/adding-games" },
              { n: "2", title: "Artwork works straight away", text: "A bundled SteamGridDB key now works out of the box, so covers, banners and logos download automatically. You can add your own free key in Settings if you prefer. Everything then works offline.", to: "/docs/artwork" },
              { n: "3", title: "Press Play", text: "Stash tracks playtime from the first launch, backs up your saves before each session, and keeps your news fresh in the background.", to: "/docs/game-page" },
            ].map((step, i) => (
              <Reveal key={step.n} delay={i * 0.1}>
                <div className="border-l-2 border-[var(--accent)] pl-5">
                  <span className="text-display text-4xl text-[var(--text-faint)]">{step.n}</span>
                  <h3 className="text-display mt-2 text-xl text-[var(--text)]">{step.title}</h3>
                  <p className="mt-2 leading-relaxed text-[var(--text-muted)]">{step.text}</p>
                  <Link to={step.to} className="mt-3 inline-block text-sm font-semibold text-[var(--accent)] hover:underline">
                    Read the guide →
                  </Link>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-24 py-20 sm:py-28">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <Reveal>
            <p className="font-label text-xs font-bold tracking-[0.16em] text-[var(--text-faint)] uppercase">FAQ</p>
            <h2 className="text-display mt-2 text-3xl text-[var(--text)] sm:text-4xl">Questions, answered</h2>
          </Reveal>
          <Reveal delay={0.1} className="mt-8">
            <div className="border-t border-[var(--border)]">
              {FAQS.map((f, i) => (
                <FaqItem key={f.q} q={f.q} a={f.a} open={openFaq === i} onToggle={() => setOpenFaq(openFaq === i ? -1 : i)} />
              ))}
            </div>
            <p className="mt-6 text-sm text-[var(--text-muted)]">
              Something else? The <Link to="/docs/troubleshooting" className="font-semibold text-[var(--accent)] hover:underline">troubleshooting guide</Link> covers
              launch failures, missing artwork, playtime gaps and corrupted-database recovery.
            </p>
          </Reveal>
        </div>
      </section>

      {/* Download CTA */}
      <section id="download" className="scroll-mt-24 border-t border-[var(--border)] bg-[var(--surface-1)] py-20 sm:py-28">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          <Reveal>
            <img src="/logo.svg" alt="" className="mx-auto h-14 w-14" />
            <h2 className="text-display mt-6 text-3xl text-[var(--text)] sm:text-4xl">Download Stash {APP_VERSION}</h2>
            <p className="mx-auto mt-4 max-w-xl text-lg text-[var(--text-muted)]">
              Windows 10 or 11 (x64). Automatic artwork works out of the box, Stash updates itself
              from Settings, About, and ROMs launch through your own emulator.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-[3px] bg-[var(--green)] px-6 py-3 text-base font-bold text-white shadow-[0_0_32px_rgba(93,161,48,0.4)] transition hover:bg-[var(--green-bright)]">
                Download from GitHub Releases
              </a>
              <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-[3px] border border-[var(--border-strong)] px-6 py-3 text-base font-semibold text-[var(--text)] transition hover:bg-[var(--surface-2)]">
                View the repository
              </a>
            </div>
            <p className="mt-6 text-sm text-[var(--text-faint)]">
              New to Stash? Start with <Link to="/docs/getting-started" className="font-semibold text-[var(--accent)] hover:underline">Getting started</Link> after installing.
            </p>
          </Reveal>
        </div>
      </section>
    </main>
  );
}
