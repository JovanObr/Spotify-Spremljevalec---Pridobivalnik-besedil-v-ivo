import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "../api/client";
import type { LyricsResponse, Track } from "../api/types";
import { offsetStore } from "../lib/lyricsOffset";
import { LyricsView } from "./LyricsView";

const track: Track = {
  id: "t1", title: "Song", artist: "Artist", artists: ["Artist"], album: "Album", duration_ms: 200_000,
  artwork_url: null, spotify_url: null, uri: "spotify:track:t1", thumbnail_url: null,
  is_local: false, is_playable: true, album_uri: null,
};

const LYRICS: LyricsResponse = {
  found: true,
  lyrics: {
    track_name: "Song", artist_name: "Artist", album_name: "Album", instrumental: false,
    plain_lyrics: "First\nSecond\nThird", source: "LRCLIB",
    lines: [
      { time_ms: 10_000, text: "First" },
      { time_ms: 20_000, text: "Second" },
      { time_ms: 30_000, text: "Third" },
    ],
  },
};

function show(progressMs: number, onSeek = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = (progress: number) => (
    <QueryClientProvider client={client}>
      <LyricsView track={track} progressMs={progress} onSeek={onSeek} aiEnabled={false} />
    </QueryClientProvider>
  );
  const result = render(view(progressMs));
  return { ...result, rerenderAt: (progress: number) => result.rerender(view(progress)), onSeek };
}

const activeLine = () => document.querySelector("[aria-current='true']")?.textContent;

beforeEach(() => {
  window.localStorage.clear();
  offsetStore.reload();
  vi.spyOn(api, "lyrics").mockResolvedValue(LYRICS);
  // jsdom has no layout: these are only called to scroll the active line
  Element.prototype.scrollTo = vi.fn();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
});

describe("LyricsView", () => {
  it("highlights the line being sung", async () => {
    show(21_000);
    await screen.findByText("Second");
    expect(activeLine()).toBe("Second");
  });

  it("can show the lyrics earlier for this song, and remembers it", async () => {
    show(19_000);
    await screen.findByText("Second");
    expect(activeLine()).toBe("First");

    // 1 s earlier: at 19 s the line sung at 20 s is shown
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByLabelText("Show lyrics earlier"));

    expect(activeLine()).toBe("Second");
    expect(screen.getByText("1 s earlier")).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem("sc.lyrics.offsets")!)).toEqual({ "spotify:track:t1": 1000 });
  });

  it("jumps to where a line is really sung, taking the timing into account", async () => {
    const { onSeek } = show(0);
    await screen.findByText("Third");

    fireEvent.click(screen.getByLabelText("Show lyrics later")); // lines shown 0.25 s later
    fireEvent.click(screen.getByText("Third"));

    expect(onSeek).toHaveBeenCalledWith(30_250);
  });

  it("goes back to the original timing", async () => {
    show(0);
    await screen.findByText("First");
    fireEvent.click(screen.getByLabelText("Show lyrics earlier"));

    fireEvent.click(screen.getByTitle("Back to the original timing"));

    expect(screen.getByText("On time")).toBeTruthy();
    expect(window.localStorage.getItem("sc.lyrics.offsets")).toBeNull();
  });

  it("lines are buttons, so they work from the keyboard", async () => {
    show(0);
    expect((await screen.findByText("Second")).closest("button")).not.toBeNull();
  });
});
