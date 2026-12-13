import { convertFileSrc } from "@tauri-apps/api/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useFocusable } from "../controller/useFocusable";
import { api } from "../lib/api";
import { relativeTime } from "../lib/format";
import type { NewsItem } from "../types";

/** A slow proxy fetch is treated the same as a failed one: no image area. */
const IMAGE_TIMEOUT_MS = 8_000;

export function NewsCard({
  item,
  gameTitle,
  onSelect,
  eager = false,
  bigArt = false,
}: {
  item: NewsItem;
  gameTitle?: string;
  onSelect: (item: NewsItem) => void;
  /** Eager loading for the first few visible rows; lazy for the rest. */
  eager?: boolean;
  /** Big Art What's New card: image on top, date, headline, game name. */
  bigArt?: boolean;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const { ref, focused } = useFocusable({
    id: `news-${item.id}`,
    group: "news",
    onSelect: () => onSelect(item),
  });

  // The webview never hotlinks a feed URL. The backend caches allowed hosts
  // under $APPDATA/news-images and returns a local path served by asset:.
  const { data: localPath } = useQuery({
    queryKey: ["newsImage", item.imageUrl],
    queryFn: async () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Image timed out")), IMAGE_TIMEOUT_MS);
      });
      try {
        return await Promise.race([api.getNewsImage(item.imageUrl!), timeout]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
    enabled: Boolean(item.imageUrl) && !imageFailed,
    retry: false,
    staleTime: Infinity,
  });

  const imageSrc = (() => {
    if (!localPath || imageFailed) return null;
    try {
      return convertFileSrc(localPath);
    } catch {
      return null;
    }
  })();

  if (bigArt) {
    return (
      <button
        ref={ref as React.RefObject<HTMLButtonElement>}
        type="button"
        data-focusable="true"
        onClick={() => onSelect(item)}
        className={`relative flex h-full w-full flex-col overflow-hidden rounded-[var(--radius-card)] bg-[var(--surface-1)] text-left transition-colors hover:bg-[var(--surface-2)] ${
          focused ? "focus-ring" : ""
        }`}
      >
        <span className="relative block aspect-[16/8] w-full shrink-0 overflow-hidden bg-[var(--surface-2)]">
          {imageSrc ? (
            <img
              src={imageSrc}
              alt=""
              loading={eager ? "eager" : "lazy"}
              decoding="async"
              onError={() => setImageFailed(true)}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <span className="text-display absolute inset-0 grid place-items-center text-[length:var(--text-3xl)] text-[var(--accent)]">
              {(gameTitle ?? item.sourceLabel ?? "N").trim().charAt(0).toUpperCase()}
            </span>
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[var(--sp-1)] p-[var(--sp-3)]">
          <span className="font-[var(--font-label)] text-[length:var(--text-xs)] uppercase tracking-[0.12em] text-[var(--text-faint)]">
            {relativeTime(item.publishedAt)}
            {item.isOfficial ? " · Official" : ""}
          </span>
          <span className="text-[length:var(--text-base)] font-bold leading-snug line-clamp-2">
            {item.title}
          </span>
          {gameTitle && (
            <span className="mt-auto truncate font-[var(--font-label)] text-[length:var(--text-sm)] text-[var(--accent)]">
              {gameTitle}
            </span>
          )}
        </span>
        {!item.read && (
          <span
            aria-label="Unread"
            className="absolute right-[var(--sp-3)] top-[var(--sp-3)] h-2.5 w-2.5 rounded-full bg-[var(--accent-bright)] shadow-[0_0_8px_rgba(var(--accent-rgb),0.9)]"
          />
        )}
      </button>
    );
  }

  return (
    <button
      ref={ref as React.RefObject<HTMLButtonElement>}
      type="button"
      data-focusable="true"
      onClick={() => onSelect(item)}
      className={`relative flex w-full items-start gap-[var(--sp-4)] rounded-[var(--radius-card)] bg-[var(--surface-1)] p-[var(--sp-3)] text-left transition-colors hover:bg-[var(--surface-2)] ${
        focused ? "focus-ring" : ""
      }`}
    >
      {imageSrc && (
        <div
          className="relative h-[var(--news-thumb-h)] w-[var(--news-thumb-w)] shrink-0 overflow-hidden rounded-[var(--radius-sm)] bg-[var(--surface-2)]"
          style={{ aspectRatio: "16 / 9" }}
        >
          <img
            src={imageSrc}
            alt=""
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            onError={() => setImageFailed(true)}
            className="h-full w-full object-cover"
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col gap-[var(--sp-1)]">
        <div className="flex flex-wrap items-center gap-[var(--sp-1)] font-[var(--font-label)] text-[0.6875rem] text-[var(--text-faint)]">
          {item.isOfficial && (
            <span className="rounded-[6px] bg-[var(--accent)] px-[var(--sp-1)] py-0.5 text-[0.625rem] font-bold uppercase tracking-wide text-[var(--accent-ink)]">
              Official
            </span>
          )}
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
          <p className="line-clamp-2 text-[length:var(--text-sm)] leading-relaxed text-[var(--text-muted)]">
            {item.summary}
          </p>
        )}
      </div>

      {!item.read && (
        <span
          aria-label="Unread"
          className="absolute right-[var(--sp-3)] top-[var(--sp-3)] h-2 w-2 rounded-full bg-[var(--accent)]"
        />
      )}
    </button>
  );
}
