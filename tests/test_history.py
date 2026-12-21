"""
The listening history service and the app's pipe client.

The end-to-end tests run the real server and client over a real pipe: a
Win32 named pipe on Windows, a Unix domain socket elsewhere (same code).
"""

import json
import os
import sys
import tempfile
import threading
import time
import unittest
from datetime import datetime
from unittest.mock import patch

from fastapi.testclient import TestClient

from history import protocol
from history.server import HistoryService, PipeServer
from history.store import HistoryStore
from models.track import Device, Playback, Track
from services import history_client
from services.history_client import HistoryClient, HistoryRequestError, HistoryUnavailable
from services.play_recorder import PlayRecorder
from utils import persistent_cache


def play(title="Song A", artist="Artist A", started_at=None, listened_ms=180_000, completed=True,
         uri=None, duration_ms=200_000):
    return {
        "track": {"uri": uri or f"spotify:track:{title.replace(' ', '')}", "title": title,
                  "artists": [artist], "album": "Album", "duration_ms": duration_ms},
        "started_at": started_at or time.time() - 600,
        "listened_ms": listened_ms,
        "completed": completed,
        "device": "Laptop",
        "context_type": "album",
        "context_uri": "spotify:album:x",
    }


def unique_address(directory: str) -> str:
    if sys.platform == "win32":
        return rf"\\.\pipe\SoundCompanion.Test.{os.getpid()}.{time.monotonic_ns()}"
    return os.path.join(directory, "h.sock")


class TestProtocol(unittest.TestCase):

    def test_round_trip(self):
        message = protocol.request(3, "get_summary", {"period": "week"})
        self.assertEqual(protocol.decode(protocol.encode(message)), message)

    def test_rejects_bad_messages(self):
        for raw in (b"not json", b"[1, 2]", json.dumps({"v": 99, "id": 1}).encode(), b"\xff\xfe"):
            with self.subTest(raw=raw), self.assertRaises(protocol.ProtocolError):
                protocol.decode(raw)

    def test_too_large(self):
        with self.assertRaises(protocol.ProtocolError):
            protocol.encode({"v": 1, "x": "a" * (protocol.MAX_MESSAGE_BYTES + 1)})

    def test_validate_play(self):
        cleaned = protocol.validate_play(play())
        self.assertEqual(cleaned["artists"], ["Artist A"])
        bad = [
            {**play(), "listened_ms": -1},
            {**play(), "completed": "yes"},
            {**play(), "track": {**play()["track"], "artists": []}},
            {**play(), "started_at": "yesterday"},
            "a string",
        ]
        for value in bad:
            with self.subTest(value=value), self.assertRaises(protocol.ProtocolError):
                protocol.validate_play(value)


class TestStore(unittest.TestCase):

    def setUp(self):
        self.store = HistoryStore(":memory:")
        self.addCleanup(self.store.close)

    def add(self, **kwargs):
        return self.store.add_play(protocol.validate_play(play(**kwargs)))

    def test_same_listen_reported_twice_is_merged(self):
        start = time.time() - 300
        self.assertEqual(self.add(started_at=start, listened_ms=60_000), "stored")
        self.assertEqual(self.add(started_at=start + 4, listened_ms=90_000), "merged")
        self.assertEqual(self.store.count(), 1)
        self.assertEqual(self.store.history()["items"][0]["listened_ms"], 90_000)
        # Much later: a new listen of the same song
        self.assertEqual(self.add(started_at=start + 400), "stored")

    def test_summary(self):
        now = datetime(2026, 11, 27, 20, 0)
        evening = datetime(2026, 11, 27, 19, 10).timestamp()
        morning = datetime(2026, 11, 25, 8, 30).timestamp()
        long_ago = datetime(2026, 9, 1, 12, 0).timestamp()
        self.add(title="One", artist="X", started_at=evening, listened_ms=200_000)
        self.add(title="Two", artist="X", started_at=evening + 300, listened_ms=20_000, completed=False)
        self.add(title="Three", artist="Y", started_at=morning, listened_ms=100_000)
        self.add(title="Old", artist="Z", started_at=long_ago, listened_ms=100_000)

        week = self.store.summary("week", top_n=5, now=now)

        self.assertEqual(week["plays"], 3)
        self.assertEqual(week["listened_ms"], 320_000)
        self.assertEqual(week["skips"], 1)
        self.assertAlmostEqual(week["skip_rate"], 0.333)
        self.assertEqual([a["name"] for a in week["top_artists"]], ["X", "Y"])
        self.assertEqual(week["top_tracks"][0]["title"], "One")
        self.assertEqual(week["by_hour_ms"][19], 220_000)
        self.assertEqual(week["by_hour_ms"][8], 100_000)
        self.assertEqual(len(week["by_day"]), 7)
        self.assertEqual(week["by_day"][-1], {"date": "2026-11-27", "plays": 2, "listened_ms": 220_000})

        self.assertEqual(self.store.summary("today", now=now)["plays"], 2)
        self.assertEqual(self.store.summary("all", now=now)["plays"], 4)

    def test_history_search_delete_clear(self):
        self.add(title="Bohemian Rhapsody", artist="Queen")
        self.add(title="Hello", artist="Adele", started_at=time.time() - 100)

        self.assertEqual(self.store.history()["items"][0]["title"], "Hello")  # newest first
        found = self.store.history(search="queen")
        self.assertEqual([i["title"] for i in found["items"]], ["Bohemian Rhapsody"])

        self.assertTrue(self.store.delete_play(found["items"][0]["id"]))
        self.assertFalse(self.store.delete_play(999))
        self.assertEqual(self.store.clear(), 1)
        self.assertEqual(self.store.count(), 0)


