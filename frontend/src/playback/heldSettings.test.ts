import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Playback } from "../api/types";
import { type HeldSettings, withHeldSettings } from "./PlaybackProvider";

function playback(overrides: Partial<Playback> = {}): Playback {
  return {
    track: {
      id: "a", title: "Song", artist: "Artist", artists: ["Artist"], album: "Album", duration_ms: 1,
      artwork_url: null, spotify_url: null, uri: "spotify:track:a", thumbnail_url: null,
      is_local: false, is_playable: true, album_uri: null,
    },
    is_playing: true,
    progress_ms: 0,
    context_uri: null,
    shuffle: false,
    repeat: "off",
    device: { id: "d", name: "Desk", type: "Computer", is_active: true, volume_percent: 50, supports_volume: true },
    ...overrides,
  };
}

beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => vi.useRealTimers());

describe("withHeldSettings", () => {
  it("shows the new value while Spotify still reports the old one", () => {
    const held: HeldSettings = {
      shuffle: { value: true, until: Date.now() + 5000 },
      repeat: { value: "track", until: Date.now() + 5000 },
      volume: { value: 80, until: Date.now() + 5000 },
    };

    const result = withHeldSettings(playback(), held)!;

    expect(result.shuffle).toBe(true);
    expect(result.repeat).toBe("track");
    expect(result.device?.volume_percent).toBe(80);
  });

  it("lets go once Spotify agrees", () => {
    const held: HeldSettings = { shuffle: { value: true, until: Date.now() + 5000 } };

    withHeldSettings(playback({ shuffle: true }), held);

    expect(held.shuffle).toBeUndefined();
  });

  it("lets go when time runs out, showing what Spotify says", () => {
    const held: HeldSettings = { repeat: { value: "context", until: Date.now() + 5000 } };
    vi.advanceTimersByTime(5001);

    const result = withHeldSettings(playback(), held)!;

    expect(result.repeat).toBe("off");
    expect(held.repeat).toBeUndefined();
  });

  it("passes nothing-playing through", () => {
    expect(withHeldSettings(null, { shuffle: { value: true, until: Date.now() + 5000 } })).toBeNull();
  });
});
