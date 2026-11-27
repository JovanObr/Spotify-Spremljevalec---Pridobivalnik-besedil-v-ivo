"""
Turns the stream of "what's playing" snapshots into finished listens.

Whoever polls Spotify (the web server every few seconds, the gRPC server)
feeds each snapshot to observe(). When the song changes, starts over, or
playback stops, the listen that just ended becomes a play record for the
history service: how long you actually listened (paused time and forward
seeks don't count) and whether you finished it or skipped it.
"""

import logging
import os
import threading
import time
from dataclasses import dataclass
from typing import Callable

from models.track import Playback


# Listens shorter than this are ignored (flicking through songs)
MIN_LISTEN_MS = 5_000
# Finished if you heard this much, or got this close to the end
COMPLETE_SHARE = 0.8
COMPLETE_TAIL_MS = 15_000
# Progress may run ahead of the clock by a bit between snapshots
SLACK_MS = 2_500
# Treat "nothing playing" as the end of the listen only after this long
STOP_AFTER_SECONDS = 30


@dataclass
class _Listen:
    key: str
    playback: Playback
    started_at: float          # Unix time the song started (estimated)
    last_progress: int
    last_seen: float           # monotonic
    listened_ms: int = 0
    max_progress: int = 0


class PlayRecorder:
    def __init__(self, send: Callable[[dict], None], clock: Callable[[], float] = time.monotonic,
                 wall_clock: Callable[[], float] = time.time):
        self._send = send
        self._clock = clock
        self._wall = wall_clock
        self._lock = threading.Lock()
        self._current: _Listen | None = None
        self._idle_since: float | None = None

    def observe(self, playback: Playback | None) -> None:
        now = self._clock()
        with self._lock:
            if playback is None:
                if self._current and self._idle_since is None:
                    self._idle_since = now
                if self._current and self._idle_since and now - self._idle_since >= STOP_AFTER_SECONDS:
                    self._finish()
                return
            self._idle_since = None

            track = playback.track
            key = track.uri or f"{track.artist}|{track.title}"
            progress = playback.progress_ms or 0
            listen = self._current

            if listen is None or listen.key != key:
                self._finish()
                self._start(key, playback, now)
                return

            elapsed_ms = int((now - listen.last_seen) * 1000)
            delta = progress - listen.last_progress

            # The same song started again (repeat, or "previous" at the start)
            if delta < -10_000 and progress < 10_000 and listen.max_progress > 30_000:
                self._finish()
                self._start(key, playback, now)
                return

            # Count only time that really played: not pauses, not forward seeks
            if delta > 0 and listen.playback.is_playing:
                listen.listened_ms += min(delta, elapsed_ms + SLACK_MS)
            listen.last_progress = progress
            listen.last_seen = now
            listen.max_progress = max(listen.max_progress, progress)
            listen.playback = playback

    def finish(self) -> None:
        """End the current listen now (e.g. the server is shutting down)."""
        with self._lock:
            self._finish()

    def _start(self, key: str, playback: Playback, now: float) -> None:
        progress = playback.progress_ms or 0
        self._current = _Listen(
            key=key,
            playback=playback,
            started_at=self._wall() - progress / 1000,
            last_progress=progress,
            last_seen=now,
            max_progress=progress,
        )

    def _finish(self) -> None:
        listen, self._current = self._current, None
        if listen is None or listen.listened_ms < MIN_LISTEN_MS:
            return
        track = listen.playback.track
        duration = track.duration_ms or 0
        completed = bool(duration) and (
            listen.listened_ms >= COMPLETE_SHARE * duration
            or listen.max_progress >= duration - COMPLETE_TAIL_MS
        )
        context_uri = listen.playback.context_uri
        self._send({
            "track": {
                "uri": track.uri,
                "title": track.title,
                "artists": list(track.artists) or ["Unknown artist"],
                "album": track.album,
                "duration_ms": duration or None,
            },
            "started_at": round(listen.started_at, 3),
            "listened_ms": int(listen.listened_ms),
            "completed": completed,
            "device": listen.playback.device.name if listen.playback.device else None,
            "context_type": context_uri.split(":")[1] if context_uri and context_uri.count(":") >= 2 else None,
            "context_uri": context_uri,
        })


# Recording is switched on by the servers' entry points (python -m api,
# python -m grpc_api), so tests and scripts never send plays anywhere.
RECORDING_ENV = "HISTORY_RECORDING"

_recorder: PlayRecorder | None = None
_recorder_lock = threading.Lock()


def enable() -> None:
    os.environ.setdefault(RECORDING_ENV, "1")


def get_recorder() -> PlayRecorder | None:
    """The process's recorder (sending plays to the history service), or None when off."""
    global _recorder
    if os.getenv(RECORDING_ENV, "") not in ("1", "on", "true"):
        return None
    with _recorder_lock:
        if _recorder is None:
            from services.history_client import get_client

            _recorder = PlayRecorder(get_client().record)
        return _recorder


def observe(playback: Playback | None) -> None:
    """Feed a fresh snapshot to the recorder, if recording is on. Never raises."""
    recorder = get_recorder()
    if recorder is not None:
        try:
            recorder.observe(playback)
        except Exception:  # recording must never break playback
            logging.getLogger("uvicorn.error").exception("Play recorder failed")
