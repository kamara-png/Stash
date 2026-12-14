import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { FocusableButton } from "../components/FocusableButton";
import { NewsCard } from "../components/NewsCard";
import { api } from "../lib/api";
import { relativeTime } from "../lib/format";
import { useNewsActions } from "../lib/useNewsActions";
import type { Game, NewsResponse } from "../types";

export function NewsPage() {
  const [params, setParams] = useSearchParams();
  const selectedGame = params.get("game");
  const [officialOnly, setOfficialOnly] = useState(false);
  const [officialApplied, setOfficialApplied] = useState(false);
  const newsActions = useNewsActions();

  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });

  // Apply the "Official only by default" preference once.
  useEffect(() => {
    if (officialApplied || !settings) return;
    setOfficialOnly(Boolean(settings.newsOfficialOnly ?? true));
    setOfficialApplied(true);
  }, [settings, officialApplied]);

  const { data: games } = useQuery<Game[]>({
    queryKey: ["games"],
    queryFn: api.listGames,
  });
  const { data: news, isPending } = useQuery<NewsResponse>({
    queryKey: ["news", selectedGame, officialOnly, false],
    queryFn: () => api.getNews(selectedGame, officialOnly, false),
  });

  const titles = useMemo(() => {
    const map = new Map<string, string>();
    for (const game of games ?? []) map.set(game.id, game.title);
    return map;
  }, [games]);

  // Unread dots per game come from the loaded feed; the library badge covers
  // the "official in the last week" rule separately.
  const unreadByGame = useMemo(() => {
    const set = new Set<string>();
    for (const item of news?.items ?? []) {
      if (!item.read) set.add(item.gameId);
    }
    return set;
  }, [news]);

  const setGame = (gameId: string | null) => {
    const next = new URLSearchParams(params);
    if (gameId) next.set("game", gameId);
    else next.delete("game");
    setParams(next, { replace: true });
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-[var(--sp-4)]">
      <div className="flex flex-wrap items-center gap-[var(--sp-3)]">
        <h1 className="text-display text-[length:var(--text-2xl)]">News</h1>
        {news?.lastFetchedAt && (
          <span className="text-[length:var(--text-xs)] text-[var(--text-accent)]">
            Last updated {relativeTime(news.lastFetchedAt)}
          </span>
        )}
        <FocusableButton
          id="news-official-only"
          group="news-filters"
          role="switch"
          aria-checked={officialOnly}
          onSelect={() => setOfficialOnly((value) => !value)}
          className="ml-auto flex items-center gap-[var(--sp-2)] text-[length:var(--text-sm)] text-[var(--text-muted)]"
        >
          <span
            aria-hidden="true"
            className={`relative h-5 w-9 shrink-0 rounded-full border border-[var(--border-strong)] ${officialOnly ? "bg-[var(--accent-bright)]" : "bg-[var(--surface-2)]"}`}
          >
            <span
              className={`absolute top-[2px] h-4 w-4 rounded-full transition-all ${officialOnly ? "bg-black" : "bg-white"} ${
                officialOnly ? "left-[18px]" : "left-[2px]"
              }`}
            />
          </span>
          Official only
        </FocusableButton>
      </div>

      <div className="flex flex-wrap gap-[var(--sp-2)]">
        <FocusableButton
          id="news-game-all"
          group="news-filters"
          aria-pressed={selectedGame === null}
          onSelect={() => setGame(null)}
          className={`rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] ${
            selectedGame === null
              ? "bg-[var(--accent)] text-[var(--accent-ink)]"
              : "bg-[var(--surface-1)] text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          All games
        </FocusableButton>
        {(games ?? []).map((game) => (
          <FocusableButton
            key={game.id}
            id={`news-game-${game.id}`}
            group="news-filters"
            aria-pressed={selectedGame === game.id}
            onSelect={() => setGame(game.id)}
            className={`flex items-center gap-[var(--sp-2)] rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] ${
              selectedGame === game.id
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "bg-[var(--surface-1)] text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {unreadByGame.has(game.id) && (
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            )}
            {game.title}
          </FocusableButton>
        ))}
      </div>

      {isPending ? (
        <div className="flex flex-col gap-[var(--sp-2)]">
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="h-28 animate-pulse rounded-[var(--radius-card)] bg-[var(--surface-1)]"
            />
          ))}
        </div>
      ) : news && news.items.length > 0 ? (
        <div className="flex flex-col gap-[var(--sp-3)]">
          {news.items.map((item, index) => (
            <NewsCard
              key={item.id}
              item={item}
              gameTitle={selectedGame ? undefined : titles.get(item.gameId)}
              eager={index < 4}
              onSelect={(selected) => void newsActions.select(selected)}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-[var(--sp-2)] py-[var(--sp-10)] text-center">
          <p className="text-[length:var(--text-lg)] font-medium">No news here yet</p>
          <p className="max-w-md text-[length:var(--text-sm)] text-[var(--text-muted)]">
            News appears once your games have been refreshed. The latest cached
            items stay readable offline.
          </p>
        </div>
      )}
    </div>
  );
}
