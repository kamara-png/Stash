import { Link, NavLink, useParams } from "react-router-dom";
import { motion } from "motion/react";
import { DOCS, DOC_CATEGORIES } from "../content/docs";
import type { DocBlock } from "../content/docs";

/** Tiny inline formatter: `code` and **bold** segments. */
function inline(text: string) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts.map((part, i) => {
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={i} className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[0.85em] text-[var(--accent)]">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-[var(--text)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function Block({ block }: { block: DocBlock }) {
  switch (block.kind) {
    case "heading":
      return (
        <h2 className="text-display mt-10 mb-3 text-[1.35rem] text-[var(--text)] first:mt-0">{inline(block.text)}</h2>
      );
    case "paragraph":
      return <p className="mb-4 leading-[1.75] text-[var(--text-muted)]">{inline(block.text)}</p>;
    case "steps":
      return (
        <ol className="mb-5 space-y-3">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-3 text-[var(--text-muted)]">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-bold text-[var(--accent-ink)]">
                {i + 1}
              </span>
              <span className="leading-[1.7]">{inline(item)}</span>
            </li>
          ))}
        </ol>
      );
    case "bullets":
      return (
        <ul className="mb-5 space-y-2">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-2.5 leading-[1.7] text-[var(--text-muted)]">
              <span className="mt-[0.65em] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden="true" />
              <span>{inline(item)}</span>
            </li>
          ))}
        </ul>
      );
    case "callout": {
      const styles =
        block.tone === "warn"
          ? "border-[rgba(255,122,122,0.35)] bg-[rgba(255,122,122,0.08)]"
          : block.tone === "tip"
            ? "border-[rgba(93,161,48,0.4)] bg-[rgba(93,161,48,0.1)]"
            : "border-[var(--border-strong)] bg-[var(--surface-2)]";
      const label = block.tone === "warn" ? "Careful" : block.tone === "tip" ? "Tip" : "Note";
      return (
        <div className={`mb-5 rounded-[3px] border px-4 py-3.5 ${styles}`} role="note">
          <p className="font-label text-xs font-bold tracking-[0.12em] text-[var(--text)] uppercase">
            {block.title ?? label}
          </p>
          <p className="mt-1 leading-[1.7] text-[var(--text-muted)]">{inline(block.text)}</p>
        </div>
      );
    }
    case "table":
      return (
        <div className="mb-5 overflow-x-auto rounded-[3px] border border-[var(--border)]">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="bg-[var(--surface-2)]">
                <th className="px-4 py-2.5 font-semibold text-[var(--text)]">{block.headers[0]}</th>
                <th className="px-4 py-2.5 font-semibold text-[var(--text)]">{block.headers[1]}</th>
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, i) => (
                <tr key={i} className={i % 2 ? "bg-[var(--surface-1)]" : ""}>
                  <td className="px-4 py-2.5 align-top font-medium text-[var(--text)]">{inline(row[0])}</td>
                  <td className="px-4 py-2.5 align-top text-[var(--text-muted)]">{inline(row[1])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "code":
      return (
        <pre className="mb-5 overflow-x-auto rounded-[3px] border border-[var(--border)] bg-[var(--surface-1)] p-4 text-[13px] leading-relaxed text-[var(--accent)]">
          {block.text}
        </pre>
      );
  }
}

