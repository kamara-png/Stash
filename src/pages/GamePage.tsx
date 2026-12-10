import { useParams } from "react-router-dom";

export function GamePage() {
  const { id } = useParams<{ id: string }>();

  return (
    <div className="flex h-full flex-col items-center justify-center gap-[var(--sp-3)] text-center">
      <h1 className="text-display text-[var(--text-2xl)]">Game</h1>
      <p className="text-[var(--text-sm)] text-[var(--text-muted)]">
        Details for {id} will appear here.
      </p>
    </div>
  );
}
