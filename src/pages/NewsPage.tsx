export function NewsPage() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-[var(--sp-3)] text-center">
      <h1 className="text-display text-[var(--text-2xl)]">News</h1>
      <p className="max-w-md text-[var(--text-base)] text-[var(--text-muted)]">
        News from all your games will appear here once they have been added.
      </p>
    </div>
  );
}
