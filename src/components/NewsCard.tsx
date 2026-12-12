import { useState } from "react";

import { useFocusable } from "../controller/useFocusable";
import { relativeTime } from "../lib/format";
import type { NewsItem } from "../types";

/** Deterministic placeholder art for items without an image. */
function gradientFor(text: string) {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const hue = 255 + (Math.abs(hash) % 45); // stay in the purple range
  return `linear-gradient(145deg, hsl(${hue} 38% 34%), hsl(${hue + 18} 32% 16%))`;
}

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
      className={`group flex w-full flex-col overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-1)] text-left transition-colors hover:bg-[var(--surface-2)] ${
        focused ? "focus-ring" : ""
      }`}
    >
      <div className="relative aspect-video w-full overflow-hidden">
        {item.imageUrl && !imageFailed ? (
          <img
            src={item.imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setImageFailed(true)}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div
            className="grid h-full w-full place-items-center"
            style={{ background: gradientFor(item.title) }}
          >
            <span className="text-display px-4 text-center text-[var(--text-lg)] text-white/80 line-clamp-2">
              {gameTitle ?? item.title}
            </span>
          </div>
        )}
        {item.isOfficial && (
          <span className="absolute left-[var(--sp-2)] top-[var(--sp-2)] rounded-[6px] bg-[var(--accent)] px-[var(--sp-1)] py-0.5 text-[0.625rem] font-bold uppercase tracking-wide text-[var(--accent-ink)]">
            Official
          </span>
        )}
        {!item.read && (
          <span
            aria-label="Unread"
            className="absolute right-[var(--sp-2)] top-[var(--sp-2)] h-2 w-2 rounded-full bg-[var(--accent)]"
          />
        )}
      </div>

      <div className="flex flex-col gap-[var(--sp-1)] p-[var(--sp-3)]">
        <div className="flex items-center gap-[var(--sp-1)] font-[var(--font-label)] text-[0.6875rem] text-[var(--text-faint)]">
          {gameTitle && (
            <>
              <span className="text-[var(--text-muted)]">{gameTitle}</span>
              <span>·</span>
            </>
          )}
          <span>{item.sourceLabel ?? "News"}</span>
          <span>·</span>
          <span>{relativeTime(item.publishedAt)}</span>
        </div>
        <h3 className="line-clamp-2 font-semibold leading-snug">{item.title}</h3>
        {item.summary && (
          <p className="line-clamp-2 text-[var(--text-sm)] leading-relaxed text-[var(--text-muted)]">
            {item.summary}
          </p>
        )}
      </div>
    </button>
  );
}
