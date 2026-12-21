"""
Settings changed in the app (Settings page), kept in .data/settings.json.

Each setting starts from its .env value (or built-in default) until it's
changed in the app; after that the saved value wins.

Like the persistent cache, saving to disk is off unless the server's entry
point turns it on (python -m api calls enable_default()), so tests and
scripts never touch the real file: they keep settings in memory only.
"""

import json
import logging
import os
import threading
from pathlib import Path
from typing import Any


logger = logging.getLogger(__name__)

PATH_ENV = "USER_SETTINGS_PATH"

DEFAULT_FACTS_LANGUAGE = "English"


def _env_flag(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None or value.strip() == "":
        return default
    return value.strip().lower() not in ("0", "false", "no", "off")


def defaults() -> dict[str, Any]:
    return {
        # Prepare lyrics/facts for the current and next song (PREFETCH_NEXT)
        "prefetch_next": _env_flag("PREFETCH_NEXT", True),
        # Keep recording listens while no browser tab is open (BACKGROUND_HISTORY)
        "background_history": _env_flag("BACKGROUND_HISTORY", True),
        # Language for AI facts and song explanations
        "facts_language": os.getenv("FACTS_LANGUAGE") or DEFAULT_FACTS_LANGUAGE,
    }


TYPES: dict[str, type] = {
    "prefetch_next": bool,
    "background_history": bool,
    "facts_language": str,
}

_lock = threading.Lock()
_saved: dict[str, Any] | None = None  # changes made in the app


def _path() -> Path | None:
    value = os.getenv(PATH_ENV)
    return Path(value) if value else None


def _load() -> dict[str, Any]:
    global _saved
    if _saved is None:
        _saved = {}
        path = _path()
        if path and path.exists():
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                if isinstance(data, dict):
                    _saved = {
                        key: value for key, value in data.items()
                        if key in TYPES and isinstance(value, TYPES[key])
                    }
            except (OSError, ValueError) as error:
                logger.warning("Ignoring unreadable settings file %s: %s", path, error)
    return _saved


def get_all() -> dict[str, Any]:
    with _lock:
        return {**defaults(), **_load()}


def get(name: str) -> Any:
    return get_all()[name]


def update(changes: dict[str, Any]) -> dict[str, Any]:
    """Save some settings; unknown names or wrong types raise ValueError."""
    for key, value in changes.items():
        if key not in TYPES:
            raise ValueError(f"Unknown setting: {key}")
        if not isinstance(value, TYPES[key]):
            raise ValueError(f"{key} must be a {TYPES[key].__name__}.")
    with _lock:
        saved = _load()
        saved.update(changes)
        path = _path()
        if path:
            try:
                path.parent.mkdir(parents=True, exist_ok=True)
                tmp = path.with_suffix(".tmp")
                tmp.write_text(json.dumps(saved, indent=2), encoding="utf-8")
                tmp.replace(path)
            except OSError as error:
                logger.warning("Settings not saved to %s: %s", path, error)
        return {**defaults(), **saved}


def enable_default(base_dir: Path) -> None:
    """Called by the servers' entry points: save to .data/settings.json."""
    os.environ.setdefault(PATH_ENV, str(base_dir / ".data" / "settings.json"))


def reset() -> None:
    """Forget changes held in memory (tests)."""
    global _saved
    with _lock:
        _saved = None
