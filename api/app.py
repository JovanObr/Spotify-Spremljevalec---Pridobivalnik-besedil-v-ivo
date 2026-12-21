"""
Web API for Spotify Sound Companion.

Wraps the services (Spotify, lyrics, AI, Wikipedia, CountryInfoService,
SiStat ...) in a small REST API for the React frontend, and serves the built frontend in production.
Each feature area lives in its own router under api/routes/.

Run with:  python -m api
"""

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from contextlib import asynccontextmanager

from api.routes import ai, auth, details, history, library, lyrics, player, search, settings, sources, stats
from api.state import background_poller
from services import play_recorder
from core.config import BASE_DIR


FRONTEND_DIST = BASE_DIR / "frontend" / "dist"

# Frontend dev server origins (Vite). Only local addresses are allowed.
DEV_ORIGINS = [
    "http://127.0.0.1:5173",
    "http://localhost:5173",
]

@asynccontextmanager
async def lifespan(_app):
    # Record listens even while no tab is open (only when recording is on,
    # i.e. started with python -m api; never in tests)
    if play_recorder.get_recorder() is not None:
        background_poller.start()
    yield
    background_poller.stop()
    # Shutting down: the song playing now still counts as a listen. It goes
    # to the outbox, which is saved and sent on the next start if needed.
    recorder = play_recorder.get_recorder()
    if recorder is not None:
        recorder.finish()


app = FastAPI(title="Spotify Sound Companion API", version="0.4.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=DEV_ORIGINS,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["*"],
)

# Only answer requests addressed to this machine by name. A website whose
# domain is pointed at 127.0.0.1 (DNS rebinding) would otherwise count as
# "same origin" in the browser and could read /api/token.
# "testserver" is the host FastAPI's TestClient uses.
ALLOWED_HOSTS = ["127.0.0.1", "localhost", "testserver"]

app.add_middleware(TrustedHostMiddleware, allowed_hosts=ALLOWED_HOSTS)


# Every request that changes something (play, skip, like, log out ...) must
# carry this header. Browsers only let a page add a custom header to a
# request for another site after asking that site first (CORS preflight),
# which this server only allows for its own frontend. Without it, any web
# page you visit could skip or pause your music, or log you out.
CSRF_HEADER = "X-Sound-Companion"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


@app.middleware("http")
async def require_csrf_header(request: Request, call_next):
    if request.method not in SAFE_METHODS and not request.headers.get(CSRF_HEADER):
        return JSONResponse(
            {"detail": "Missing the app's request header."}, status_code=403
        )
    return await call_next(request)

for module in (auth, player, library, search, lyrics, ai, details, sources, stats, history, settings):
    app.include_router(module.router)
app.include_router(library.liked_router)


# ---------------------------------------------------------------------------
# Built frontend (production). In development, Vite serves it instead.
# ---------------------------------------------------------------------------

if (FRONTEND_DIST / "index.html").exists():
    app.mount(
        "/assets",
        StaticFiles(directory=FRONTEND_DIST / "assets"),
        name="assets",
    )

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str):
        if path.startswith("api/"):
            raise HTTPException(404, "Not found")

        file = (FRONTEND_DIST / path).resolve()

        if (
            path
            and file.is_file()
            and FRONTEND_DIST.resolve() in file.parents
        ):
            return FileResponse(file)

        # Client-side routes (/library, ...) are handled by React Router
        return FileResponse(FRONTEND_DIST / "index.html")
