import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useRef, useState } from "react";

import { GameCard } from "./GameCard";
import type { Game } from "../types";

const GAP = 20;
/** Cards carry their title inside the artwork (Figma), so no label row. */
const LABEL_HEIGHT = 0;

/**
 * Row-virtualized library grid. Cards keep the fixed --card-width token so the
 * row height is predictable; only visible rows are mounted, which keeps a
 * 200-game library fast.
 */
export function VirtualGameGrid({
  games,
  running,
  onPlay,
}: {
  games: Game[];
  running: Record<string, number>;
  onPlay: (game: Game) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(1);
  const [rowHeight, setRowHeight] = useState(300);
  const [scrollMargin, setScrollMargin] = useState(0);

  const getScroller = () => document.getElementById("main-scroll");

  useEffect(() => {
    const list = listRef.current;
    const scroller = getScroller();
    if (!list || !scroller) return;

    const measure = () => {
      // --card-width is a calc() with var(--card-scale), so parseFloat on the
      // raw token fails; measure a probe element using the token instead.
      const probe = document.createElement("div");
      probe.style.cssText =
        "position:absolute;visibility:hidden;width:var(--card-width)";
      list.appendChild(probe);
      const cardWidth = probe.getBoundingClientRect().width || 168;
      probe.remove();
      const nextColumns = Math.max(
        1,
        Math.floor((list.clientWidth + GAP) / (cardWidth + GAP)),
      );
      setColumns(nextColumns);
      setRowHeight(cardWidth * 1.5 + LABEL_HEIGHT + GAP);

      const listRect = list.getBoundingClientRect();
      const scrollRect = scroller.getBoundingClientRect();
      setScrollMargin(listRect.top - scrollRect.top + scroller.scrollTop);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [games.length]);

  const rowCount = Math.ceil(games.length / columns);
  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: getScroller,
    estimateSize: () => rowHeight,
    overscan: 3,
    scrollMargin,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [columns, rowHeight, virtualizer]);

  return (
    <div
      ref={listRef}
      className="relative"
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualizer.getVirtualItems().map((row) => (
        <div
          key={row.index}
          className="absolute left-0 top-0 flex"
          style={{
            gap: GAP,
            height: rowHeight,
            transform: `translateY(${row.start - scrollMargin}px)`,
          }}
        >
          {games
            .slice(row.index * columns, row.index * columns + columns)
            .map((game) => (
              <GameCard
                key={game.id}
                game={game}
                startedAt={running[game.id] ?? null}
                onPlay={() => onPlay(game)}
              />
            ))}
        </div>
      ))}
    </div>
  );
}
