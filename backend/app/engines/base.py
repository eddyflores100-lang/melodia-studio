"""Engine abstraction and registry.

An *engine* turns a SongPlan into audio. MelodIA ships one always-available
CPU engine (demo-synth) and remote adapters that speak either the official
ACE-Step 1.5 API or the uniform MelodIA worker contract (see
worker_examples/). This is the "multi-engine" design: add a class, register
it, done.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, List, Optional, Tuple

from ..config import Settings
from ..schemas import EngineInfo, SongPlan

ProgressCb = Optional[Callable[[float], None]]


@dataclass
class RenderResult:
    path: Path
    duration_s: float
    sample_rate: int


class AudioEngine(ABC):
    id: str = ""
    name: str = ""
    requires_remote: bool = False
    description: str = ""

    @abstractmethod
    def available(self, settings: Settings) -> Tuple[bool, str]:
        """(available, detail) — detail explains how to enable it when not."""

    @abstractmethod
    def render(
        self,
        plan: SongPlan,
        out_path: Path,
        settings: Settings,
        on_progress: ProgressCb = None,
    ) -> RenderResult:
        """Render ``plan`` to ``out_path`` (WAV) and return metadata."""


# Registry populated on import of app.engines
REGISTRY: dict = {}


def register(engine: "AudioEngine") -> "AudioEngine":
    REGISTRY[engine.id] = engine
    return engine


AUTO_ORDER = ["ace-step", "yue", "musicgen"]


def resolve_engine(engine_id: str, settings: Settings) -> Tuple[AudioEngine, str]:
    """Return (engine, resolved_id). 'auto' picks the best configured engine."""
    ensure_registry()
    if engine_id and engine_id != "auto":
        if engine_id not in REGISTRY:
            raise KeyError(f"unknown engine '{engine_id}'")
        engine = REGISTRY[engine_id]
        ok, reason = engine.available(settings)
        if not ok:
            raise ValueError(reason)
        return engine, engine_id
    for eid in AUTO_ORDER:
        ok, _ = REGISTRY[eid].available(settings)
        if ok:
            return REGISTRY[eid], eid
    return REGISTRY["demo-synth"], "demo-synth"


def list_engines(settings: Settings) -> List[EngineInfo]:
    ensure_registry()
    out: List[EngineInfo] = []
    for eid in ["demo-synth", "ace-step", "yue", "musicgen"]:
        eng: AudioEngine = REGISTRY[eid]
        ok, detail = eng.available(settings)
        out.append(
            EngineInfo(
                id=eng.id,
                name=eng.name,
                available=ok,
                detail=detail,
                requires_remote=eng.requires_remote,
                description=eng.description,
            )
        )
    return out


_ensured = False


def ensure_registry() -> None:
    global _ensured
    if not _ensured:
        from . import ace_step, demo_synth, remote_worker  # noqa: F401 — register on import

        _ensured = True
