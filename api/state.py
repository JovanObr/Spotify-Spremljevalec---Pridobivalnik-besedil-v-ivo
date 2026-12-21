"""
Shared Spotify state for the web API.

Routes receive it through FastAPI's dependency injection
(`Depends(get_spotify_state)`), so tests can swap it for a fake with
`app.dependency_overrides`.
"""

import logging
import threading
import time

from fastapi import HTTPException
from spotipy.exceptions import SpotifyException

from core import user_settings

from services import play_recorder
from services.prefetch_service import prefetcher
from services.spotify_service import (
    create_auth_manager,
    create_spotify_client,
    get_current_playback,
)


logger = logging.getLogger("uvicorn.error")

# Several browser tabs polling at once share one Spotify request.
NOW_PLAYING_CACHE_SECONDS = 1.0


class SpotifyState:
    def __init__(self):
        self._lock = threading.Lock()
        self._auth_manager = None
        self._client = None
        self._cached_playback = None
        self._cached_at = 0.0

    @property
    def auth_manager(self):
        with self._lock:
            if self._auth_manager is None:
                try:
                    self._auth_manager = create_auth_manager(
                        open_browser=False
                    )
                except RuntimeError as error:  # missing .env values
                    raise HTTPException(500, str(error)) from error
            return self._auth_manager

    @property
    def client(self):
        auth_manager = self.auth_manager
        with self._lock:
            if self._client is None:
                self._client = create_spotify_client(auth_manager)
            return self._client

    def is_authenticated(self) -> bool:
        token = self.auth_manager.validate_token(
            self.auth_manager.cache_handler.get_cached_token()
        )
        return token is not None

    def current_playback(self, prefetch: bool = True):
        """
        What's playing (cached for a second). prefetch=False is for the
        background poller: nobody is looking, so no AI quota is spent on
        preparing facts nobody will read.
        """
        now = time.monotonic()

        with self._lock:
            if now - self._cached_at < NOW_PLAYING_CACHE_SECONDS:
                return self._cached_playback

        playback = get_current_playback(self.client)

        with self._lock:
            self._cached_playback = playback
            self._cached_at = time.monotonic()

        # New song: start preparing its lyrics/facts and the next song's
        if prefetch:
            prefetcher.on_playback(self.client, playback)

        # Listening history: finished listens go to the history service
        play_recorder.observe(playback)

        return playback

    def forget_playback(self):
        with self._lock:
            self._cached_at = 0.0

    def seconds_since_fetch(self) -> float:
        with self._lock:
            return time.monotonic() - self._cached_at


class BackgroundPoller:
    """
    Keeps the listening history complete while no browser tab is open.

    The page polls Spotify every few seconds, and each answer also feeds the
    play recorder. With no tab open nothing would be recorded, so this
    thread asks Spotify itself, but only when nobody else has asked
    recently, and without preparing lyrics or AI facts. Switched off on the
    Settings page (or BACKGROUND_HISTORY=0).
    """

    PLAYING_SECONDS = 5    # while music plays: often enough to time listens
    IDLE_SECONDS = 20      # nothing playing (or not logged in)
    MAX_BACKOFF_SECONDS = 300

    def __init__(self, state: "SpotifyState", enabled=None, clock=time.monotonic):
        self._state = state
        self._enabled = enabled or (lambda: bool(user_settings.get("background_history")))
        self._clock = clock
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._failures = 0

    def start(self) -> None:
        if self._thread is None:
            self._stop.clear()
            self._thread = threading.Thread(
                target=self._run, name="background-poller", daemon=True
            )
            self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=2)
            self._thread = None

    def _run(self) -> None:
        delay = self.IDLE_SECONDS
        while not self._stop.wait(delay):
            delay = self.poll_once()

    def poll_once(self) -> float:
        """One check; returns how long to wait before the next one."""
        if not self._enabled():
            return self.IDLE_SECONDS

        # The page (or a command) fetched it just now: nothing to add
        if self._state.seconds_since_fetch() < self.PLAYING_SECONDS:
            return self.PLAYING_SECONDS

        try:
            if not self._state.is_authenticated():
                return self.IDLE_SECONDS
            playback = self._state.current_playback(prefetch=False)
        except SpotifyException as error:
            self._failures += 1
            retry_after = (getattr(error, "headers", None) or {}).get("Retry-After")
            if error.http_status == 429 and str(retry_after or "").isdigit():
                return min(float(retry_after), self.MAX_BACKOFF_SECONDS)
            return self._backoff()
        except Exception as error:  # network, missing .env, ...
            self._failures += 1
            logger.debug("Background poll failed: %s", error)
            return self._backoff()

        self._failures = 0
        playing = playback is not None and playback.is_playing
        return self.PLAYING_SECONDS if playing else self.IDLE_SECONDS

    def _backoff(self) -> float:
        return min(self.IDLE_SECONDS * 2 ** min(self._failures, 4), self.MAX_BACKOFF_SECONDS)


_spotify_state = SpotifyState()
background_poller = BackgroundPoller(_spotify_state)


def get_spotify_state() -> SpotifyState:
    return _spotify_state


def require_login(state: SpotifyState) -> None:
    if not state.is_authenticated():
        raise HTTPException(401, "Not logged in to Spotify.")
