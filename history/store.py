"""
The history service's own database (.data/history.sqlite3). Only the
service opens it; the app reaches the data through the pipe.
"""

import json
import sqlite3
import threading
import time
from datetime import datetime, timedelta
from pathlib import Path


# Two processes (the web server and the gRPC server) can report the same
# listen; plays of the same song that started this close together are one.
SAME_PLAY_SECONDS = 30

SCHEMA = """
CREATE TABLE IF NOT EXISTS plays (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    uri           TEXT,
    title         TEXT NOT NULL,
    artists       TEXT NOT NULL,      -- JSON list
    artist        TEXT NOT NULL,      -- first artist, for grouping
    album         TEXT,
    duration_ms   INTEGER,
    started_at    REAL NOT NULL,      -- Unix seconds
    listened_ms   INTEGER NOT NULL,
    completed     INTEGER NOT NULL,
    device        TEXT,
    context_type  TEXT,
    context_uri   TEXT,
    recorded_at   REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS plays_started ON plays (started_at);
CREATE INDEX IF NOT EXISTS plays_uri ON plays (uri, started_at);
"""


def period_start(period: str, now: datetime) -> datetime | None:
    """Where a period starts, in local time (None for all time)."""
    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "today":
        return midnight
    if period == "week":
        return midnight - timedelta(days=6)
    if period == "month":
        return midnight - timedelta(days=29)
    return None


class HistoryStore:
    def __init__(self, path: str | Path):
        if str(path) != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self._db = sqlite3.connect(str(path), check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._db.executescript(SCHEMA)
        self._lock = threading.Lock()

    def close(self):
        with self._lock:
            self._db.close()

    # -- Writing -------------------------------------------------------------

    def add_play(self, play: dict) -> str:
        """Store one validated play. Returns "stored" or "merged"."""
        with self._lock:
            if play["uri"]:
                existing = self._db.execute(
                    "SELECT id, listened_ms FROM plays WHERE uri = ? AND ABS(started_at - ?) < ?",
                    (play["uri"], play["started_at"], SAME_PLAY_SECONDS),
                ).fetchone()
                if existing:
                    # The same listen, reported again: keep the fuller account
                    if play["listened_ms"] > existing["listened_ms"]:
                        self._db.execute(
                            "UPDATE plays SET listened_ms = ?, completed = ? WHERE id = ?",
                            (play["listened_ms"], int(play["completed"]), existing["id"]),
                        )
                        self._db.commit()
                    return "merged"

            self._db.execute(
                "INSERT INTO plays (uri, title, artists, artist, album, duration_ms, started_at,"
                " listened_ms, completed, device, context_type, context_uri, recorded_at)"
                " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    play["uri"], play["title"], json.dumps(play["artists"], ensure_ascii=False),
                    play["artists"][0], play["album"], play["duration_ms"], play["started_at"],
                    play["listened_ms"], int(play["completed"]), play["device"],
                    play["context_type"], play["context_uri"], time.time(),
                ),
            )
            self._db.commit()
            return "stored"

    def delete_play(self, play_id: int) -> bool:
        with self._lock:
            cursor = self._db.execute("DELETE FROM plays WHERE id = ?", (play_id,))
            self._db.commit()
            return cursor.rowcount > 0

    def clear(self) -> int:
        with self._lock:
            cursor = self._db.execute("DELETE FROM plays")
            self._db.commit()
            return cursor.rowcount

    # -- Reading -------------------------------------------------------------

    def count(self) -> int:
        with self._lock:
            return self._db.execute("SELECT COUNT(*) FROM plays").fetchone()[0]

    @staticmethod
    def _row(row: sqlite3.Row) -> dict:
        return {
            "id": row["id"],
            "uri": row["uri"],
            "title": row["title"],
            "artists": json.loads(row["artists"]),
            "album": row["album"],
            "duration_ms": row["duration_ms"],
            "started_at": row["started_at"],
            "listened_ms": row["listened_ms"],
            "completed": bool(row["completed"]),
            "device": row["device"],
            "context_type": row["context_type"],
        }

    def history(self, limit: int = 50, offset: int = 0, search: str = "") -> dict:
        where, params = "", []
        if search.strip():
            like = f"%{search.strip().lower()}%"
            where = "WHERE LOWER(title) LIKE ? OR LOWER(artists) LIKE ? OR LOWER(COALESCE(album, '')) LIKE ?"
            params = [like, like, like]
        with self._lock:
            total = self._db.execute(f"SELECT COUNT(*) FROM plays {where}", params).fetchone()[0]
            rows = self._db.execute(
                f"SELECT * FROM plays {where} ORDER BY started_at DESC LIMIT ? OFFSET ?",
                [*params, limit, offset],
            ).fetchall()
        return {"total": total, "items": [self._row(row) for row in rows]}

    def summary(self, period: str, top_n: int = 5, now: datetime | None = None) -> dict:
        """Totals, top artists and songs, and when you listen, for a period."""
        now = now or datetime.now()
        start = period_start(period, now)
        since = start.timestamp() if start else 0.0

        with self._lock:
            rows = self._db.execute(
                "SELECT * FROM plays WHERE started_at >= ? ORDER BY started_at", (since,)
            ).fetchall()

        plays = [self._row(row) for row in rows]
        listened = sum(p["listened_ms"] for p in plays)
        skips = sum(1 for p in plays if not p["completed"])

        artists: dict[str, dict] = {}
        tracks: dict[str, dict] = {}
        by_hour = [0] * 24
        by_day: dict[str, dict] = {}

        for p in plays:
            artist = p["artists"][0]
            a = artists.setdefault(artist, {"name": artist, "plays": 0, "listened_ms": 0})
            a["plays"] += 1
            a["listened_ms"] += p["listened_ms"]

            key = p["uri"] or f"{artist}|{p['title']}"
            t = tracks.setdefault(key, {
                "uri": p["uri"], "title": p["title"], "artist": ", ".join(p["artists"]),
                "plays": 0, "listened_ms": 0,
            })
            t["plays"] += 1
            t["listened_ms"] += p["listened_ms"]

            local = datetime.fromtimestamp(p["started_at"])
            by_hour[local.hour] += p["listened_ms"]
            day = by_day.setdefault(local.date().isoformat(), {"date": local.date().isoformat(), "plays": 0, "listened_ms": 0})
            day["plays"] += 1
            day["listened_ms"] += p["listened_ms"]

        # Every day of the period, including silent ones (all time: the last 30 days)
        first_day = (start or now - timedelta(days=29)).date()
        days = []
        day = first_day
        while day <= now.date():
            days.append(by_day.get(day.isoformat(), {"date": day.isoformat(), "plays": 0, "listened_ms": 0}))
            day += timedelta(days=1)

        def top(items):
            return sorted(items, key=lambda i: (-i["listened_ms"], -i["plays"]))[:top_n]

        return {
            "period": period,
            "since": since or (plays[0]["started_at"] if plays else None),
            "plays": len(plays),
            "listened_ms": listened,
            "distinct_tracks": len(tracks),
            "distinct_artists": len(artists),
            "skips": skips,
            "skip_rate": round(skips / len(plays), 3) if plays else 0.0,
            "top_artists": top(artists.values()),
            "top_tracks": top(tracks.values()),
            "by_hour_ms": by_hour,
            "by_day": days,
        }
