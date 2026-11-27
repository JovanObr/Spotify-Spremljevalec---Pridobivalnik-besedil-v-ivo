"""
The app's side of the named pipe to the listening history service.

Requests (statistics, history, delete) wait at most a second or two and
raise HistoryUnavailable if the service isn't running, so a page can say so
instead of hanging. Plays are different: they go into an outbox that a
background thread sends in order, reconnecting with growing pauses while the
service is down. The outbox is also saved on disk, so plays recorded while
the service was off survive a restart of the app.
"""

import itertools
import logging
import threading
import time
from multiprocessing.connection import Client, Connection

from history import protocol
from utils import persistent_cache


logger = logging.getLogger("uvicorn.error")

REQUEST_TIMEOUT = 2.0
RETRY_START = 1.0
RETRY_MAX = 10.0
MAX_OUTBOX = 1000  # oldest plays are dropped beyond this
BATCH = 100
OUTBOX_KEY = "outbox"
OUTBOX_TTL = 30 * persistent_cache.DAY


class HistoryUnavailable(Exception):
    """The history service isn't running or didn't answer in time."""


class HistoryRequestError(Exception):
    """The service answered with an error (a bug or a bad request)."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


class HistoryClient:
    def __init__(self, address: str | None = None, timeout: float = REQUEST_TIMEOUT, start_sender: bool = True):
        self.address = address or protocol.default_address()
        self.timeout = timeout
        self._connection: Connection | None = None
        self._lock = threading.Lock()  # one request at a time on the connection
        self._ids = itertools.count(1)

        self._outbox_lock = threading.Lock()
        stored = persistent_cache.store().get("history", OUTBOX_KEY)
        self._outbox: list[dict] = stored if isinstance(stored, list) else []
        self._wake = threading.Event()

        self.available: bool | None = None  # unknown until the first attempt
        self.last_error: str | None = None
        self.last_contact: float | None = None
        self.sent = 0

        self._sender: threading.Thread | None = None
        if start_sender:
            self.start_sender()

    # -- Connection ----------------------------------------------------------

    def _connect(self) -> Connection:
        if self._connection is not None:
            return self._connection
        try:
            # Fails at once (FileNotFoundError) when nobody has the pipe open
            self._connection = Client(self.address)
        except OSError as error:
            raise self._unavailable(f"The history service isn't running ({error.__class__.__name__}).")
        return self._connection

    def _drop_connection(self):
        if self._connection is not None:
            try:
                self._connection.close()
            except OSError:
                pass
            self._connection = None

    def _unavailable(self, reason: str) -> HistoryUnavailable:
        if self.available is not False:
            logger.warning("History service unavailable: %s", reason)
        self.available = False
        self.last_error = reason
        return HistoryUnavailable(reason)

    def request(self, kind: str, data: dict | None = None, timeout: float | None = None) -> dict:
        """
        Send one request and wait for its answer.

        Raises:
            HistoryUnavailable: not running, or no answer within the timeout.
            HistoryRequestError: the service rejected the request.
        """
        timeout = self.timeout if timeout is None else timeout
        request_id = next(self._ids)
        payload = protocol.encode(protocol.request(request_id, kind, data))

        with self._lock:
            for attempt in (1, 2):  # a stale connection gets one fresh retry
                connection = self._connect()
                try:
                    connection.send_bytes(payload)
                    if not connection.poll(timeout):
                        self._drop_connection()
                        raise self._unavailable(f"No answer within {timeout:g} s.")
                    raw = connection.recv_bytes(protocol.MAX_MESSAGE_BYTES)
                    break
                except (OSError, EOFError) as error:
                    self._drop_connection()
                    if attempt == 2:
                        raise self._unavailable(f"The pipe closed ({error.__class__.__name__}).")

        try:
            response = protocol.decode(raw)
        except protocol.ProtocolError as error:
            raise HistoryRequestError(error.code, str(error)) from error

        if self.available is False:
            logger.info("History service is back.")
        self.available = True
        self.last_error = None
        self.last_contact = time.time()

        if response.get("id") != request_id:
            raise HistoryRequestError("mismatch", "The answer was for another request.")
        if not response.get("ok"):
            problem = response.get("error") or {}
            raise HistoryRequestError(problem.get("code", "error"), problem.get("message", "Request failed."))
        return response.get("data") or {}

    # -- Plays (outbox) --------------------------------------------------------

    def record(self, play: dict) -> None:
        """Queue a play; it's sent as soon as the service can take it."""
        with self._outbox_lock:
            self._outbox.append(play)
            if len(self._outbox) > MAX_OUTBOX:
                del self._outbox[: len(self._outbox) - MAX_OUTBOX]
            self._save_outbox()
        self._wake.set()

    @property
    def pending(self) -> int:
        with self._outbox_lock:
            return len(self._outbox)

    def _save_outbox(self):
        persistent_cache.store().set("history", OUTBOX_KEY, self._outbox, OUTBOX_TTL)

    def flush(self) -> int:
        """Send what's waiting, oldest first. Returns how many were sent."""
        sent = 0
        while True:
            with self._outbox_lock:
                batch = list(self._outbox[:BATCH])
            if not batch:
                return sent
            try:
                self.request("record_plays", {"plays": batch})
            except HistoryRequestError as error:
                # The service refuses this batch (it would refuse it forever): drop it
                logger.warning("History service rejected %d plays: %s", len(batch), error)
            with self._outbox_lock:
                del self._outbox[: len(batch)]
                self._save_outbox()
            sent += len(batch)
            self.sent += len(batch)

    def start_sender(self):
        if self._sender is None:
            self._sender = threading.Thread(target=self._send_loop, name="history-sender", daemon=True)
            self._sender.start()

    def _send_loop(self):
        delay = RETRY_START
        while True:
            self._wake.wait(timeout=delay if self.pending else 30)
            self._wake.clear()
            if not self.pending:
                continue
            try:
                self.flush()
                delay = RETRY_START
            except HistoryUnavailable:
                delay = min(delay * 2, RETRY_MAX)  # back off while it's down

    # -- Status --------------------------------------------------------------

    def status(self, check: bool = True) -> dict:
        """Whether the service answers (pings it), and what's waiting."""
        info = None
        if check:
            try:
                info = self.request("ping", timeout=1.0)
            except (HistoryUnavailable, HistoryRequestError):
                pass
            if info is not None and self.pending:
                self._wake.set()  # it's back: send the waiting plays now
        return {
            "available": bool(self.available),
            "address": self.address,
            "pending": self.pending,
            "last_error": self.last_error,
            "last_contact": self.last_contact,
            "stored_plays": info.get("plays") if info else None,
        }


_client: HistoryClient | None = None
_client_lock = threading.Lock()


def get_client() -> HistoryClient:
    global _client
    with _client_lock:
        if _client is None:
            _client = HistoryClient()
        return _client
