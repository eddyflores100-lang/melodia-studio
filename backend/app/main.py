"""FastAPI application entrypoint.

Serves the REST API under /api/v1 and, when ``frontend/dist`` exists (the
Docker build compiles it), the React studio as static files at "/".
"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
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

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix="/api/v1")

FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
