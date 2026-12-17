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

/* ---------------------------------- mock ---------------------------------- */

interface MockGame {
  title: string;
  bg: string;
  tile: string;
  played: string;
  status: string;
  tags: string;
}

const MOCK_GAMES: MockGame[] = [
  { title: "Neon Drift", bg: "linear-gradient(160deg,#3b4a8f 0%,#141a38 45%,#0b0b0b 100%)", tile: "linear-gradient(165deg,#5d74d8,#232c5e)", played: "128 hours played", status: "Playing", tags: "Racing · Arcade" },
  { title: "Starfall Odyssey", bg: "linear-gradient(160deg,#6b3a6e 0%,#2a1430 50%,#0b0b0b 100%)", tile: "linear-gradient(165deg,#a05aa8,#3d1c46)", played: "64 hours played", status: "Backlog", tags: "RPG · Space" },
  { title: "The Last Orchard", bg: "linear-gradient(160deg,#3f6b4a 0%,#17281c 50%,#0b0b0b 100%)", tile: "linear-gradient(165deg,#5f9c6e,#1f4029)", played: "21 hours played", status: "Completed", tags: "Indie · Cozy" },
  { title: "Void Runner", bg: "linear-gradient(160deg,#565656 0%,#1c1c1c 55%,#0b0b0b 100%)", tile: "linear-gradient(165deg,#8a8a8a,#2b2b2b)", played: "47 hours played", status: "Playing", tags: "Action · Roguelike" },
  { title: "Emberfall", bg: "linear-gradient(160deg,#8f4a2a 0%,#381a0e 50%,#0b0b0b 100%)", tile: "linear-gradient(165deg,#c46a3a,#4a2410)", played: "9 hours played", status: "Owned", tags: "Adventure" },
];

function Glyph({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold text-[var(--accent-ink)]">
      {children}
    </span>
  );
}

