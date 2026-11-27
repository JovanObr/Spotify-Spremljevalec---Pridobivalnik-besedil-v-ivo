"""
Your listening: statistics and history from the listening history service,
reached over a named pipe (services/history_client.py).

When the service isn't running, the routes still answer (never hang): with
"available": false, the number of plays waiting to be sent, and the last
statistics received, so the page can explain what's going on.
"""

import threading

from fastapi import APIRouter, HTTPException, Query

from history.protocol import PERIODS
from services.history_client import HistoryRequestError, HistoryUnavailable, get_client


router = APIRouter(prefix="/api/history")

# The last good answers, shown while the service is down
_last_summary: dict[str, dict] = {}
_lock = threading.Lock()


def _status(client) -> dict:
    return client.status(check=False)


@router.get("/status")
def status():
    return get_client().status(check=True)


@router.get("/summary")
def summary(period: str = Query("week"), top_n: int = Query(5, ge=1, le=20)):
    if period not in PERIODS:
        raise HTTPException(422, f"period must be one of {', '.join(PERIODS)}.")
    client = get_client()
    try:
        data = client.request("get_summary", {"period": period, "top_n": top_n})
    except HistoryUnavailable:
        with _lock:
            cached = _last_summary.get(period)
        return {"status": _status(client), "summary": cached, "stale": cached is not None}
    except HistoryRequestError as error:
        raise HTTPException(502, str(error)) from error

    with _lock:
        _last_summary[period] = data
    return {"status": _status(client), "summary": data, "stale": False}


@router.get("/plays")
def plays(
    limit: int = Query(30, ge=1, le=200),
    offset: int = Query(0, ge=0),
    search: str = Query("", max_length=200),
):
    client = get_client()
    try:
        data = client.request("get_history", {"limit": limit, "offset": offset, "search": search})
    except HistoryUnavailable:
        return {"status": _status(client), "history": None}
    except HistoryRequestError as error:
        raise HTTPException(502, str(error)) from error
    return {"status": _status(client), "history": data}


def _change(kind: str, data: dict) -> dict:
    try:
        return get_client().request(kind, data)
    except HistoryUnavailable as error:
        raise HTTPException(503, "The listening history service isn't running.") from error
    except HistoryRequestError as error:
        raise HTTPException(400, str(error)) from error


@router.delete("/plays/{play_id}")
def delete_play(play_id: int):
    result = _change("delete_play", {"id": play_id})
    if not result.get("deleted"):
        raise HTTPException(404, "That play isn't in your history.")
    with _lock:
        _last_summary.clear()
    return result


@router.delete("/plays")
def clear_history():
    result = _change("clear_history", {})
    with _lock:
        _last_summary.clear()
    return result
