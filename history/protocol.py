"""
The named-pipe protocol between the app and the history service.

Transport
---------
On Windows the pipe is a Win32 named pipe, \\\\.\\pipe\\SoundCompanion.History,
created by Python's multiprocessing.connection (CreateNamedPipe /
ConnectNamedPipe in message mode, one pipe instance per connected client).
On macOS/Linux the same code uses a Unix domain socket instead, so the tests
and CI can run the real thing too.

Messages
--------
Each message is one UTF-8 JSON object, sent as one pipe message
(Connection.send_bytes), at most MAX_MESSAGE_BYTES. Requests:

    {"v": 1, "id": 7, "type": "get_summary", "data": {"period": "week", "top_n": 5}}

and the answer to each request carries the same id:

    {"v": 1, "id": 7, "ok": true, "data": {...}}
    {"v": 1, "id": 7, "ok": false, "error": {"code": "bad_request", "message": "..."}}

Request types
-------------
ping            {}                                  -> {version, plays, started_at}
record_plays    {plays: [Play, ...]}                -> {stored, merged}
get_summary     {period, top_n}                     -> Summary
get_history     {limit, offset, search}             -> {total, items: [StoredPlay, ...]}
delete_play     {id}                                -> {deleted: bool}
clear_history   {}                                  -> {deleted: n}

A Play is what the app observed about one listen:

    {"track": {"uri", "title", "artists": [..], "album", "duration_ms"},
     "started_at": unix seconds, "listened_ms": int, "completed": bool,
     "device": str | null, "context_type": "album" | "playlist" | ... | null,
     "context_uri": str | null}
"""

import json
import os
import sys
import tempfile
from typing import Any


PROTOCOL_VERSION = 1
MAX_MESSAGE_BYTES = 1024 * 1024
PERIODS = ("today", "week", "month", "all")
REQUEST_TYPES = ("ping", "record_plays", "get_summary", "get_history", "delete_play", "clear_history")

PIPE_ENV = "HISTORY_PIPE"
WINDOWS_PIPE = r"\\.\pipe\SoundCompanion.History"


def default_address() -> str:
    """The pipe's address (HISTORY_PIPE overrides it)."""
    if os.getenv(PIPE_ENV):
        return os.environ[PIPE_ENV]
    if sys.platform == "win32":
        return WINDOWS_PIPE
    return os.path.join(tempfile.gettempdir(), "soundcompanion-history.sock")


class ProtocolError(ValueError):
    """A message that isn't valid for this protocol."""

    def __init__(self, message: str, code: str = "bad_request"):
        super().__init__(message)
        self.code = code


def encode(message: dict) -> bytes:
    data = json.dumps(message, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if len(data) > MAX_MESSAGE_BYTES:
        raise ProtocolError(f"Message is {len(data)} bytes; the limit is {MAX_MESSAGE_BYTES}.", "too_large")
    return data


def decode(raw: bytes) -> dict:
    if len(raw) > MAX_MESSAGE_BYTES:
        raise ProtocolError("Message too large.", "too_large")
    try:
        message = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as error:
        raise ProtocolError(f"Not valid JSON: {error}") from error
    if not isinstance(message, dict):
        raise ProtocolError("A message must be a JSON object.")
    if message.get("v") != PROTOCOL_VERSION:
        raise ProtocolError(f"Unsupported protocol version {message.get('v')!r}.", "version")
    return message


def request(request_id: int, kind: str, data: dict | None = None) -> dict:
    return {"v": PROTOCOL_VERSION, "id": request_id, "type": kind, "data": data or {}}


def ok(request_id: Any, data: dict) -> dict:
    return {"v": PROTOCOL_VERSION, "id": request_id, "ok": True, "data": data}


def error(request_id: Any, code: str, message: str) -> dict:
    return {"v": PROTOCOL_VERSION, "id": request_id, "ok": False, "error": {"code": code, "message": message}}


# ---------------------------------------------------------------------------
# Validation of a Play (the service doesn't trust what comes down the pipe)
# ---------------------------------------------------------------------------

def _string(value, name, required=True, max_length=500):
    if value is None and not required:
        return None
    if not isinstance(value, str) or (required and not value.strip()):
        raise ProtocolError(f"{name} must be a non-empty string.")
    return value.strip()[:max_length]


def validate_play(play: Any) -> dict:
    if not isinstance(play, dict):
        raise ProtocolError("A play must be an object.")
    track = play.get("track")
    if not isinstance(track, dict):
        raise ProtocolError("play.track must be an object.")

    artists = track.get("artists")
    if not isinstance(artists, list) or not artists or not all(isinstance(a, str) and a.strip() for a in artists):
        raise ProtocolError("play.track.artists must be a list of names.")

    started_at = play.get("started_at")
    listened_ms = play.get("listened_ms")
    duration_ms = track.get("duration_ms")
    if not isinstance(started_at, (int, float)) or started_at <= 0:
        raise ProtocolError("play.started_at must be a Unix time in seconds.")
    if not isinstance(listened_ms, int) or listened_ms < 0:
        raise ProtocolError("play.listened_ms must be a non-negative integer.")
    if duration_ms is not None and (not isinstance(duration_ms, int) or duration_ms < 0):
        raise ProtocolError("play.track.duration_ms must be a non-negative integer.")
    if not isinstance(play.get("completed"), bool):
        raise ProtocolError("play.completed must be true or false.")

    return {
        "uri": _string(track.get("uri"), "play.track.uri", required=False),
        "title": _string(track.get("title"), "play.track.title"),
        "artists": [a.strip()[:200] for a in artists[:10]],
        "album": _string(track.get("album"), "play.track.album", required=False),
        "duration_ms": duration_ms,
        "started_at": float(started_at),
        "listened_ms": listened_ms,
        "completed": play["completed"],
        "device": _string(play.get("device"), "play.device", required=False, max_length=200),
        "context_type": _string(play.get("context_type"), "play.context_type", required=False, max_length=40),
        "context_uri": _string(play.get("context_uri"), "play.context_uri", required=False),
    }
