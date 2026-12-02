"""FastAPI application entrypoint.

Serves the REST API under /api/v1 and, when ``frontend/dist`` exists (the
Docker build compiles it), the React studio as static files at "/".
"""
from __future__ import annotations

import logging
import base64
import secrets
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import __version__
from .api.routes import router
from .config import get_settings
from .db import init_db
from .engines.base import list_engines
from .pipeline.postprocess import postprocess_capabilities

log = logging.getLogger("melodia")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    settings.ensure_dirs()
    init_db()
    caps = postprocess_capabilities()
    log.info("%s v%s — engines: %s", settings.app_name, settings.version,
             [e.id for e in list_engines(settings) if e.available])
    log.info("post-production: %s", {k: v for k, v in caps.items() if v})
    yield


app = FastAPI(
    title="MelodIA Studio API",
    description="Open-source Suno-style music studio: hybrid LLM planner + multi-engine audio + full post-production.",
    version=__version__,
    lifespan=lifespan,
)

@app.middleware("http")
async def authenticate(request: Request, call_next):
    settings = get_settings()
    if settings.api_password and request.method != "OPTIONS":
        try:
            scheme, encoded = request.headers.get("authorization", "").split(" ", 1)
            username, password = base64.b64decode(encoded, validate=True).decode().split(":", 1)
            valid = (scheme.lower() == "basic"
                     and secrets.compare_digest(username.encode(), settings.api_username.encode())
                     and secrets.compare_digest(password.encode(), settings.api_password.encode()))
        except (ValueError, UnicodeError):
            valid = False
        if not valid:
            return Response(status_code=401, headers={"WWW-Authenticate": 'Basic realm="MelodIA", charset="UTF-8"'})
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[x.strip() for x in get_settings().cors_origins.split(",") if x.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix="/api/v1")

FRONTEND_DIST = Path(__file__).resolve().parents[3] / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
