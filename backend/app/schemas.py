"""Pydantic models: API request/response validation and the shared SongPlan."""
from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import BaseModel, Field, model_validator


class ComposeRequest(BaseModel):
    """What the studio receives when someone hits "Compose"."""

    prompt: str = Field(min_length=3, max_length=2000, description="Free-form song idea")
    genre: str = Field(default="", max_length=64)
    mood: str = Field(default="", max_length=64)
    vocal_style: str = Field(default="", max_length=64)
    language: Literal["es", "en"] = "es"
    instrumental: bool = False
    duration_s: int = Field(default=45, ge=15, le=600)
    bpm: Optional[int] = Field(default=None, ge=30, le=300)
    key: Optional[str] = Field(default=None, max_length=16)  # e.g. "Am", "C major"
    lyrics: Optional[str] = Field(default=None, max_length=8000)  # user-supplied lyrics win
    engine: str = Field(default="auto", max_length=32)
    seed: Optional[int] = None
    # post-production
    want_loudness: bool = True
    want_stems: bool = False
    want_mastering: bool = False
    want_midi: bool = False
    reference_id: Optional[str] = None  # uploaded reference track for mastering

    @model_validator(mode="after")
    def _title_case_seed(self) -> "ComposeRequest":
        if self.seed is None:
            self.seed = 0
        return self


class SongSection(BaseModel):
    name: str
    bars: int = 8


class SongPlan(BaseModel):
    """The structured blueprint every engine (local or remote) consumes."""

    title: str = ""
    lyrics: str = ""
    style_tags: List[str] = []
    bpm: int = 100
    key: str = "Am"
    mood: str = ""
    energy: float = Field(default=0.7, ge=0.0, le=1.0)
    genre_id: str = "pop"  # offline-preset id that drives the demo-synth style
    instruments: List[str] = []
    sections: List[SongSection] = []
    language: str = "es"
    planner: str = "offline"
    seed: int = 0
    duration_s: int = Field(default=45, ge=5, le=1200)  # target duration (fix: engines reference it)

    def merged_with(self, fallback: "SongPlan") -> "SongPlan":
        """Fill any empty field from ``fallback`` so a lazy LLM never breaks the pipeline."""
        out = self.model_copy(deep=True)
        out.title = out.title or fallback.title
        out.lyrics = out.lyrics or fallback.lyrics
        out.bpm = out.bpm or fallback.bpm
        out.key = out.key or fallback.key
        out.mood = out.mood or fallback.mood
        out.genre_id = out.genre_id or fallback.genre_id
        out.duration_s = out.duration_s or fallback.duration_s
        if not out.style_tags:
            out.style_tags = fallback.style_tags
        if not out.instruments:
            out.instruments = fallback.instruments
        if not out.sections:
            out.sections = fallback.sections
        out.planner = self.planner if self.planner != "offline" else fallback.planner
        return out


class EngineInfo(BaseModel):
    id: str
    name: str
    available: bool
    detail: str = ""
    requires_remote: bool = False
    description: str = ""


class EnginesOut(BaseModel):
    default: str
    engines: List[EngineInfo]
    postprocess: dict


class ReferenceOut(BaseModel):
    id: str
    filename: str


class ComposeAccepted(BaseModel):
    track_id: str
    task_id: str
    status: str = "queued"


class DeleteOut(BaseModel):
    deleted: bool
