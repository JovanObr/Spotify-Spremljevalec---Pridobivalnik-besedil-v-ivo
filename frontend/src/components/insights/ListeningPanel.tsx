import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { api } from "../../api/client";
import type { HistoryPeriod, HistoryStatus, HistorySummary, StoredPlay } from "../../api/types";
import { useHistoryPlays, useHistoryStatus, useHistorySummary } from "../../hooks/queries";
import { formatDuration, formatTotalDuration } from "../../lib/format";
import { LOCALE } from "../../lib/locale";
import { strings } from "../../lib/strings";
import { usePlayback } from "../../playback/PlaybackProvider";
import { TrashIcon } from "../icons";

const PERIODS: HistoryPeriod[] = ["today", "week", "month", "all"];
const PAGE = 30;

/**
 * Your listening: statistics and history from the listening history
 * service, a separate process the server reaches over a named pipe.
 * Works (and explains itself) when that service isn't running.
 */
export function ListeningPanel() {
  const [period, setPeriod] = useState<HistoryPeriod>("week");
  const status = useHistoryStatus();
  const summary = useHistorySummary(period);
  const queryClient = useQueryClient();
  const { notify } = usePlayback();

  // When the service comes back, refill everything (and say so)
  const wasAvailable = useRef<boolean | undefined>(undefined);
  const available = status.data?.available;
  useEffect(() => {
    if (available && wasAvailable.current === false) {
      notify(strings.listening.back);
      queryClient.invalidateQueries({ queryKey: ["history"] });
    }
    if (available !== undefined) wasAvailable.current = available;
  }, [available, notify, queryClient]);

  const data = summary.data?.summary ?? null;

  return (
    <div>
      {status.data && !status.data.available && <OfflineBanner status={status.data} stale={Boolean(summary.data?.stale)} />}
      {status.data?.available && status.data.pending > 0 && (
        <p className="mb-6 text-sm text-ink-faint" aria-live="polite">
          {strings.listening.sending(status.data.pending)}
        </p>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label={strings.listening.period}>
        {PERIODS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={period === value}
            onClick={() => setPeriod(value)}
            className={`h-9 cursor-pointer rounded-full px-4 text-sm transition-colors ${
              period === value ? "bg-line font-[600] text-ink" : "text-ink-soft ring-1 ring-line hover:bg-line hover:text-ink"
            }`}
          >
            {strings.listening.periods[value]}
          </button>
        ))}
      </div>

      {data ? (
        <Summary data={data} />
      ) : (
        !summary.isPending && <p className="mt-8 text-ink-faint">{strings.listening.noData}</p>
      )}

      <History available={Boolean(available)} />

      <p className="mt-10 text-xs text-ink-faint">{strings.listening.via}</p>
    </div>
  );
}

