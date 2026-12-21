"""Spotify login (OAuth 2.0 Authorization Code Flow) and app status."""

import os
import secrets
import threading
import time

from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.responses import RedirectResponse
from spotipy.exceptions import SpotifyOauthError

from api.state import SpotifyState, get_spotify_state
from services import ai_service, library_service, recommendation_service, search_service
from services.prefetch_service import prefetcher


router = APIRouter()


def safe_next_url(next_url: str | None) -> str:
    """Only allow redirects back to this machine (prevents open redirects)."""

    if not next_url:
        return "/"

    parsed = urlparse(next_url)

    # "/path" is fine; "//host" and "/\host" are treated as other sites
    if (
        not parsed.scheme
        and next_url.startswith("/")
        and next_url[1:2] not in ("/", "\\")
    ):
        return next_url

    if parsed.scheme in ("http", "https") and parsed.hostname in (
        "127.0.0.1",
        "localhost",
    ):
        return next_url

    return "/"


# OAuth "state": a random value per login, checked when Spotify sends the
# user back, so /callback only accepts logins this server started (stops
# another site from logging the app into a different Spotify account).
# Each value remembers where to return to afterwards.
LOGIN_STATE_TTL_SECONDS = 10 * 60
_pending_logins: dict[str, tuple[str, float]] = {}
_pending_lock = threading.Lock()


def _start_login(next_url: str) -> str:
    now = time.monotonic()
    token = secrets.token_urlsafe(24)
    with _pending_lock:
        for key, (_, expires) in list(_pending_logins.items()):
            if expires < now:
                del _pending_logins[key]
        _pending_logins[token] = (next_url, now + LOGIN_STATE_TTL_SECONDS)
    return token


def _finish_login(token: str | None) -> str | None:
    """Where to return to, or None if this login wasn't started here."""
    if not token:
        return None
    with _pending_lock:
        entry = _pending_logins.pop(token, None)
    if entry is None or entry[1] < time.monotonic():
        return None
    return entry[0]


@router.get("/login")
def login(
    next: str | None = None,
    state: SpotifyState = Depends(get_spotify_state),
):
    """Send the user to Spotify's login page."""

    token = _start_login(safe_next_url(next))
    url = state.auth_manager.get_authorize_url(state=token)
    return RedirectResponse(url)


@router.get("/callback")
def callback(
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    spotify: SpotifyState = Depends(get_spotify_state),
):
    """Spotify redirects here after login (SPOTIPY_REDIRECT_URI)."""

    target = _finish_login(state)
    if target is None:
        # Unknown or expired state: not a login this server started
        return RedirectResponse("/?auth_error=state")
    separator = "&" if "?" in target else "?"

    if error or not code:
        return RedirectResponse(
            f"{target}{separator}auth_error={error or 'missing_code'}"
        )

    try:
        spotify.auth_manager.get_access_token(
            code, as_dict=False, check_cache=False
        )
    except SpotifyOauthError:
        return RedirectResponse(f"{target}{separator}auth_error=token")

    spotify.forget_playback()
    return RedirectResponse(target)


@router.post("/api/logout")
def logout(state: SpotifyState = Depends(get_spotify_state)):
    cache_path = state.auth_manager.cache_handler.cache_path

    try:
        os.remove(cache_path)
    except FileNotFoundError:
        pass

    state.forget_playback()
    library_service.clear_cache()
    search_service.clear_cache()
    prefetcher.reset()
    return {"authenticated": False}


@router.get("/api/token")
def token(response: Response, state: SpotifyState = Depends(get_spotify_state)):
    """
    A short-lived access token for the Spotify Web Playback SDK, which
    plays music in this browser tab. Spotipy refreshes it when needed.

    The server only listens on 127.0.0.1 and CORS only allows the local dev
    server, so other websites can't read this.
    """
    response.headers["Cache-Control"] = "no-store"

    info = state.auth_manager.validate_token(
        state.auth_manager.cache_handler.get_cached_token()
    )
    if not info:
        raise HTTPException(401, "Not logged in to Spotify.")

    scopes = set((info.get("scope") or "").split())
    if "streaming" not in scopes:
        # Logged in before Phase 5 added the scope: log in again to get it
        raise HTTPException(403, "Log in to Spotify again to allow playback in the browser.")

    return {"access_token": info["access_token"], "expires_at": info.get("expires_at")}


@router.get("/api/status")
def status(state: SpotifyState = Depends(get_spotify_state)):
    """What is configured and connected. The frontend calls this first."""

    return {
        "authenticated": state.is_authenticated(),
        "ai_enabled": ai_service.is_configured(),
        "recommendations_enabled": recommendation_service.is_available(),
    }
