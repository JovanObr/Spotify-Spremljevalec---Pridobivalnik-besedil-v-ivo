"""
The history service: accepts pipe connections and answers requests.

Each connected client (the web server, the gRPC server) gets its own pipe
instance and its own thread, so one slow client never blocks another.
"""

import logging
import os
import sys
import threading
import time
from multiprocessing.connection import Client, Connection, Listener

from history import protocol
from history.store import HistoryStore


logger = logging.getLogger("history")

MAX_PLAYS_PER_MESSAGE = 200
MAX_HISTORY_PAGE = 200


class HistoryService:
    """Turns one request into one response (no pipes involved)."""

    def __init__(self, store: HistoryStore):
        self.store = store
        self.started_at = time.time()

    def handle(self, message: dict) -> dict:
        request_id = message.get("id")
        kind = message.get("type")
        data = message.get("data") or {}
        if not isinstance(data, dict):
            return protocol.error(request_id, "bad_request", "data must be an object.")
        handler = getattr(self, f"_{kind}", None) if kind in protocol.REQUEST_TYPES else None
        if handler is None:
            return protocol.error(request_id, "unknown_type", f"Unknown request type {kind!r}.")
        try:
            return protocol.ok(request_id, handler(data))
        except protocol.ProtocolError as error:
            return protocol.error(request_id, error.code, str(error))

    def _ping(self, data):
        return {"version": protocol.PROTOCOL_VERSION, "plays": self.store.count(), "started_at": self.started_at}

    def _record_plays(self, data):
        plays = data.get("plays")
        if not isinstance(plays, list) or not plays:
            raise protocol.ProtocolError("plays must be a non-empty list.")
        if len(plays) > MAX_PLAYS_PER_MESSAGE:
            raise protocol.ProtocolError(f"At most {MAX_PLAYS_PER_MESSAGE} plays per message.")
        validated = [protocol.validate_play(play) for play in plays]  # all or nothing
        results = [self.store.add_play(play) for play in validated]
        for play, result in zip(validated, results):
            logger.info("%s: %s - %s (%ss%s)", result, play["artists"][0], play["title"],
                        play["listened_ms"] // 1000, "" if play["completed"] else ", skipped")
        return {"stored": results.count("stored"), "merged": results.count("merged")}

    def _get_summary(self, data):
        period = data.get("period", "week")
        if period not in protocol.PERIODS:
            raise protocol.ProtocolError(f"period must be one of {', '.join(protocol.PERIODS)}.")
        top_n = data.get("top_n", 5)
        if not isinstance(top_n, int) or not 1 <= top_n <= 50:
            raise protocol.ProtocolError("top_n must be between 1 and 50.")
        return self.store.summary(period, top_n)

    def _get_history(self, data):
        limit, offset, search = data.get("limit", 50), data.get("offset", 0), data.get("search", "")
        if not isinstance(limit, int) or not 1 <= limit <= MAX_HISTORY_PAGE:
            raise protocol.ProtocolError(f"limit must be between 1 and {MAX_HISTORY_PAGE}.")
        if not isinstance(offset, int) or offset < 0:
            raise protocol.ProtocolError("offset must be 0 or more.")
        if not isinstance(search, str):
            raise protocol.ProtocolError("search must be a string.")
        return self.store.history(limit, offset, search[:200])

    def _delete_play(self, data):
        play_id = data.get("id")
        if not isinstance(play_id, int):
            raise protocol.ProtocolError("id must be an integer.")
        return {"deleted": self.store.delete_play(play_id)}

    def _clear_history(self, data):
        return {"deleted": self.store.clear()}


class PipeServer:
    """Listens on the named pipe and serves each client on its own thread."""

    def __init__(self, service: HistoryService, address: str | None = None):
        self.service = service
        self.address = address or protocol.default_address()
        self._listener: Listener | None = None
        self._stopping = threading.Event()

    def start(self) -> None:
        if not self.address.startswith("\\\\.\\pipe\\"):
            self._remove_stale_socket()
        # A pipe that was just closed can take a moment to disappear on Windows
        for attempt in range(10):
            try:
                self._listener = Listener(self.address)
                break
            except OSError as error:
                if attempt == 9:
                    raise RuntimeError(
                        f"Can't open {self.address}: {error}. Is another history service already running?"
                    ) from error
                time.sleep(0.1)
        threading.Thread(target=self._accept_loop, name="history-accept", daemon=True).start()

    def _remove_stale_socket(self):
        """Unix only: a socket file left by a crashed service blocks a new one."""
        if not os.path.exists(self.address):
            return
        try:
            Client(self.address).close()
        except OSError:
            os.unlink(self.address)  # nobody's listening: it's stale
        else:
            raise RuntimeError(f"Another history service is already listening on {self.address}.")

    def _accept_loop(self):
        while not self._stopping.is_set():
            try:
                connection = self._listener.accept()
            except (OSError, EOFError):
                if self._stopping.is_set():
                    return
                logger.warning("A client failed to connect.")
                continue
            if self._stopping.is_set():  # the wake-up connection from stop()
                connection.close()
                return
            threading.Thread(target=self._serve, args=(connection,), name="history-client", daemon=True).start()

    def _serve(self, connection: Connection):
        logger.info("Client connected.")
        try:
            while not self._stopping.is_set():
                try:
                    raw = connection.recv_bytes(protocol.MAX_MESSAGE_BYTES)
                except (EOFError, OSError):
                    break  # client went away
                try:
                    message = protocol.decode(raw)
                    response = self.service.handle(message)
                except protocol.ProtocolError as error:
                    response = protocol.error(None, error.code, str(error))
                except Exception:  # never let one bad request kill the connection
                    logger.exception("Request failed")
                    response = protocol.error(None, "internal", "The history service hit an error.")
                try:
                    connection.send_bytes(protocol.encode(response))
                except (OSError, protocol.ProtocolError):
                    break
        finally:
            connection.close()
            logger.info("Client disconnected.")

    def stop(self):
        if self._stopping.is_set():
            return
        self._stopping.set()
        if self._listener is not None:
            # accept() blocks until someone connects: connect once to wake it,
            # so its pipe instance is closed too
            try:
                Client(self.address).close()
            except OSError:
                pass
            try:
                self._listener.close()
            except OSError:
                pass
        if not self.address.startswith("\\\\.\\pipe\\") and os.path.exists(self.address):
            try:
                os.unlink(self.address)
            except OSError:
                pass

    def serve_forever(self):
        """Block until Ctrl+C (call start() first)."""
        try:
            while True:
                time.sleep(3600)
        finally:
            self.stop()
