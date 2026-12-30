import { Link } from "react-router-dom";
import { APP_VERSION, RELEASES_URL, REPO_URL } from "../lib/site";
import { DOCS } from "../content/docs";

export function Footer() {
  return (
    <footer className="border-t border-[var(--border)] bg-[var(--surface-1)]">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
        <div>
          <Link to="/" className="flex items-center gap-2.5">
            <img src="/logo.svg" alt="" className="h-8 w-8" />
            <span className="text-display text-lg text-[var(--text)]">Stash</span>
          </Link>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-[var(--text-muted)]">
            A fast, beautiful, controller-friendly game launcher for Windows. Stash does not sell,
            download or install games: you add games already on your PC (or ROMs for your own
            emulator), and Stash handles artwork, launching, playtime and news.
          </p>
          <p className="font-label mt-4 text-xs text-[var(--text-faint)]">
            v{APP_VERSION} · Windows 10/11 · No account, no cloud sync, no telemetry
          </p>
        </div>

        <nav aria-label="Documentation">
          <h3 className="font-label text-xs font-semibold tracking-[0.14em] text-[var(--text-faint)] uppercase">
            Documentation
          </h3>
          <ul className="mt-3 space-y-2 text-sm">
            {DOCS.slice(0, 6).map((d) => (
              <li key={d.slug}>
                <Link className="text-[var(--text-muted)] transition hover:text-white" to={`/docs/${d.slug}`}>
                  {d.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Project">
          <h3 className="font-label text-xs font-semibold tracking-[0.14em] text-[var(--text-faint)] uppercase">
            Project
          </h3>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <a className="text-[var(--text-muted)] transition hover:text-white" href={RELEASES_URL} target="_blank" rel="noreferrer">
                Download / Releases
              </a>
            </li>
            <li>
              <a className="text-[var(--text-muted)] transition hover:text-white" href={REPO_URL} target="_blank" rel="noreferrer">
                GitHub repository
              </a>
            </li>
            <li>
              <Link className="text-[var(--text-muted)] transition hover:text-white" to="/docs/for-developers">
                Building from source
              </Link>
            </li>
            <li>
              <Link className="text-[var(--text-muted)] transition hover:text-white" to="/docs/troubleshooting">
                Troubleshooting
              </Link>
            </li>
          </ul>
        </nav>
      </div>
      <div className="border-t border-[var(--border)]">
        <p className="mx-auto max-w-7xl px-4 py-4 text-xs text-[var(--text-faint)] sm:px-6 lg:px-8">
          Stash is a private project. Everything stays on your PC under{" "}
          <code className="text-[var(--text-muted)]">%APPDATA%\com.ckay.stash</code>.
        </p>
      </div>
    </footer>
  );
}
