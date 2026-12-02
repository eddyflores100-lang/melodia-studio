"""Hybrid LLM orchestrator with a graceful fallback chain.

Chain: Groq -> Cerebras -> Ollama (local) -> offline templates.
Every provider speaks a slightly different API, but all of them are asked for
the same strict-JSON blueprint; whatever is missing is repaired from the
offline plan, so the pipeline never blocks on an external service.
"""
from __future__ import annotations

import json
import logging
import re
from typing import Optional

import httpx

from ..config import Settings
from ..schemas import ComposeRequest, SongPlan
from . import offline
from .prompts import SYSTEM_PROMPT, build_user_prompt

log = logging.getLogger("melodia.llm")

_TIMEOUT = httpx.Timeout(20.0)

PROVIDER_ENDPOINTS = {
    "groq": "https://api.groq.com/openai/v1/chat/completions",
    "cerebras": "https://api.cerebras.ai/v1/chat/completions",
}


def _extract_json(text: str) -> Optional[dict]:
    """Best-effort JSON extraction (LLMs love to wrap JSON in prose or fences)."""
    if not text:
        return None
    text = re.sub(r"```(?:json)?", "", text).strip()
    try:
        return json.loads(text)
    except ValueError:
        pass
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        try:
            return json.loads(text[start : end + 1])
        except ValueError:
            return None
    return None


def _call_openai_compat(url: str, api_key: str, model: str, messages: list, timeout: float) -> dict:
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    payload = {
        "model": model,
        "messages": messages,
        "temperature": 0.9,
        "response_format": {"type": "json_object"},
    }
    resp = httpx.post(url, json=payload, headers=headers, timeout=timeout)
    resp.raise_for_status()
    data = resp.json()
    return data["choices"][0]["message"]["content"]


def _call_ollama(base_url: str, model: str, messages: list, timeout: float) -> dict:
    resp = httpx.post(
        f"{base_url.rstrip('/')}/api/chat",
        json={"model": model, "messages": messages, "format": "json", "stream": False, "options": {"temperature": 0.9}},
        timeout=timeout,
    )
    resp.raise_for_status()
    return resp.json()["message"]["content"]


def _plan_with(provider: str, req: ComposeRequest, settings: Settings) -> Optional[SongPlan]:
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "user",
            "content": build_user_prompt(
                req.prompt, req.genre, req.mood, req.vocal_style,
                req.language, req.instrumental, req.duration_s,
            ),
        },
    ]
    content: Optional[str] = None
    if provider in ("groq", "cerebras"):
        key = settings.groq_api_key if provider == "groq" else settings.cerebras_api_key
        model = settings.groq_model if provider == "groq" else settings.cerebras_model
        if not key:
            return None
        content = _call_openai_compat(PROVIDER_ENDPOINTS[provider], key, model, messages, settings.llm_timeout_s)
    elif provider == "ollama":
        content = _call_ollama(settings.ollama_url, settings.ollama_model, messages, settings.llm_timeout_s)
    else:
        return None

    raw = _extract_json(content or "")
    if not raw:
        return None
    bpm = raw.get("bpm")
    try:
        bpm = int(float(bpm)) if bpm else 0
    except (TypeError, ValueError):
        bpm = 0
    tags = raw.get("style_tags") or []
    if isinstance(tags, str):
        tags = [t.strip() for t in tags.split(",") if t.strip()]
    instruments = raw.get("instruments") or []
    if isinstance(instruments, str):
        instruments = [i.strip() for i in instruments.split(",") if i.strip()]
    return SongPlan(
        title=str(raw.get("title") or "")[:200],
        lyrics=str(raw.get("lyrics") or ""),
        style_tags=[str(t) for t in tags][:10],
        bpm=bpm,
        key=str(raw.get("key") or ""),
        mood=str(raw.get("mood") or ""),
        energy=float(raw.get("energy") or 0.7),
        instruments=[str(i) for i in instruments][:8],
        language=req.language,
        planner=provider,
    )


def build_plan(req: ComposeRequest, settings: Settings) -> SongPlan:
    """Plan a song: hybrid LLM chain, guaranteed offline fallback.

    User-provided lyrics/BPM/key always win over any provider.
    """
    base = offline.build_plan(req)
    order = [p.strip().lower() for p in settings.llm_provider_order.split(",") if p.strip()]
    llm_plan: Optional[SongPlan] = None
    for provider in order:
        if provider == "offline":
            break
        try:
            llm_plan = _plan_with(provider, req, settings)
            if llm_plan is not None:
                break
        except Exception as exc:  # noqa: BLE001 — provider failures are expected
            log.warning("LLM provider '%s' failed: %s", provider, exc)
            llm_plan = None

    plan = llm_plan.merged_with(base) if llm_plan else base

    # Request-level overrides (user always wins).
    if req.lyrics and req.lyrics.strip():
        plan.lyrics = req.lyrics.strip()
        plan.planner = "user"
    if req.bpm:
        plan.bpm = req.bpm
        from .offline import sections_for
        preset = offline.preset_for(offline.detect_genre(req.prompt, req.genre))
        plan.sections = sections_for(plan.bpm, req.duration_s, preset["drums"])
    if req.key:
        plan.key = req.key
    from .offline import sections_for
    preset = offline.preset_for(base.genre_id)
    plan.bpm = max(30, min(300, plan.bpm))
    plan.sections = sections_for(plan.bpm, req.duration_s, preset["drums"])
    plan.duration_s = req.duration_s
    plan.instrumental = req.instrumental
    plan.seed = base.seed
    plan.genre_id = base.genre_id
    if req.instrumental:
        plan.lyrics = ""
    return plan
