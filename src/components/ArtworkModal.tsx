import { open } from "@tauri-apps/plugin-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { FocusableButton } from "./FocusableButton";
import { useFocusableInput } from "../controller/useFocusableInput";
import { Modal } from "./Modal";
import { api } from "../lib/api";
import { artworkOf, artworkSrc } from "../lib/artwork";
import { useDebounced } from "../lib/useDebounced";
import type { ArtworkKind, ArtworkOption } from "../types";

const tabs: Array<{ kind: ArtworkKind; label: string }> = [
  { kind: "grid", label: "Cover" },
  { kind: "wide", label: "Horizontal cover" },
  { kind: "hero", label: "Banner" },
  { kind: "logo", label: "Logo" },
  { kind: "icon", label: "Icon" },
];

/**
 * Each artwork kind has its own shape: covers are portrait, banners wide,
 * logos wide with transparency and icons square. Matching the preview to the
 * real orientation keeps thumbnails from being cropped into nonsense.
 */
const layoutFor: Record<
  ArtworkKind,
  { aspect: string; fit: "cover" | "contain"; minWidth: string; preview: string }
> = {
  grid: { aspect: "aspect-[2/3]", fit: "cover", minWidth: "120px", preview: "max-h-40" },
  wide: { aspect: "aspect-[92/43]", fit: "cover", minWidth: "220px", preview: "max-h-28" },
  hero: { aspect: "aspect-video", fit: "cover", minWidth: "260px", preview: "max-h-28" },
  logo: { aspect: "aspect-video", fit: "contain", minWidth: "220px", preview: "max-h-24" },
  icon: { aspect: "aspect-square", fit: "contain", minWidth: "96px", preview: "max-h-16" },
};