function BigArtMock() {
  const [selected, setSelected] = useState(0);
  const [paused, setPaused] = useState(false);
  const game = MOCK_GAMES[selected];

  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => setSelected((s) => (s + 1) % MOCK_GAMES.length), 4200);
    return () => window.clearInterval(id);
  }, [paused, selected]);

  return (
    <div
      className="relative overflow-hidden rounded-[3px] border border-[var(--border-strong)] shadow-[0_32px_90px_rgba(0,0,0,0.65)]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-label="Illustrative mock of the Stash Big Art home screen"
      role="img"
    >
      <AnimatePresence mode="popLayout">
        <motion.div
          key={game.title}
          className="absolute inset-0"
          style={{ background: game.bg }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.7, ease: "easeInOut" }}
        />
      </AnimatePresence>
      <div className="absolute inset-0 bg-[linear-gradient(to_top,rgba(11,11,11,0.92)_0%,rgba(11,11,11,0.25)_55%,rgba(11,11,11,0.35)_100%)]" />

      <div className="relative flex aspect-[16/10] flex-col justify-between p-4 sm:p-6">
        {/* title-bar chips */}
        <div className="flex items-center justify-between">
          <img src="/logo.svg" alt="" className="h-6 w-6 sm:h-7 sm:w-7" />
          <div className="flex gap-1.5">
            {[0, 1, 2].map((i) => (
              <span key={i} className="flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-[10px] text-[var(--text-muted)] backdrop-blur">
                {["–", "▢", "✕"][i]}
              </span>
            ))}
          </div>
        </div>

        <div>
          <AnimatePresence mode="wait">
            <motion.div
              key={game.title}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.35, ease: EASE }}
              className="mb-4 flex flex-wrap items-end justify-between gap-3"
            >
              <div>
                <p className="text-display text-2xl leading-tight text-white drop-shadow-lg sm:text-4xl">{game.title}</p>
                <p className="font-label mt-1 text-xs text-white/80 sm:text-sm">
                  {game.status} · ★★★★☆ · {game.tags}
                </p>
              </div>
              <div className="text-right">
                <p className="text-display text-lg text-white sm:text-xl">{game.played}</p>
                <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-[3px] bg-[var(--green)] px-3 py-1 text-xs font-bold tracking-wide text-white uppercase">
                  ▶ Play
                </span>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* carousel */}
          <div className="flex items-end gap-2.5 overflow-hidden sm:gap-3">
            {MOCK_GAMES.map((g, i) => {
              const active = i === selected;
              return (
                <button
                  key={g.title}
                  type="button"
                  onClick={() => setSelected(i)}
                  aria-label={`Preview ${g.title}`}
                  aria-pressed={active}
                  className={`relative shrink-0 transition-all duration-150 ease-out ${
                    i === 0 ? "aspect-[92/43] w-[34%] max-w-56" : "aspect-[2/3] w-[15%] max-w-24"
                  }`}
                  style={{
                    outline: active ? "3px solid #ffffff" : "none",
                    outlineOffset: "3px",
                    transform: active ? "scale(1.04)" : "scale(1)",
                    boxShadow: active ? "0 0 20px rgba(232,232,232,0.5)" : "none",
                  }}
                >
                  <span
                    className="absolute inset-0 rounded-[3px] border border-white/15"
                    style={{ background: g.tile }}
                  />
                  <span className="absolute bottom-1.5 left-2 max-w-full truncate text-left text-[10px] font-semibold text-white drop-shadow sm:text-xs">
                    {g.title}
                  </span>
                </button>
              );
            })}
            <span className="hidden aspect-[2/3] w-[15%] max-w-24 shrink-0 items-center justify-center rounded-[3px] border border-dashed border-white/25 px-1 text-center text-[9px] font-medium text-white/70 sm:flex sm:text-[10px]">
              View more in your Library
            </span>
          </div>

          <div className="mt-4 flex items-center gap-4 text-[10px] font-semibold tracking-wider text-white/85 uppercase sm:text-[11px]">
            <span className="flex items-center gap-1.5"><Glyph>A</Glyph> Select</span>
            <span className="flex items-center gap-1.5"><Glyph>B</Glyph> Back</span>
            <span className="flex items-center gap-1.5"><Glyph>≡</Glyph> Panel</span>
            <span className="ml-auto hidden normal-case sm:inline">Hover or tap a cover — the art follows focus</span>
          </div>
        </div>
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
    title: "Artwork that looks after itself",
    text: "Covers, horizontal covers, banners, logos and icons from SteamGridDB with your own free key. Swap any tile for a local image, or promote a screenshot to hero art.",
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
    title: "Backups and stats",
    text: "Daily library backups, automatic save snapshots before launch, full backup bundles with artwork, a library health check, and a “Pick from my backlog” decider on the Stats page.",
    to: "/docs/settings-tray-and-data",
    icon: <path d="M5 4h11l3 3v13H5zM9 4v5h8M9 20v-6h6v6" />,
  },
];
const FAQS: { q: string; a: string }[] = [
  { q: "Is Stash a store? Does it download games?", a: "No. Stash does not sell, download or install games. You add games that are already on your PC (or import them with the scanner), and Stash handles artwork, launching, playtime and news." },
  { q: "Which platforms does it support?", a: "Windows 10 or 11 (x64), with the WebView2 runtime (present on most Windows 11 installs). Emulation and ROM support are not included." },
  { q: "Do I need an account, or any keys?", a: "No Stash account, no cloud sync and no telemetry, ever. Artwork fetching uses your own free SteamGridDB key (stored in Windows Credential Manager), and real Steam achievements are optional behind your own Steam Web API key and SteamID64." },
  { q: "Does it work offline?", a: "Yes. Launching, playtime, downloaded artwork and cached news keep working offline. News simply shows a “Last updated” note until the next successful refresh." },
  { q: "What controllers and button layouts work?", a: "Xbox, PlayStation and generic pads, plus keyboard and mouse. Button glyphs auto-detect your pad, or you can force Xbox, PlayStation or Generic in Settings. Quick Access opens with F1 or the header avatar; the Xbox Guide button is not bound." },
  { q: "How do updates work, and where is my data?", a: `Stash updates itself from Settings → About → Check for updates, or grab the NSIS installer from GitHub Releases. Everything stays local under %APPDATA%\\com.ckay.stash: the SQLite library, artwork, daily backups (last 5) and logs (last 7 days).` },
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
              you already own: Stash adds the artwork, playtime tracking and news.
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
            <BigArtMock />
            <p className="font-label mt-3 text-center text-xs text-[var(--text-faint)]">
              Illustrative mock of the Big Art home. In the app, focusing a cover crossfades its artwork behind the whole screen.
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
              { n: "1", title: "Import games you already own", text: "Run the Steam or Epic scan, scan a folder, or add one executable, shortcut or launcher link. Nothing is added until you confirm, and duplicates are skipped.", to: "/docs/adding-games" },
              { n: "2", title: "Add a free SteamGridDB key", text: "One free key in Settings, stored in Windows Credential Manager, and covers, banners and logos download automatically. Everything then works offline.", to: "/docs/artwork" },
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
              Windows 10 or 11 (x64). A free SteamGridDB key is needed for automatic artwork, and Stash
              updates itself from Settings → About.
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
