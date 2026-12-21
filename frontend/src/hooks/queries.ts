import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { ApiError, api } from "../api/client";
import type { HistoryPeriod, Track } from "../api/types";

const POLL_PLAYING_MS = 3000;
const POLL_IDLE_MS = 8000;
const POLL_SERVER_DOWN_MS = 4000;
// After an error a retry can't fix right away (403, 503 ...), keep checking
// slowly, so the page recovers on its own once the cause goes away.
const POLL_AFTER_ERROR_MS = 30_000;

function retryAfterMs(error: unknown, fallback: number) {
  return error instanceof ApiError && error.retryAfterSeconds
    ? error.retryAfterSeconds * 1000
    : fallback;
}

/** Errors that retrying will not fix. */
function isPermanent(error: unknown) {
  return error instanceof ApiError && [401, 403, 422, 503].includes(error.status);
}

// AI calls sometimes fail for a moment (the model is overloaded or returns
// an unreadable answer); the server answers 502 then. Try again after 3 s,
// then 5 s. Other errors (quota used up, no key) aren't retried, since a
// retry can't fix them and would only use more of the free quota.
const AI_RETRY_DELAYS_MS = [3000, 5000];

function retryAiFailure(failureCount: number, error: unknown) {
  return (
    error instanceof ApiError &&
    error.status === 502 &&
    failureCount < AI_RETRY_DELAYS_MS.length
  );
}

function aiRetryDelay(attemptIndex: number) {
  return AI_RETRY_DELAYS_MS[Math.min(attemptIndex, AI_RETRY_DELAYS_MS.length - 1)];
}

const aiRetry = { retry: retryAiFailure, retryDelay: aiRetryDelay };

export function useStatus() {
  return useQuery({
    queryKey: ["status"],
    queryFn: api.status,
    retry: false,
    // Keep checking while the server is down, so the page recovers itself
    refetchInterval: (query) => (query.state.error ? POLL_SERVER_DOWN_MS : false),
  });
}

export function useNowPlaying(enabled: boolean) {
  return useQuery({
    queryKey: ["now-playing"],
    queryFn: api.nowPlaying,
    enabled,
    retry: false,
    refetchIntervalInBackground: true,
    refetchInterval: (query) => {
      const { error, data } = query.state;
      if (error) {
        // Logged out: the status check shows the connect screen instead
        if (error instanceof ApiError && error.status === 401) return false;
        if (isPermanent(error)) return retryAfterMs(error, POLL_AFTER_ERROR_MS);
        return retryAfterMs(error, POLL_IDLE_MS);
      }
      return data?.playback ? POLL_PLAYING_MS : POLL_IDLE_MS;
    },
  });
}

export function useLyrics(track: Track | undefined) {
  return useQuery({
    queryKey: ["lyrics", track?.id, track?.title, track?.artist],
    queryFn: () => api.lyrics(track!),
    enabled: Boolean(track),
    staleTime: Infinity, // lyrics for a track never change
    retry: (count, error) => !isPermanent(error) && count < 2,
    retryDelay: (_, error) => retryAfterMs(error, 5000),
  });
}

/** Settings kept on the server (Settings page): facts language, prefetching ... */
export function useServerSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: api.settings,
    staleTime: Infinity, // only this page changes them
    retry: (count, error) => !isPermanent(error) && count < 2,
  });
}

/**
 * The language AI facts and explanations are written in, or null until the
 * settings arrive (asking before then could spend quota on the wrong language).
 * Falls back to English if the server can't tell.
 */
export function useFactsLanguage(): string | null {
  const { data, isError } = useServerSettings();
  return data?.facts_language ?? (isError ? "English" : null);
}

export function useFacts(track: Track | undefined, enabled: boolean) {
  const language = useFactsLanguage();
  return useQuery({
    queryKey: ["facts", track?.id, track?.title, language],
    queryFn: () => api.facts(track!, language!),
    enabled: enabled && Boolean(track) && language !== null,
    staleTime: Infinity,
    ...aiRetry, // only temporary failures; the user can still retry by hand
  });
}

/** Line-by-line lyrics translation; language null means "off". */
export function useTranslation(track: Track | undefined, language: string | null) {
  return useQuery({
    queryKey: ["translation", track?.id, track?.title, track?.artist, language],
    queryFn: () => api.translation(track!, language!),
    enabled: Boolean(track && language),
    staleTime: Infinity,
    ...aiRetry,
  });
}

/** "Explain the lyrics", fetched only once the user asks. */
export function useMeaning(track: Track | undefined, enabled: boolean) {
  const language = useFactsLanguage();
  return useQuery({
    queryKey: ["meaning", track?.id, track?.title, track?.artist, language],
    queryFn: () => api.meaning(track!, language!),
    enabled: enabled && Boolean(track) && language !== null,
    staleTime: Infinity,
    ...aiRetry,
  });
}

