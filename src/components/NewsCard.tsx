import { useState } from "react";

import { useFocusable } from "../controller/useFocusable";
import { relativeTime } from "../lib/format";
import type { NewsItem } from "../types";

export function NewsCard({
  item,
  gameTitle,
  onSelect,
}: {
  item: NewsItem;
  gameTitle?: string;
  onSelect: (item: NewsItem) => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const { ref, focused } = useFocusable({
    id: `news-${item.id}`,
    group: "news",
    onSelect: () => onSelect(item),
  });

  return (
    <button
      ref={ref as React.RefObject<HTMLButtonElement>}
      type="button"
      data-focusable="true"
      onClick={() => onSelect(item)}
      className={`flex w-full gap-[var(--sp-3)] rounded-[var(--radius-card)] bg-[var(--surface-1)] p-[var(--sp-3)] text-left transition-colors hover:bg-[var(--surface-2)] ${
        focused ? "focus-ring" : ""
      }`}
    >
      {item.imageUrl && !imageFailed && (
        <img
          src={item.imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setImageFailed(true)}
          className="h-20 w-32 shrink-0 rounded-[var(--radius-sm)] object-cover"
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-[var(--sp-2)] text-[var(--text-xs)] text-[var(--text-muted)]">
          {!item.read && (
            <span
              aria-label="Unread"
              className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
            />
          )}
          {gameTitle && <span className="font-medium text-[var(--text)]">{gameTitle}</span>}
          <span>{item.sourceLabel ?? "News"}</span>
          {item.isOfficial && (
            <span className="rounded-[var(--radius-pill)] bg-[var(--accent)]/20 px-[var(--sp-2)] py-0.5 font-semibold text-[var(--accent)]">
              Official
            </span>
          )}
          <span>{relativeTime(item.publishedAt)}</span>
        </div>
        <h3 className="mt-[var(--sp-1)] line-clamp-2 font-semibold leading-snug">
          {item.title}
        </h3>
        {item.summary && (
          <p className="mt-[var(--sp-1)] line-clamp-2 text-[var(--text-sm)] text-[var(--text-muted)]">
            {item.summary}
          </p>
        )}
      </div>
    </button>
  );
}