class TestService(unittest.TestCase):

    def setUp(self):
        self.service = HistoryService(HistoryStore(":memory:"))

    def ask(self, kind, data=None):
        return self.service.handle(protocol.request(1, kind, data))

    def test_errors_are_answers_not_crashes(self):
        self.assertEqual(self.ask("explode")["error"]["code"], "unknown_type")
        self.assertEqual(self.ask("get_summary", {"period": "decade"})["error"]["code"], "bad_request")
        self.assertEqual(self.ask("record_plays", {"plays": [play(), {"nope": 1}]})["error"]["code"], "bad_request")
        self.assertEqual(self.ask("ping")["data"]["plays"], 0)  # the bad batch stored nothing

    def test_record_and_read(self):
        self.assertEqual(self.ask("record_plays", {"plays": [play(), play("Song B")]})["data"], {"stored": 2, "merged": 0})
        self.assertEqual(self.ask("get_history", {"limit": 1})["data"]["total"], 2)


class PipeTestCase(unittest.TestCase):
    """A real server on a real pipe, and a client with a short timeout."""

    def setUp(self):
        persistent_cache.configure(None)
        self.dir = tempfile.mkdtemp(prefix="sch")
        self.address = unique_address(self.dir)
        self.store = HistoryStore(":memory:")
        self.server = None
        self.client = HistoryClient(self.address, timeout=1.0, start_sender=False)
        self.addCleanup(self.stop_server)

    def start_server(self):
        self.server = PipeServer(HistoryService(self.store), self.address)
        self.server.start()

    def stop_server(self):
        if self.server:
            self.server.stop()
            self.server = None
        self.client._drop_connection()


