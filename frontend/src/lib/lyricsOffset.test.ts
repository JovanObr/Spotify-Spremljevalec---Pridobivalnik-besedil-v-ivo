import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { Track } from "../api/types";
import { clampOffset, clearOffsets, offsetKey, offsetStore, setOffset, useAdjustedSongCount, useLyricsOffset } from "./lyricsOffset";

const STORAGE_KEY = "sc.lyrics.offsets";

function track(uri: string | null = "spotify:track:abc"): Track {
  return {
    id: "abc", title: "Song", artist: "Artist", artists: ["Artist"], album: "Album",
    duration_ms: 200_000, artwork_url: null, spotify_url: null, uri, thumbnail_url: null,
    is_local: false, is_playable: true, album_uri: null,
  };
}

beforeEach(() => {
  window.localStorage.clear();
  offsetStore.reload();
});

describe("lyrics offsets", () => {
  it("round to 0.25 s steps and stay within ±10 s", () => {
    expect(clampOffset(380)).toBe(500);
    expect(clampOffset(-120)).toBe(-0);
    expect(clampOffset(60_000)).toBe(10_000);
    expect(clampOffset(-60_000)).toBe(-10_000);
  });

  it("are keyed by URI, or artist and title for local files", () => {
    expect(offsetKey(track())).toBe("spotify:track:abc");
    expect(offsetKey(track(null))).toBe("Artist|Song");
  });

  it("are remembered in this browser, and removed again at zero", () => {
    setOffset("a", 750);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!)).toEqual({ a: 750 });

    setOffset("a", 0);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("ignore damaged saved data", () => {
    window.localStorage.setItem(STORAGE_KEY, "{oops");
    offsetStore.reload();
    expect(offsetStore.get()).toEqual({});

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ a: 500, b: "x", c: null }));
    offsetStore.reload();
    expect(offsetStore.get()).toEqual({ a: 500 });
  });

  it("change through the hook, and every user sees the change", () => {
    const song = renderHook(() => useLyricsOffset(track()));
    const count = renderHook(() => useAdjustedSongCount());

    act(() => song.result.current.earlier());
    act(() => song.result.current.earlier());
    expect(song.result.current.offset).toBe(500);
    expect(count.result.current).toBe(1);

    act(() => song.result.current.later());
    expect(song.result.current.offset).toBe(250);

    act(() => clearOffsets());
    expect(song.result.current.offset).toBe(0);
    expect(count.result.current).toBe(0);
  });
});
