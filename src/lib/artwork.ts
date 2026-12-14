import { convertFileSrc } from "@tauri-apps/api/core";
import type { Artwork, ArtworkKind, Game } from "../types";

/** Artwork of a kind, or null. */
export function artworkOf(game: Game | undefined, kind: ArtworkKind): Artwork | null {
  return game?.artwork.find((item) => item.kind === kind) ?? null;
}

/**
 * Turn a local artwork path into a displayable URL. `?v=updatedAt` busts the
 * cache whenever the image is replaced.
 */
export function artworkSrc(artwork: Artwork | null, preferThumb = false): string | null {
  if (!artwork) return null;
  const path = (preferThumb && artwork.thumbPath) || artwork.localPath;
  try {
    return `${convertFileSrc(path)}?v=${artwork.updatedAt}`;
  } catch {
    // Running outside Tauri (e.g. a browser preview): no asset protocol.
    return null;
  }
}

/** Displayable URL for a recorded screenshot path (null outside Tauri). */
export function localFileSrc(path: string): string | null {
  try {
    return convertFileSrc(path);
  } catch {
    return null;
  }
}

/** Gradient placeholder derived from the accent colour. */
export const placeholderGradient =
  "linear-gradient(150deg, var(--surface-2), var(--bg))";
