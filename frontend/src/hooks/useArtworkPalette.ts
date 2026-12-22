import { useEffect, useState } from "react";

import { adjustPalette, cssUrl, useAppearance } from "../lib/appearance";
import {
  DEFAULT_PALETTE,
  type Palette,
  paletteFromArtwork,
} from "../lib/artworkPalette";

/**
 * Applies colors taken from the album cover to the whole page, as strong
 * as the user's color intensity allows (Settings → Appearance).
 */
export function useArtworkPalette(artworkUrl: string | null | undefined) {
  const [palette, setPalette] = useState<Palette>(DEFAULT_PALETTE);
  const appearance = useAppearance();

  useEffect(() => {
    let cancelled = false;

    if (!artworkUrl) {
      setPalette(DEFAULT_PALETTE);
      return;
    }

    paletteFromArtwork(artworkUrl)
      .then((next) => !cancelled && setPalette(next))
      .catch(() => !cancelled && setPalette(DEFAULT_PALETTE));

    return () => {
      cancelled = true;
    };
  }, [artworkUrl]);

  const shown = adjustPalette(palette, appearance);

  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--c-bg", shown.background);
    root.setProperty("--c-bg-deep", shown.backgroundDeep);
    root.setProperty("--c-accent", shown.accent);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", shown.backgroundDeep);
  }, [shown.background, shown.backgroundDeep, shown.accent]);

  // For the "blurred album cover" background
  useEffect(() => {
    document.documentElement.style.setProperty("--cover-image", cssUrl(artworkUrl));
  }, [artworkUrl]);

  return shown;
}
