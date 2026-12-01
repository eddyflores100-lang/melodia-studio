"""Celery application: the GPU/job queue that keeps HTTP non-blocking."""
from __future__ import annotations

from celery import Celery

from .config import get_settings

settings = get_settings()

celery_app = Celery(
    "melodia",
    broker=settings.redis_url,
    backend=settings.redis_url,
    include=["app.pipeline.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_default_queue="audio",
    # fix: route by name instead of the deprecated `queue=` task attribute (removed in Celery 6)
    task_routes={"melodia.compose": {"queue": "audio"}},
    task_track_started=True,
    worker_max_tasks_per_child=8,  # recycle workers to keep memory flat
    task_always_eager=settings.celery_task_always_eager,
    task_eager_propagates=False,
)

if settings.celery_task_always_eager:
    # Eager mode (dev/tests) must be fully self-contained: no Redis round-trips
    # for update_state()/results. The API reads progress from SQLite anyway.
    celery_app.conf.result_backend = "cache+memory://"