class TestOverThePipe(PipeTestCase):

    def test_requests(self):
        self.start_server()

        self.assertEqual(self.client.request("ping")["version"], protocol.PROTOCOL_VERSION)
        self.client.record(play())
        self.client.record(play("Song B", started_at=time.time() - 60))
        self.assertEqual(self.client.flush(), 2)

        summary = self.client.request("get_summary", {"period": "all", "top_n": 3})
        self.assertEqual(summary["plays"], 2)
        history = self.client.request("get_history", {"limit": 10})
        self.assertEqual(history["items"][0]["title"], "Song B")

        with self.assertRaises(HistoryRequestError):
            self.client.request("get_summary", {"period": "decade"})
        self.assertTrue(self.client.status()["available"])

    def test_two_clients_at_once(self):
        self.start_server()
        other = HistoryClient(self.address, timeout=1.0, start_sender=False)
        self.addCleanup(other._drop_connection)
        errors = []

        def hammer(client):
            try:
                for _ in range(20):
                    client.request("ping")
            except Exception as error:  # pragma: no cover
                errors.append(error)

        threads = [threading.Thread(target=hammer, args=(c,)) for c in (self.client, other)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(10)
        self.assertEqual(errors, [])

    def test_service_not_running_fails_fast(self):
        started = time.monotonic()
        with self.assertRaises(HistoryUnavailable):
            self.client.request("ping")
        self.assertLess(time.monotonic() - started, 1.5)
        self.assertFalse(self.client.status(check=False)["available"])

    def test_plays_wait_and_are_sent_when_the_service_starts(self):
        self.client.record(play("Waiting 1"))
        self.client.record(play("Waiting 2", started_at=time.time() - 30))
        with self.assertRaises(HistoryUnavailable):
            self.client.flush()
        self.assertEqual(self.client.pending, 2)

        self.start_server()
        self.client.flush()

        self.assertEqual(self.client.pending, 0)
        self.assertEqual(self.store.count(), 2)

    def test_restarted_service_is_reconnected(self):
        self.start_server()
        self.client.request("ping")
        self.stop_server()
        with self.assertRaises(HistoryUnavailable):
            self.client.request("ping")
        self.start_server()
        self.assertEqual(self.client.request("ping")["plays"], 0)

    def test_background_sender(self):
        self.client.start_sender()
        self.client.record(play("Later"))
        time.sleep(0.3)
        self.start_server()
        self.client._wake.set()
        deadline = time.monotonic() + 5
        while self.client.pending and time.monotonic() < deadline:
            time.sleep(0.05)
            self.client._wake.set()
        self.assertEqual(self.client.pending, 0)
        self.assertEqual(self.store.count(), 1)

    def test_outbox_survives_an_app_restart(self):
        persistent_cache.configure(os.path.join(self.dir, "cache.sqlite3"))
        self.addCleanup(persistent_cache.configure, None)
        self.client = HistoryClient(self.address, timeout=1.0, start_sender=False)
        self.client.record(play("Kept"))

        restarted = HistoryClient(self.address, timeout=1.0, start_sender=False)
        self.assertEqual(restarted.pending, 1)


class TestRecorder(unittest.TestCase):

    def setUp(self):
        self.sent = []
        self.now = 1000.0
        self.recorder = PlayRecorder(self.sent.append, clock=lambda: self.now, wall_clock=lambda: 1_700_000_000 + self.now)
        self.track = Track(id="a", title="Song", artists=["Artist"], album="Album", duration_ms=200_000,
                           artwork_url=None, spotify_url=None, uri="spotify:track:a")
        self.other = Track(id="b", title="Next", artists=["B"], album=None, duration_ms=180_000,
                           artwork_url=None, spotify_url=None, uri="spotify:track:b")

    def see(self, track, progress, playing=True, advance=3.0):
        self.now += advance
        self.recorder.observe(Playback(track=track, is_playing=playing, progress_ms=progress,
                                       context_uri="spotify:playlist:p",
                                       device=Device("d", "Laptop", "Computer", True, 50, True)))

    def test_full_listen_is_completed(self):
        for progress in range(0, 200_001, 3000):
            self.see(self.track, progress)
        self.see(self.other, 0)

        self.assertEqual(len(self.sent), 1)
        play = self.sent[0]
        self.assertTrue(play["completed"])
        self.assertGreater(play["listened_ms"], 190_000)
        self.assertEqual(play["context_type"], "playlist")
        self.assertEqual(play["device"], "Laptop")
        self.assertAlmostEqual(play["started_at"], 1_700_000_000 + 1003.0, delta=1)

    def test_skip_after_40_seconds(self):
        for progress in range(0, 40_001, 3000):
            self.see(self.track, progress)
        self.see(self.other, 0)
        self.assertFalse(self.sent[0]["completed"])
        self.assertLess(self.sent[0]["listened_ms"], 45_000)

    def test_pauses_and_forward_seeks_do_not_count(self):
        self.see(self.track, 0)
        self.see(self.track, 3000)
        self.see(self.track, 3000, playing=False, advance=60)  # paused a minute
        self.see(self.track, 3000, playing=True)
        self.see(self.track, 150_000)  # jumped ahead
        self.see(self.track, 153_000)
        self.see(self.other, 0)
        self.assertLess(self.sent[0]["listened_ms"], 15_000)

    def test_quick_flicks_are_ignored(self):
        self.see(self.track, 0)
        self.see(self.track, 2000, advance=2)
        self.see(self.other, 0)
        self.assertEqual(self.sent, [])

    def test_repeat_one_counts_twice(self):
        for progress in range(0, 200_001, 3000):
            self.see(self.track, progress)
        self.see(self.track, 1000)  # started over
        for progress in range(4000, 60_001, 3000):
            self.see(self.track, progress)
        self.recorder.finish()
        self.assertEqual(len(self.sent), 2)

    def test_stopped_playback_ends_the_listen(self):
        for progress in range(0, 30_001, 3000):
            self.see(self.track, progress)
        self.now += 5
        self.recorder.observe(None)
        self.assertEqual(self.sent, [])  # might just be a hiccup
        self.now += 40
        self.recorder.observe(None)
        self.assertEqual(len(self.sent), 1)


class TestRoutes(unittest.TestCase):

    def setUp(self):
        from api.app import app
        from api.routes import history as history_routes

        history_routes._last_summary.clear()
        self.client = TestClient(app, headers={"X-Sound-Companion": "1"})
        self.fake = HistoryClient("unused", start_sender=False)
        patcher = patch.object(history_client, "get_client", return_value=self.fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        patcher = patch("api.routes.history.get_client", return_value=self.fake)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_summary_then_service_goes_down(self):
        summary = {"plays": 3}
        with patch.object(self.fake, "request", return_value=summary):
            first = self.client.get("/api/history/summary", params={"period": "week"}).json()
        self.assertEqual(first["summary"], summary)
        self.assertFalse(first["stale"])

        with patch.object(self.fake, "request", side_effect=HistoryUnavailable("down")):
            self.fake.available = False
            second = self.client.get("/api/history/summary", params={"period": "week"}).json()
        self.assertEqual(second["summary"], summary)  # the last one we had
        self.assertTrue(second["stale"])
        self.assertFalse(second["status"]["available"])

    def test_bad_period(self):
        self.assertEqual(self.client.get("/api/history/summary", params={"period": "decade"}).status_code, 422)

    def test_delete_when_down(self):
        with patch.object(self.fake, "request", side_effect=HistoryUnavailable("down")):
            self.assertEqual(self.client.delete("/api/history/plays/3").status_code, 503)

    def test_delete_missing(self):
        with patch.object(self.fake, "request", return_value={"deleted": False}):
            self.assertEqual(self.client.delete("/api/history/plays/3").status_code, 404)

    def test_plays_when_down(self):
        with patch.object(self.fake, "request", side_effect=HistoryUnavailable("down")):
            data = self.client.get("/api/history/plays").json()
        self.assertIsNone(data["history"])


if __name__ == "__main__":
    unittest.main()
