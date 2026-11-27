"""
Start the listening history service:  python -m history

It listens on the named pipe \\\\.\\pipe\\SoundCompanion.History (Windows) and
stores plays in .data/history.sqlite3. npm run dev starts it automatically;
stop it with Ctrl+C to see how the app copes without it.
"""

import argparse
import logging
import os

from core.config import BASE_DIR
from history import protocol
from history.server import HistoryService, PipeServer
from history.store import HistoryStore


def main() -> None:
    parser = argparse.ArgumentParser(description="Spotify Sound Companion listening history service")
    parser.add_argument("--pipe", default=protocol.default_address(), help="pipe address")
    parser.add_argument(
        "--db", default=os.getenv("HISTORY_DB", str(BASE_DIR / ".data" / "history.sqlite3")),
        help="database file",
    )
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s  %(message)s", datefmt="%H:%M:%S")

    store = HistoryStore(args.db)
    server = PipeServer(HistoryService(store), args.pipe)
    try:
        server.start()
    except RuntimeError as error:
        raise SystemExit(str(error))
    print(f"History service listening on {server.address} ({store.count()} plays stored). Ctrl+C stops it.", flush=True)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping the history service.")
    finally:
        server.stop()
        store.close()


if __name__ == "__main__":
    main()
