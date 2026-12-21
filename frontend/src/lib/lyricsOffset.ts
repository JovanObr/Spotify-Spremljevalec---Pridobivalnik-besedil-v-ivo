// Per-song lyrics timing. LRCLIB's timings sometimes don't match the
// recording Spotify plays; the user can nudge them earlier or later, and the
// choice is remembered per song in this browser.

import { useSyncExternalStore } from "react";

import type { Track } from "../api/types";
import { createStoredValue } from "./storage";

export const OFFSET_STEP_MS = 250;
export const MAX_OFFSET_MS = 10_000;

type Offsets = Record<string, number>;

function parse(raw: string | null): Offsets {
  if (!raw) return {};
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data)) return {};
    return Object.fromEntries(
      Object.entries(data).filter(
        (entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1]),
      ),
    );
  } catch {
    return {};
  }
}

export const offsetStore = createStoredValue<Offsets>(
  "sc.lyrics.offsets",
  parse,
  (offsets) => (Object.keys(offsets).length ? JSON.stringify(offsets) : null),
);

export function offsetKey(track: Pick<Track, "uri" | "artist" | "title">): string {
  return track.uri ?? `${track.artist}|${track.title}`;
}

export function clampOffset(ms: number): number {
  const rounded = Math.round(ms / OFFSET_STEP_MS) * OFFSET_STEP_MS;
  return Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, rounded));
}

export function setOffset(key: string, ms: number) {
  const next = { ...offsetStore.get() };
  const value = clampOffset(ms);
  if (value === 0) delete next[key];
  else next[key] = value;
  offsetStore.set(next);
}

export function clearOffsets() {
  offsetStore.set({});
}

/**
 * How much earlier (positive) or later (negative) to show this song's
 * lyrics, in milliseconds, and functions to change it.
 */
export function useLyricsOffset(track: Track) {
  const offsets = useSyncExternalStore(offsetStore.subscribe, offsetStore.get);
  const key = offsetKey(track);
  const offset = offsets[key] ?? 0;
  return {
    offset,
    earlier: () => setOffset(key, offset + OFFSET_STEP_MS),
    later: () => setOffset(key, offset - OFFSET_STEP_MS),
    reset: () => setOffset(key, 0),
  };
}

/** Number of songs with an adjusted timing (Settings page). */
export function useAdjustedSongCount() {
  const offsets = useSyncExternalStore(offsetStore.subscribe, offsetStore.get);
  return Object.keys(offsets).length;
}