function OfflineBanner({ status, stale }: { status: HistoryStatus; stale: boolean }) {
  return (
    <div role="status" className="mb-6 flex gap-3 rounded-xl border border-line bg-line/40 p-4 text-sm">
      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-[#e66767]" aria-hidden="true" />
      <div className="text-ink-soft">
        <p className="font-[600] text-ink">{strings.listening.offline}</p>
        <p className="mt-1">
          {status.pending > 0 && <>{strings.listening.waiting(status.pending)} </>}
          {stale && <>{strings.listening.staleNote} </>}
          {strings.listening.offlineHow}
        </p>
      </div>
    </div>
  );
}

function Summary({ data }: { data: HistorySummary }) {
  if (data.plays === 0) return <p className="mt-8 text-ink-faint">{strings.listening.emptyPeriod}</p>;

  const tiles = [
    { label: strings.listening.tiles.time, value: formatTotalDuration(data.listened_ms) },
    { label: strings.listening.tiles.plays, value: data.plays.toLocaleString(LOCALE) },
    {
      label: strings.listening.tiles.songs,
      value: data.distinct_tracks.toLocaleString(LOCALE),
      note: strings.listening.artists(data.distinct_artists),
    },
    { label: strings.listening.tiles.skipped, value: data.skips.toLocaleString(LOCALE), note: strings.listening.skipRate(data.skip_rate) },
  ];
  const maxArtist = Math.max(1, ...data.top_artists.map((a) => a.listened_ms));

  return (
    <>
      <dl className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-xl border border-line p-4">
            <dt className="text-sm text-ink-faint">{tile.label}</dt>
            <dd className="mt-1 text-2xl font-[650] text-ink tabular-nums">{tile.value}</dd>
            {tile.note && <dd className="mt-0.5 text-xs text-ink-faint">{tile.note}</dd>}
          </div>
        ))}
      </dl>

      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        <section aria-labelledby="top-artists">
          <h2 id="top-artists" className="text-base font-[600] text-ink">{strings.listening.topArtists}</h2>
          <ol className="mt-3 space-y-3">
            {data.top_artists.map((artist) => (
              <li key={artist.name}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate text-ink">{artist.name}</span>
                  <span className="shrink-0 text-ink-faint tabular-nums">{formatTotalDuration(artist.listened_ms)}</span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-line">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${(artist.listened_ms / maxArtist) * 100}%` }} />
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="top-songs">
          <h2 id="top-songs" className="text-base font-[600] text-ink">{strings.listening.topSongs}</h2>
          <ol className="mt-3 space-y-2.5">
            {data.top_tracks.map((track, index) => (
              <li key={track.uri ?? track.title} className="flex items-baseline gap-3 text-sm">
                <span className="w-4 shrink-0 text-right text-ink-faint tabular-nums">{index + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-ink">{track.title}</span>
                  <span className="block truncate text-ink-faint">{track.artist}</span>
                </span>
                <span className="shrink-0 text-ink-faint tabular-nums">{strings.listening.playsCount(track.plays)}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        <Bars
          title={strings.listening.byHour}
          note={strings.listening.byHourNote}
          values={data.by_hour_ms}
          labels={data.by_hour_ms.map((_, hour) => `${String(hour).padStart(2, "0")}:00`)}
          tick={(i) => (i % 6 === 0 ? String(i).padStart(2, "0") : "")}
        />
        {data.period !== "today" && (
          <Bars
            title={strings.listening.byDay}
            values={data.by_day.map((day) => day.listened_ms)}
            labels={data.by_day.map((day) => formatDay(day.date))}
            tick={(i, count) => (i === 0 || i === count - 1 ? formatDay(data.by_day[i].date) : "")}
          />
        )}
      </div>
    </>
  );
}

function formatDay(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(LOCALE, { day: "numeric", month: "short" });
}

/** A strip of bars (one colour: it's one measure), with a tooltip per bar. */
function Bars({
  title,
  note,
  values,
  labels,
  tick,
}: {
  title: string;
  note?: string;
  values: number[];
  labels: string[];
  tick: (index: number, count: number) => string;
}) {
  const max = Math.max(1, ...values);
  const [hover, setHover] = useState<number | null>(null);

  return (
    <section>
      <h2 className="text-base font-[600] text-ink">{title}</h2>
      {note && <p className="text-xs text-ink-faint">{note}</p>}
      <div className="relative mt-3">
        <div className="flex h-28 items-end gap-[2px]" onPointerLeave={() => setHover(null)}>
          {values.map((value, i) => (
            <div
              key={i}
              className="flex h-full flex-1 items-end"
              onPointerEnter={() => setHover(i)}
              aria-label={`${labels[i]}: ${formatTotalDuration(value)}`}
            >
              <div
                className={`w-full rounded-t-[4px] transition-colors ${hover === i ? "bg-ink" : "bg-accent"}`}
                style={{ height: value ? `${Math.max(3, (value / max) * 100)}%` : "2px", opacity: value ? 1 : 0.25 }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex gap-[2px] text-[11px] text-ink-faint">
          {values.map((_, i) => (
            <span key={i} className="flex-1 overflow-visible whitespace-nowrap">
              {tick(i, values.length)}
            </span>
          ))}
        </div>
        {hover != null && (
          <div className="pointer-events-none absolute -top-2 right-0 rounded-lg border border-line bg-bg-deep/95 px-3 py-1.5 text-sm shadow-xl">
            <span className="text-ink-faint">{labels[hover]}</span>{" "}
            <span className="text-ink tabular-nums">{formatTotalDuration(values[hover])}</span>
          </div>
        )}
      </div>
    </section>
  );
}

function History({ available }: { available: boolean }) {
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [confirming, setConfirming] = useState(false);
  const { data } = useHistoryPlays(search, limit);
  const queryClient = useQueryClient();
  const { notify } = usePlayback();

  // Search as you type, without a request per keystroke
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(input);
      setLimit(PAGE);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [input]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["history"] });
  const remove = useMutation({
    mutationFn: (play: StoredPlay) => api.deletePlay(play.id),
    onSuccess: () => {
      notify(strings.listening.deleted);
      refresh();
    },
    onError: () => notify(strings.listening.deleteFailed),
  });
  const clear = useMutation({
    mutationFn: api.clearHistory,
    onSuccess: (result) => {
      setConfirming(false);
      notify(strings.listening.cleared(result.deleted));
      refresh();
    },
    onError: () => notify(strings.listening.deleteFailed),
  });

  const history = data?.history;
  const items = history?.items ?? [];

  return (
    <section className="mt-12" aria-labelledby="history-heading">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="history-heading" className="mr-auto text-base font-[600] text-ink">
          {strings.listening.history}
          {history && <span className="ml-2 font-[400] text-ink-faint">{history.total.toLocaleString(LOCALE)}</span>}
        </h2>
        <input
          type="search"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={strings.listening.search}
          aria-label={strings.listening.search}
          className="h-9 w-full rounded-full bg-line px-4 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:w-64"
        />
        {confirming ? (
          <span className="flex items-center gap-2 text-sm">
            <span className="text-ink-soft">{strings.listening.clearConfirm}</span>
            <button
              type="button"
              onClick={() => clear.mutate()}
              disabled={clear.isPending}
              className="h-9 cursor-pointer rounded-full bg-[#e66767] px-3.5 font-[600] text-bg-deep"
            >
              {strings.listening.clearYes}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="h-9 cursor-pointer rounded-full px-3 text-ink-soft hover:text-ink">
              {strings.listening.clearNo}
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={!available || !history?.total}
            className="h-9 cursor-pointer rounded-full px-3.5 text-sm text-ink-soft ring-1 ring-line transition-colors hover:bg-line hover:text-ink disabled:cursor-default disabled:opacity-40"
          >
            {strings.listening.clear}
          </button>
        )}
      </div>

      {history && items.length === 0 ? (
        <p className="mt-4 text-ink-faint">{search ? strings.listening.noMatch : strings.listening.empty}</p>
      ) : (
        <ol className="mt-4 divide-y divide-line/70">
          {items.map((play) => (
            <li key={play.id} className="group flex items-center gap-4 py-2.5 text-sm">
              <span className="w-32 shrink-0 text-ink-faint tabular-nums max-sm:hidden">{formatWhen(play.started_at)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-ink">{play.title}</span>
                <span className="block truncate text-ink-faint">
                  {play.artists.join(", ")}
                  <span className="sm:hidden">, {formatWhen(play.started_at)}</span>
                </span>
              </span>
              {!play.completed && (
                <span className="shrink-0 rounded-full bg-line px-2 py-0.5 text-xs text-ink-soft">{strings.listening.skippedTag}</span>
              )}
              <span className="w-24 shrink-0 text-right text-ink-faint tabular-nums max-md:hidden">
                {play.duration_ms
                  ? strings.listening.listenedOf(formatDuration(play.listened_ms), formatDuration(play.duration_ms))
                  : formatDuration(play.listened_ms)}
              </span>
              <button
                type="button"
                onClick={() => remove.mutate(play)}
                disabled={!available || remove.isPending}
                aria-label={strings.listening.delete(play.title)}
                title={strings.listening.delete(play.title)}
                className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-ink-faint opacity-0 transition hover:bg-line hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 disabled:cursor-default max-lg:opacity-100 disabled:opacity-30"
              >
                <TrashIcon size={17} />
              </button>
            </li>
          ))}
        </ol>
      )}

      {history && history.total > items.length && (
        <button
          type="button"
          onClick={() => setLimit((value) => Math.min(200, value + PAGE))}
          disabled={limit >= 200}
          className="mt-4 h-9 cursor-pointer rounded-full px-4 text-sm text-ink-soft ring-1 ring-line hover:bg-line hover:text-ink disabled:opacity-40"
        >
          {strings.listening.more}
        </button>
      )}
    </section>
  );
}

/** "Today 14:05", "Yesterday 22:10", "25 Nov 09:30". */
function formatWhen(unixSeconds: number) {
  const date = new Date(unixSeconds * 1000);
  const time = date.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return `Today ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday ${time}`;
  return `${date.toLocaleDateString(LOCALE, { day: "numeric", month: "short" })} ${time}`;
}
