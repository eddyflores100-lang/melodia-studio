"""SQLite persistence layer (SQLAlchemy 2.x).

MelodIA uses SQLite by default because it keeps the whole stack runnable on
a laptop with zero extra services. The connection is opened in WAL mode so
the FastAPI process and the Celery worker can read/write concurrently
without tripping over database locks. Scaling up to Postgres is a one-line
change via ``MELODIA_DATABASE_URL``.
"""
from __future__ import annotations

import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Iterator, Optional

from sqlalchemy import Boolean, DateTime, Integer, String, Text, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from .config import get_settings


class Base(DeclarativeBase):
    pass


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return uuid.uuid4().hex


class Track(Base):
    """One generated song and everything the pipeline knows about it."""

    __tablename__ = "tracks"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    # lifecycle: queued -> planning -> rendering -> post -> completed | failed
    status: Mapped[str] = mapped_column(String(16), default="queued")
    # granular stage for the UI: queued/planning/rendering/loudness/stems/
    # mastering/midi/encoding/completed/failed
    stage: Mapped[str] = mapped_column(String(24), default="queued")
    progress: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str] = mapped_column(Text, default="")

    # request
    prompt: Mapped[str] = mapped_column(Text, default="")
    title: Mapped[str] = mapped_column(String(200), default="")
    genre: Mapped[str] = mapped_column(String(64), default="")
    mood: Mapped[str] = mapped_column(String(64), default="")
    vocal_style: Mapped[str] = mapped_column(String(64), default="")
    language: Mapped[str] = mapped_column(String(8), default="es")
    instrumental: Mapped[bool] = mapped_column(Boolean, default=False)
    duration_s: Mapped[int] = mapped_column(Integer, default=45)
    engine: Mapped[str] = mapped_column(String(32), default="demo-synth")
    seed: Mapped[int] = mapped_column(Integer, default=0)

    # musical plan (filled by the LLM orchestrator / offline planner)
    bpm: Mapped[int] = mapped_column(Integer, default=0)
    musical_key: Mapped[str] = mapped_column(String(16), default="")
    lyrics: Mapped[str] = mapped_column(Text, default="")
    style_tags: Mapped[str] = mapped_column(Text, default="[]")  # JSON list
    planner: Mapped[str] = mapped_column(String(32), default="")  # groq|cerebras|ollama|offline|user

    # post-production options
    want_loudness: Mapped[bool] = mapped_column(Boolean, default=True)
    want_stems: Mapped[bool] = mapped_column(Boolean, default=False)
    want_mastering: Mapped[bool] = mapped_column(Boolean, default=False)
    want_midi: Mapped[bool] = mapped_column(Boolean, default=False)

    # results (paths relative to data_dir)
    audio_relpath: Mapped[str] = mapped_column(String(255), default="")
    mp3_relpath: Mapped[str] = mapped_column(String(255), default="")
    midi_relpath: Mapped[str] = mapped_column(String(255), default="")
    stems: Mapped[str] = mapped_column(Text, default="")  # JSON {stem_name: relpath}
    reference_relpath: Mapped[str] = mapped_column(String(255), default="")
    loudness_lufs: Mapped[str] = mapped_column(String(16), default="")

    def style_tag_list(self) -> list[str]:
        import json

        try:
            return json.loads(self.style_tags or "[]")
        except (ValueError, TypeError):
            return []

    def stem_map(self) -> dict[str, str]:
        import json

        try:
            return json.loads(self.stems or "{}")
        except (ValueError, TypeError):
            return {}


_engine = None
_session_factory: Optional[sessionmaker] = None


def get_engine():
    global _engine, _session_factory
    if _engine is None:
        settings = get_settings()
        url = settings.db_url
        kwargs: dict = {}
        if url.startswith("sqlite"):
            kwargs["connect_args"] = {"check_same_thread": False}
        _engine = create_engine(url, **kwargs)
        if url.startswith("sqlite"):

            @event.listens_for(_engine, "connect")
            def _sqlite_pragma(dbapi_conn, _record):
                cur = dbapi_conn.cursor()
                cur.execute("PRAGMA journal_mode=WAL")
                cur.execute("PRAGMA busy_timeout=5000")
                cur.close()

        _session_factory = sessionmaker(bind=_engine, expire_on_commit=False)
    return _engine


def init_db() -> None:
    get_settings().ensure_dirs()
    Base.metadata.create_all(get_engine())


@contextmanager
def get_session() -> Iterator[Session]:
    get_engine()  # make sure the factory exists
    assert _session_factory is not None
    session = _session_factory()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def get_track(session: Session, track_id: str) -> Optional[Track]:
    return session.get(Track, track_id)