function Sidebar() {
  return (
    <aside className="w-full shrink-0 lg:w-64">
      <div className="lg:sticky lg:top-24">
        {/* Mobile: horizontal scroll chips; desktop: full sidebar */}
        <nav className="flex gap-2 overflow-x-auto pb-2 lg:hidden" aria-label="Documentation">
          {DOCS.map((d) => (
            <NavLink
              key={d.slug}
              to={`/docs/${d.slug}`}
              className={({ isActive }) =>
                `shrink-0 rounded-full border px-3.5 py-1.5 text-sm whitespace-nowrap transition ${
                  isActive
                    ? "border-[var(--accent)] bg-[var(--accent)] font-semibold text-[var(--accent-ink)]"
                    : "border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-white"
                }`
              }
            >
              {d.title}
            </NavLink>
          ))}
        </nav>
        <nav className="hidden lg:block" aria-label="Documentation">
          {DOC_CATEGORIES.map((cat) => (
            <div key={cat} className="mb-5">
              <h3 className="font-label mb-2 px-3 text-[11px] font-bold tracking-[0.14em] text-[var(--text-faint)] uppercase">
                {cat}
              </h3>
              <ul className="space-y-0.5">
                {DOCS.filter((d) => d.category === cat).map((d) => (
                  <li key={d.slug}>
                    <NavLink
                      to={`/docs/${d.slug}`}
                      className={({ isActive }) =>
                        `block rounded-[3px] px-3 py-2 text-sm transition ${
                          isActive
                            ? "bg-[var(--accent)] font-semibold text-[var(--accent-ink)]"
                            : "text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-white"
                        }`
                      }
                    >
                      {d.title}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </aside>
  );
}

export function DocsHome() {
  return (
    <div className="mx-auto max-w-7xl px-4 pt-28 pb-20 sm:px-6 lg:px-8">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
        <p className="font-label text-xs font-bold tracking-[0.16em] text-[var(--text-faint)] uppercase">Manual</p>
        <h1 className="text-display mt-2 text-4xl text-[var(--text)] sm:text-5xl">Stash documentation</h1>
        <p className="mt-3 max-w-2xl text-lg text-[var(--text-muted)]">
          Everything you need to install Stash, add your games or ROMs, set up artwork, play with a
          controller, try Stash Input, and keep your library backed up. Use the search in the header to find anything.
        </p>
      </motion.div>

      <div className="mt-10 flex flex-col gap-10 lg:flex-row">
        <Sidebar />
        <motion.div
          className="grid flex-1 gap-4 sm:grid-cols-2"
          initial="hidden"
          animate="show"
          variants={{ show: { transition: { staggerChildren: 0.06 } } }}
        >
          {DOCS.map((d) => (
            <motion.div
              key={d.slug}
              variants={{ hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] } } }}
            >
              <Link
                to={`/docs/${d.slug}`}
                className="group flex h-full flex-col rounded-[3px] border border-[var(--border)] bg-[var(--surface-1)] p-5 transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)]"
              >
                <span className="font-label text-[11px] font-bold tracking-[0.14em] text-[var(--text-faint)] uppercase">
                  {d.category} · {d.minutes} min read
                </span>
                <span className="text-display mt-2 text-lg text-[var(--text)] group-hover:underline">{d.title}</span>
                <span className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">{d.summary}</span>
                <span className="mt-auto pt-4 text-sm font-semibold text-[var(--accent)]">
                  Read guide <span aria-hidden="true">→</span>
                </span>
              </Link>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </div>
  );
}

export function DocArticlePage() {
  const { slug } = useParams();
  const index = DOCS.findIndex((d) => d.slug === slug);
  const doc = index >= 0 ? DOCS[index] : DOCS[0];
  const prev = index > 0 ? DOCS[index - 1] : undefined;
  const next = index >= 0 && index < DOCS.length - 1 ? DOCS[index + 1] : undefined;

  return (
    <div className="mx-auto max-w-7xl px-4 pt-28 pb-20 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-10 lg:flex-row">
        <Sidebar />
        <motion.article
          key={doc.slug}
          className="min-w-0 flex-1"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="max-w-3xl">
            <p className="font-label text-xs font-bold tracking-[0.16em] text-[var(--text-faint)] uppercase">
              {doc.category} · {doc.minutes} min read
            </p>
            <h1 className="text-display mt-2 text-4xl text-[var(--text)]">{doc.title}</h1>
            <p className="mt-3 text-lg leading-relaxed text-[var(--text-muted)]">{doc.summary}</p>
            <div className="mt-8">
              {doc.blocks.map((b, i) => (
                <Block key={i} block={b} />
              ))}
            </div>

            <nav className="mt-12 grid gap-4 border-t border-[var(--border)] pt-8 sm:grid-cols-2" aria-label="More guides">
              {prev ? (
                <Link to={`/docs/${prev.slug}`} className="group rounded-[3px] border border-[var(--border)] bg-[var(--surface-1)] p-4 transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)]">
                  <span className="font-label text-[11px] font-bold tracking-[0.14em] text-[var(--text-faint)] uppercase">← Previous</span>
                  <span className="text-display mt-1 block text-[var(--text)] group-hover:underline">{prev.title}</span>
                </Link>
              ) : <span />}
              {next && (
                <Link to={`/docs/${next.slug}`} className="group rounded-[3px] border border-[var(--border)] bg-[var(--surface-1)] p-4 text-right transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)]">
                  <span className="font-label text-[11px] font-bold tracking-[0.14em] text-[var(--text-faint)] uppercase">Next →</span>
                  <span className="text-display mt-1 block text-[var(--text)] group-hover:underline">{next.title}</span>
                </Link>
              )}
            </nav>
          </div>
        </motion.article>
      </div>
    </div>
  );
}