export function ArtworkModal({ gameId, onClose }: { gameId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<ArtworkKind>("grid");
  const [page, setPage] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Picking an option only selects it; nothing is downloaded until confirmed.
  const [selected, setSelected] = useState<ArtworkOption | null>(null);

  useEffect(() => {
    setSelected(null);
  }, [tab, page]);

  const { data: game } = useQuery({
    queryKey: ["game", gameId],
    queryFn: () => api.getGame(gameId),
  });
  const searchField = useFocusableInput(
    "artwork-search-input",
    "artwork",
    searchTerm,
    setSearchTerm,
  );

  const { data: options, isPending } = useQuery({
    queryKey: ["artworkOptions", gameId, tab, page],
    queryFn: () => api.listArtworkOptions(gameId, tab, page),
    enabled: Boolean(game?.sgdbGameId),
  });

  const debouncedTerm = useDebounced(searchTerm.trim(), 350);
  const { data: searchResults } = useQuery({
    queryKey: ["sgdbSearch", debouncedTerm],
    queryFn: () => api.sgdbSearch(debouncedTerm),
    enabled: searchOpen && debouncedTerm.length >= 2,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["games"] });
    void queryClient.invalidateQueries({ queryKey: ["game", gameId] });
    void queryClient.invalidateQueries({ queryKey: ["artworkOptions", gameId] });
  };

  const setArtwork = useMutation({
    mutationFn: (option: { id: number; url: string }) =>
      api.setArtwork(gameId, tab, {
        type: "sgdb",
        remoteId: option.id,
        remoteUrl: option.url,
      }),
    onSuccess: () => {
      setSelected(null);
      invalidate();
    },
    onError: (cause) => setError(cause instanceof Error ? cause.message : String(cause)),
  });

  const useLocal = async () => {
    setError(null);
    const picked = await open({
      multiple: false,
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "ico"] }],
    });
    if (typeof picked !== "string") return;
    try {
      await api.setArtwork(gameId, tab, { type: "local", path: picked });
      invalidate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const reset = async () => {
    setError(null);
    try {
      await api.resetArtwork(gameId, tab);
      invalidate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const pickDifferentGame = async (sgdbId: number) => {
    setError(null);
    try {
      await api.updateGame(gameId, { sgdbGameId: sgdbId });
      await api.refreshMetadata(gameId);
      setSearchOpen(false);
      invalidate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const current = artworkOf(game, tab);
  const currentSrc = artworkSrc(current, true);

  return (
    <Modal title={`Artwork — ${game?.title ?? ""}`} onClose={onClose} width="min(860px, 94vw)">
      <div className="flex flex-col gap-[var(--sp-4)]">
        <div className="flex flex-wrap items-center gap-[var(--sp-2)]">
          {tabs.map((item) => (
            <FocusableButton
              key={item.kind}
              id={`art-tab-${item.kind}`}
              group="artwork"
              aria-pressed={tab === item.kind}
              onSelect={() => {
                setTab(item.kind);
                setPage(0);
              }}
              className={`rounded-[var(--radius-sm)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] ${
                tab === item.kind
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {item.label}
            </FocusableButton>
          ))}
          <div className="ml-auto flex gap-[var(--sp-2)]">
            <FocusableButton id="art-use-local" group="artwork" onSelect={() => void useLocal()} className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]">
              Use local image…
            </FocusableButton>
            <FocusableButton id="art-reset" group="artwork" onSelect={() => void reset()} className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]">
              Reset to automatic
            </FocusableButton>
            <FocusableButton id="art-search-toggle" group="artwork" aria-expanded={searchOpen} onSelect={() => setSearchOpen((open) => !open)} className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]">
              Search a different game
            </FocusableButton>
          </div>
        </div>

        {searchOpen && (
          <div className="rounded-[var(--radius-sm)] bg-[var(--surface-2)] p-[var(--sp-3)]">
            <input
              ref={searchField.ref}
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search SteamGridDB"
              className={`mb-[var(--sp-2)] w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-1)] px-[var(--sp-3)] py-[var(--sp-2)] outline-none focus:border-[var(--accent)] ${searchField.focused ? "focus-ring" : ""}`}
            />
            <div className="flex flex-wrap gap-[var(--sp-2)]">
              {(searchResults ?? []).map((result) => (
                <FocusableButton
                  key={result.id}
                  id={`art-search-${result.id}`}
                  group="artwork"
                  onSelect={() => void pickDifferentGame(result.id)}
                  className="flex items-center gap-[var(--sp-2)] rounded-[var(--radius-sm)] border border-transparent bg-[var(--surface-1)] p-[var(--sp-2)] text-left hover:border-[var(--accent)]"
                >
                  {result.thumb && <img src={result.thumb} alt="" className="h-12 w-8 rounded-[3px] object-cover" />}
                  <span className="text-[length:var(--text-sm)]">{result.name}</span>
                </FocusableButton>
              ))}
              {debouncedTerm.length >= 2 && (searchResults ?? []).length === 0 && (
                <span className="text-[length:var(--text-sm)] text-[var(--text-muted)]">No matches.</span>
              )}
            </div>
          </div>
        )}

        {tab === "wide" && (
          <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
            The horizontal cover (920×430) is shown on the wide
            most-recently-played tile on Home, at exactly its own size.
          </p>
        )}
        {tab === "hero" && (
          <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
            The banner is the big background artwork shown behind the game
            while you browse.
          </p>
        )}

        {currentSrc && (
          <div className="flex items-center gap-[var(--sp-4)] rounded-[var(--radius-sm)] bg-[var(--surface-2)] p-[var(--sp-3)]">
            <img
              src={currentSrc}
              alt="Current artwork"
              className={`${layoutFor[tab].preview} max-w-52 rounded-[var(--radius-sm)] bg-black/30 object-contain`}
            />
            <div className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
              Current {tab} · {current?.source === "local" ? "local image" : "SteamGridDB"}
            </div>
          </div>
        )}

        {!game?.sgdbGameId ? (
          <p className="py-[var(--sp-6)] text-center text-[var(--text-muted)]">
            Search for this game on SteamGridDB first (Refresh metadata or Search a
            different game).
          </p>
        ) : isPending ? (
          <p className="py-[var(--sp-6)] text-center text-[var(--text-muted)]">Loading alternatives…</p>
        ) : (
          <>
            <div
              className="grid max-h-[46vh] gap-[var(--sp-3)] overflow-auto p-[var(--sp-2)]"
              style={{
                gridTemplateColumns: `repeat(auto-fill, minmax(${layoutFor[tab].minWidth}, 1fr))`,
              }}
            >
              {(options?.items ?? []).map((option) => (
                <FocusableButton
                  key={option.id}
                  id={`art-${tab}-${option.id}`}
                  group="artwork"
                  onSelect={() => setSelected(option)}
                  title={`${option.width}×${option.height}${option.style ? ` · ${option.style}` : ""}`}
                  className={`group overflow-hidden rounded-[var(--radius-sm)] border bg-[var(--surface-2)] transition-colors hover:border-[var(--accent)] ${
                    selected?.id === option.id
                      ? "border-[var(--accent)] ring-2 ring-[var(--accent)]"
                      : "border-transparent"
                  }`}
                >
                  <img
                    src={option.thumb}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className={`${layoutFor[tab].aspect} w-full ${
                      layoutFor[tab].fit === "cover" ? "object-cover" : "object-contain p-2"
                    } transition-transform group-hover:scale-[1.02]`}
                  />
                </FocusableButton>
              ))}
            </div>
            {selected && (
              <div className="flex flex-wrap items-center justify-between gap-[var(--sp-3)] rounded-[var(--radius-sm)] border border-[var(--accent)] bg-[var(--surface-2)] p-[var(--sp-3)]">
                <div className="flex min-w-0 items-center gap-[var(--sp-3)]">
                  <img
                    src={selected.thumb}
                    alt=""
                    className="h-16 max-w-28 rounded-[var(--radius-sm)] bg-black/30 object-contain"
                  />
                  <span className="truncate text-[length:var(--text-sm)] text-[var(--text-muted)]">
                    {selected.width}×{selected.height}
                    {selected.style ? ` · ${selected.style}` : ""}
                  </span>
                </div>
                <div className="flex gap-[var(--sp-2)]">
                  <FocusableButton
                    id="artwork-cancel"
                    group="artwork"
                    onSelect={() => setSelected(null)}
                    className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
                  >
                    Cancel
                  </FocusableButton>
                  <FocusableButton
                    id="artwork-confirm"
                    group="artwork"
                    disabled={setArtwork.isPending}
                    onSelect={() => setArtwork.mutate(selected)}
                    className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)] disabled:opacity-50"
                  >
                    {setArtwork.isPending ? "Applying…" : "Use this artwork"}
                  </FocusableButton>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="text-[length:var(--text-xs)] text-[var(--text-muted)]">
                Page {page + 1}
              </span>
              <div className="flex gap-[var(--sp-2)]">
                <FocusableButton
                  id="art-page-prev"
                  group="artwork"
                  disabled={page === 0}
                  onSelect={() => setPage((current) => Math.max(0, current - 1))}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] disabled:opacity-40"
                >
                  Previous
                </FocusableButton>
                <FocusableButton
                  id="art-page-next"
                  group="artwork"
                  disabled={!options?.hasMore}
                  onSelect={() => setPage((current) => current + 1)}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] disabled:opacity-40"
                >
                  Next
                </FocusableButton>
              </div>
            </div>
          </>
        )}

        {error && <p className="text-[length:var(--text-sm)] text-[var(--danger)]">{error}</p>}
      </div>
    </Modal>
  );
}
