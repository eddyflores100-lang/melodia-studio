"""Central configuration for MelodIA Studio.

Every value can be overridden with an environment variable prefixed with
``MELODIA_`` (for example ``MELODIA_ACE_STEP_URL``) or through a ``.env``
file loaded from the working directory.

The configuration is deliberately zero-dependency regarding GPUs: without
any remote engine configured, MelodIA falls back to ``demo-synth``, a
procedural composer that renders real audio on CPU with NumPy only.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_prefix="MELODIA_",
        extra="ignore",
    )

    # ------------------------------------------------------------------ app
    app_name: str = "MelodIA Studio"
    version: str = "1.0.0"
    data_dir: Path = Path("./data")

    # --------------------------------------------------------------- infra
    redis_url: str = "redis://localhost:6379/0"
    database_url: str = ""  # empty -> sqlite inside data_dir
    # Run tasks in-process (no Redis needed) — dev mode, demos and tests.
    celery_task_always_eager: bool = False

    api_username: str = "melodia"
    api_password: str = ""  # enable HTTP Basic before exposing a shared server
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    max_reference_bytes: int = 50 * 1024 * 1024

    # ------------------------------------------------------------- engines
    # auto -> first configured remote engine, else demo-synth (always available)
    default_engine: str = "auto"
    ace_step_url: str = ""  # official ACE-Step 1.5 API server (python -m acestep.api_server)
    ace_step_api_key: str = ""
    ace_step_model: str = "acestep-v15-turbo"
    yue_url: str = ""  # MelodIA worker contract (see worker_examples/yue_worker.py)
    musicgen_url: str = ""  # MelodIA worker contract (see worker_examples/musicgen_worker.py)
    engine_timeout_s: int = 900
    engine_poll_interval_s: float = 3.0

    # ------------------------------------------- LLM planner (hybrid chain)
    # Fallback chain: groq -> cerebras -> ollama -> offline templates.
    llm_provider_order: str = "groq,cerebras,ollama,offline"
    llm_timeout_s: float = 20.0
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    cerebras_api_key: str = ""
    cerebras_model: str = "llama-3.3-70b"
    ollama_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.1"

    # ------------------------------------------------------- post-production
    # Streaming loudness standard (Spotify / YouTube normalise around -14 LUFS).
    target_lufs: float = -14.0
    # audio-separator model used for stems (requires requirements-extras.txt).
    stems_model: str = "htdemucs"
    # Encode a lightweight mp3 copy with ffmpeg when available (for playback).
    make_mp3: bool = True

    # ------------------------------------------------------------ derived
    @property
    def tracks_dir(self) -> Path:
        return self.data_dir / "tracks"

    @property
    def stems_dir(self) -> Path:
        return self.data_dir / "stems"

    @property
    def midi_dir(self) -> Path:
        return self.data_dir / "midi"

    @property
    def references_dir(self) -> Path:
        return self.data_dir / "references"

    @property
    def db_url(self) -> str:
        return self.database_url or f"sqlite:///{(self.data_dir / 'melodia.db').as_posix()}"

    def ensure_dirs(self) -> None:
        for d in (self.data_dir, self.tracks_dir, self.stems_dir, self.midi_dir, self.references_dir):
            d.mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    return Settings()