export function usePlaylists() {
  return useQuery({
    queryKey: ["playlists"],
    queryFn: api.playlists,
    select: (data) => data.items,
    staleTime: 60_000,
    retry: (count, error) => !isPermanent(error) && count < 2,
  });
}

export function usePlaylist(id: string) {
  return useQuery({
    queryKey: ["playlist", id],
    queryFn: () => api.playlist(id),
    staleTime: 60_000,
    retry: (count, error) =>
      !isPermanent(error) && !(error instanceof ApiError && error.status === 404) && count < 2,
  });
}

/** A playlist's tracks, 50 at a time. Keyed by snapshot so edits refresh it. */
export function usePlaylistItems(id: string, snapshotId: string | null | undefined, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ["playlist-items", id, snapshotId],
    queryFn: ({ pageParam }) => api.playlistItems(id, pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.next_offset ?? undefined,
    enabled,
    staleTime: 5 * 60_000,
    retry: (count, error) => !isPermanent(error) && count < 2,
  });
}

export function useRecommendations(track: Track | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["recommendations", track?.uri ?? `${track?.artist}|${track?.title}`],
    queryFn: () => api.recommendations(track!),
    enabled: enabled && Boolean(track),
    staleTime: Infinity,
    ...aiRetry, // only temporary failures; the user can still retry by hand
  });
}

// Phase 4

/** The queue; refreshed whenever the current song changes. */
export function useQueue(currentUri: string | null | undefined) {
  return useQuery({
    queryKey: ["queue", currentUri],
    queryFn: api.queue,
    staleTime: 10_000,
    retry: (count, error) => !isPermanent(error) && count < 1,
  });
}

export function useDevices(enabled: boolean) {
  return useQuery({
    queryKey: ["devices"],
    queryFn: api.devices,
    select: (data) => data.items,
    enabled,
    staleTime: 0,
    retry: false,
  });
}

export function useLikedTracks() {
  return useInfiniteQuery({
    queryKey: ["liked-tracks"],
    queryFn: ({ pageParam }) => api.likedTracks(pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.next_offset ?? undefined,
    staleTime: 30_000,
    retry: (count, error) => !isPermanent(error) && count < 2,
  });
}

/** The last songs played (up to 50), newest first. */
export function useRecentlyPlayed() {
  return useQuery({
    queryKey: ["recently-played"],
    queryFn: api.recentlyPlayed,
    select: (data) => data.items,
    staleTime: 30_000,
    retry: (count, error) => !isPermanent(error) && count < 2,
  });
}

/** Whether one song is liked. */
export function useIsLiked(uri: string | null | undefined) {
  return useQuery({
    queryKey: ["liked", uri],
    queryFn: async () => (await api.likedContains([uri!]))[uri!] ?? false,
    enabled: Boolean(uri),
    staleTime: 60_000,
    retry: false,
  });
}

export function useSearch(query: string) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: ["search", trimmed.toLowerCase()],
    queryFn: () => api.search(trimmed),
    enabled: trimmed.length > 0,
    staleTime: 60_000,
    placeholderData: (previous) => previous, // keep old results while typing
    retry: (count, error) => !isPermanent(error) && count < 1,
  });
}

// Data sources: Wikipedia, CountryInfoService, SiStat

/** Song and artist details for the current song (scraped from Wikipedia). */
export function useDetails(track: Track | undefined) {
  return useQuery({
    queryKey: ["details", track?.artists[0] ?? track?.artist, track?.title],
    queryFn: () => api.details(track!),
    enabled: Boolean(track),
    staleTime: 60 * 60_000, // the server keeps them a week; no need to ask often
    retry: (count, error) => !isPermanent(error) && count < 1,
  });
}

export function useStats() {
  return useQuery({
    queryKey: ["stats"],
    queryFn: api.stats,
    staleTime: 60 * 60_000,
    retry: (count, error) => !isPermanent(error) && count < 1,
  });
}

/** The sources page refreshes itself while open, to show requests as they happen. */
export function useSources() {
  return useQuery({
    queryKey: ["sources"],
    queryFn: api.sources,
    refetchInterval: 5000,
    retry: false,
  });
}

// Your listening

/** Whether the history service answers; checked often so the page reacts quickly. */
export function useHistoryStatus() {
  return useQuery({
    queryKey: ["history", "status"],
    queryFn: api.historyStatus,
    refetchInterval: 3000,
    retry: false,
  });
}

export function useHistorySummary(period: HistoryPeriod) {
  return useQuery({
    queryKey: ["history", "summary", period],
    queryFn: () => api.historySummary(period),
    refetchInterval: 10_000,
    placeholderData: (previous) => previous,
    retry: false,
  });
}

export function useHistoryPlays(search: string, limit: number) {
  return useQuery({
    queryKey: ["history", "plays", search.trim().toLowerCase(), limit],
    queryFn: () => api.historyPlays(search.trim(), limit),
    refetchInterval: 10_000,
    placeholderData: (previous) => previous,
    retry: false,
  });
}
