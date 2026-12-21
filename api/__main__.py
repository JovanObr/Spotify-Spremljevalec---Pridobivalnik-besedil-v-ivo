"""Start the web server:  python -m api"""

import os

import uvicorn

from core import user_settings
from core.config import BASE_DIR
from services import play_recorder
from utils import persistent_cache


def main():
    # Port 8888 matches the Spotify redirect URI (http://127.0.0.1:8888/callback)
    port = int(os.getenv("PORT", "8888"))
    reload = os.getenv("API_RELOAD", "").lower() in ("1", "true", "yes")

    # Keep lyrics and AI answers across restarts (.data/cache.sqlite3)
    persistent_cache.enable_default(BASE_DIR)
    # Settings changed in the app (.data/settings.json)
    user_settings.enable_default(BASE_DIR)
    # Send finished listens to the history service (named pipe)
    play_recorder.enable()

    print(f"Spotify Sound Companion running at http://127.0.0.1:{port}")

    uvicorn.run("api.app:app", host="127.0.0.1", port=port, reload=reload)


if __name__ == "__main__":
    main()
