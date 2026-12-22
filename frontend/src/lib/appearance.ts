// How the app looks, chosen in Settings and remembered in this browser:
// how strongly the album colors are used, the page background, and the
// lyrics' font, size and current-line highlight.
//
// The choices are applied as CSS variables and data attributes on <html>
// (see applyAppearance and index.css), so no component has to re-render
// for the colors or the background to change.

import { useSyncExternalStore } from "react";

import type { Palette } from "./artworkPalette";
import { createStoredValue } from "./storage";

export const BACKGROUNDS = ["gradient", "solid", "cover", "moving"] as const;
export const LYRICS_FONTS = ["app", "serif", "system"] as const;
export const LYRICS_SIZES = ["small", "medium", "large", "xlarge"] as const;
export const HIGHLIGHTS = ["scale", "color", "glow"] as const;

export type Background = (typeof BACKGROUNDS)[number];
export type LyricsFont = (typeof LYRICS_FONTS)[number];
export type LyricsSize = (typeof LYRICS_SIZES)[number];
export type Highlight = (typeof HIGHLIGHTS)[number];

export interface Appearance {
  /** false: neutral colors whatever the album cover */
  albumColors: boolean;
  /** How much of the album's color to use, 20 (muted) to 100 (vivid) */
  intensity: number;
  background: Background;
  lyricsFont: LyricsFont;
  lyricsSize: LyricsSize;
  highlight: Highlight;
}

export const MIN_INTENSITY = 20;
export const MAX_INTENSITY = 100;

export const DEFAULT_APPEARANCE: Appearance = {
  albumColors: true,
  intensity: MAX_INTENSITY,
  background: "gradient",
  lyricsFont: "app",
  lyricsSize: "medium",
  highlight: "scale",
};

export const LYRICS_FONT_FAMILIES: Record<LyricsFont, string> = {
  app: 'var(--font-sans)',
  serif: 'ui-serif, "Iowan Old Style", Georgia, Cambria, "Times New Roman", serif',
  system: 'system-ui, "Segoe UI Variable Text", "Segoe UI", Roboto, sans-serif',
};

export const LYRICS_SCALES: Record<LyricsSize, number> = {
  small: 0.82,
  medium: 1,
  large: 1.18,
  xlarge: 1.36,
};

/** Warm greys used when album colors are off. */
export const NEUTRAL_PALETTE: Palette = {
  background: "hsl(30 5% 15%)",
  backgroundDeep: "hsl(30 5% 8%)",
  accent: "hsl(40 25% 88%)",
};

function oneOf<T extends string>(options: readonly T[], value: unknown, fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

export function parseAppearance(raw: string | null): Appearance {
  if (!raw) return DEFAULT_APPEARANCE;
  let data: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return DEFAULT_APPEARANCE;
    data = parsed;
  } catch {
    return DEFAULT_APPEARANCE;
  }
  const d = DEFAULT_APPEARANCE;
  const intensity = Number(data.intensity);
  return {
    albumColors: typeof data.albumColors === "boolean" ? data.albumColors : d.albumColors,
    intensity: Number.isFinite(intensity) ? clampIntensity(intensity) : d.intensity,
    background: oneOf(BACKGROUNDS, data.background, d.background),
    lyricsFont: oneOf(LYRICS_FONTS, data.lyricsFont, d.lyricsFont),
    lyricsSize: oneOf(LYRICS_SIZES, data.lyricsSize, d.lyricsSize),
    highlight: oneOf(HIGHLIGHTS, data.highlight, d.highlight),
  };
}

export function clampIntensity(value: number): number {
  return Math.round(Math.max(MIN_INTENSITY, Math.min(MAX_INTENSITY, value)));
}

export const appearanceStore = createStoredValue<Appearance>(
  "sc.appearance",
  parseAppearance,
  (value) => {
    const same = (Object.keys(DEFAULT_APPEARANCE) as (keyof Appearance)[]).every(
      (key) => value[key] === DEFAULT_APPEARANCE[key],
    );
    return same ? null : JSON.stringify(value);
  },
);

export function setAppearance(changes: Partial<Appearance>) {
  appearanceStore.set({ ...appearanceStore.get(), ...changes });
}

export function resetAppearance() {
  appearanceStore.set(DEFAULT_APPEARANCE);
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(appearanceStore.subscribe, appearanceStore.get);
}

const HSL = /^hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*\)$/;

/** Scale a color's saturation by factor (0-1); other formats are returned unchanged. */
export function mute(color: string, factor: number): string {
  const match = HSL.exec(color);
  if (!match) return color;
  const [, h, s, l] = match;
  const saturation = Math.round(Number(s) * factor * 10) / 10;
  return `hsl(${h} ${saturation}% ${l}%)`;
}

/** The colors to show for the album palette, given the user's choices. */
export function adjustPalette(palette: Palette, appearance: Appearance): Palette {
  if (!appearance.albumColors) return NEUTRAL_PALETTE;
  const factor = clampIntensity(appearance.intensity) / MAX_INTENSITY;
  if (factor === 1) return palette;
  return {
    background: mute(palette.background, factor),
    backgroundDeep: mute(palette.backgroundDeep, factor),
    accent: mute(palette.accent, factor),
  };
}

/** Put the non-color choices on <html>, where index.css picks them up. */
export function applyAppearance(appearance: Appearance, root: HTMLElement = document.documentElement) {
  root.dataset.background = appearance.background;
  root.dataset.lyricsHighlight = appearance.highlight;
  root.style.setProperty("--lyrics-font", LYRICS_FONT_FAMILIES[appearance.lyricsFont]);
  root.style.setProperty("--lyrics-scale", String(LYRICS_SCALES[appearance.lyricsSize]));
  // The blurred cover follows the color choices too
  const saturation = appearance.albumColors ? clampIntensity(appearance.intensity) / MAX_INTENSITY : 0;
  root.style.setProperty("--cover-saturation", String(saturation));
}

/** CSS url() for an image address (web or data: image), or "none". */
export function cssUrl(url: string | null | undefined): string {
  if (!url || !/^(https?:\/\/|data:image\/)/i.test(url)) return "none";
  return `url("${url.replace(/["\\\n\r]/g, (ch) => encodeURIComponent(ch))}")`;
}
