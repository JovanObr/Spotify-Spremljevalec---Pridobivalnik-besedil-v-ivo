import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
from spotipy.exceptions import SpotifyException

from api.app import app
from api.state import BackgroundPoller
from core import config, user_settings


class TestUserSettings(unittest.TestCase):

    def setUp(self):
        user_settings.reset()
        self.addCleanup(user_settings.reset)
        patcher = patch.dict(os.environ, {}, clear=False)
        patcher.start()
        self.addCleanup(patcher.stop)
        for name in (user_settings.PATH_ENV, "PREFETCH_NEXT", "BACKGROUND_HISTORY", "FACTS_LANGUAGE"):
            os.environ.pop(name, None)

    def test_defaults(self):
        self.assertEqual(user_settings.get_all(), {
            "prefetch_next": True, "background_history": True, "facts_language": "English",
        })

    def test_env_values_are_the_defaults(self):
        os.environ["PREFETCH_NEXT"] = "0"
        os.environ["FACTS_LANGUAGE"] = "Slovenian"

        self.assertFalse(user_settings.get("prefetch_next"))
        self.assertFalse(config.is_prefetch_enabled())
        self.assertEqual(user_settings.get("facts_language"), "Slovenian")

    def test_changes_win_over_env(self):
        os.environ["PREFETCH_NEXT"] = "0"

        user_settings.update({"prefetch_next": True})

        self.assertTrue(config.is_prefetch_enabled())

    def test_rejects_unknown_names_and_wrong_types(self):
        with self.assertRaises(ValueError):
            user_settings.update({"colour": "red"})
        with self.assertRaises(ValueError):
            user_settings.update({"prefetch_next": "yes"})

    def test_saved_to_file_and_read_back(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "sub" / "settings.json"
            os.environ[user_settings.PATH_ENV] = str(path)

            user_settings.update({"facts_language": "German"})
            self.assertEqual(json.loads(path.read_text()), {"facts_language": "German"})

            user_settings.reset()
            self.assertEqual(user_settings.get("facts_language"), "German")

    def test_broken_file_is_ignored(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "settings.json"
            path.write_text("{not json")
            os.environ[user_settings.PATH_ENV] = str(path)

            self.assertEqual(user_settings.get("facts_language"), "English")

    def test_without_a_path_nothing_is_written(self):
        user_settings.update({"facts_language": "German"})
        self.assertEqual(user_settings.get("facts_language"), "German")


class TestSettingsApi(unittest.TestCase):

    def setUp(self):
        user_settings.reset()
        self.addCleanup(user_settings.reset)
        os.environ.pop(user_settings.PATH_ENV, None)
        self.client = TestClient(app, headers={"X-Sound-Companion": "1"})

    def test_read_and_change(self):
        self.assertIn("facts_language", self.client.get("/api/settings").json())

        response = self.client.put("/api/settings", json={"background_history": False, "facts_language": "Slovenian"})

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["background_history"])
        self.assertEqual(self.client.get("/api/settings").json()["facts_language"], "Slovenian")

    def test_bad_changes(self):
        self.assertEqual(self.client.put("/api/settings", json={}).status_code, 422)
        self.assertEqual(self.client.put("/api/settings", json={"prefetch_next": "maybe"}).status_code, 422)

    def test_change_needs_the_app_header(self):
        response = TestClient(app).put("/api/settings", json={"prefetch_next": False})
        self.assertEqual(response.status_code, 403)


def playing(is_playing=True):
    return MagicMock(is_playing=is_playing)


class TestBackgroundPoller(unittest.TestCase):

    def setUp(self):
        self.state = MagicMock()
        self.state.seconds_since_fetch.return_value = 60
        self.state.is_authenticated.return_value = True
        self.state.current_playback.return_value = playing()
        self.enabled = True
        self.poller = BackgroundPoller(self.state, enabled=lambda: self.enabled)

    def test_polls_without_prefetching(self):
        delay = self.poller.poll_once()

        self.state.current_playback.assert_called_once_with(prefetch=False)
        self.assertEqual(delay, BackgroundPoller.PLAYING_SECONDS)

    def test_slower_when_nothing_plays(self):
        self.state.current_playback.return_value = None
        self.assertEqual(self.poller.poll_once(), BackgroundPoller.IDLE_SECONDS)

    def test_skips_when_the_page_just_asked(self):
        self.state.seconds_since_fetch.return_value = 1

        self.poller.poll_once()

        self.state.current_playback.assert_not_called()

    def test_off_in_settings(self):
        self.enabled = False

        self.poller.poll_once()

        self.state.current_playback.assert_not_called()

    def test_not_logged_in(self):
        self.state.is_authenticated.return_value = False

        self.assertEqual(self.poller.poll_once(), BackgroundPoller.IDLE_SECONDS)
        self.state.current_playback.assert_not_called()

    def test_rate_limit_waits_as_asked(self):
        self.state.current_playback.side_effect = SpotifyException(429, -1, "slow down", headers={"Retry-After": "42"})
        self.assertEqual(self.poller.poll_once(), 42)

    def test_backs_off_after_errors_then_recovers(self):
        self.state.current_playback.side_effect = OSError("network")
        first = self.poller.poll_once()
        second = self.poller.poll_once()
        self.assertGreater(second, first)
        self.assertLessEqual(second, BackgroundPoller.MAX_BACKOFF_SECONDS)

        self.state.current_playback.side_effect = None
        self.assertEqual(self.poller.poll_once(), BackgroundPoller.PLAYING_SECONDS)

    def test_start_and_stop(self):
        self.poller.start()
        self.poller.stop()


class TestCurrentPlaybackPrefetch(unittest.TestCase):

    def test_background_fetch_does_not_prefetch(self):
        from api import state as state_module

        spotify_state = state_module.SpotifyState()
        spotify_state._client = MagicMock()
        spotify_state._auth_manager = MagicMock()
        with patch.object(state_module, "get_current_playback", return_value=None), \
             patch.object(state_module.prefetcher, "on_playback") as on_playback, \
             patch.object(state_module.play_recorder, "observe"):
            spotify_state.current_playback(prefetch=False)
            on_playback.assert_not_called()
            spotify_state.forget_playback()
            spotify_state.current_playback()
            on_playback.assert_called_once()
