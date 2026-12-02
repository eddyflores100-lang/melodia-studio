"""MelodIA MCP server — drive the studio from Claude Desktop or any MCP client.

Exposes the studio's REST API as MCP tools:
  - compose_song(prompt, genre?, duration_s?, lyrics?, instrumental?, engine?)
  - get_track(track_id)
  - list_tracks(limit)
  - track_audio_url(track_id)

Install:  pip install "mcp[cli]" httpx
Run:      MELODIA_API_URL=http://localhost:8000 python mcp/server.py
"""
from __future__ import annotations

import os

import httpx
from mcp.server.fastmcp import FastMCP

API_URL = os.getenv("MELODIA_API_URL", "http://localhost:8000").rstrip("/")
mcp = FastMCP("melodia-studio")


def _api(path: str, **kwargs) -> dict:
    resp = httpx.request("GET" if kwargs.get("json") is None else "POST", f"{API_URL}{path}", timeout=30, **kwargs)
    resp.raise_for_status()
    return resp.json()


@mcp.tool()
def compose_song(
    prompt: str,
    genre: str = "",
    duration_s: int = 45,
    lyrics: str = "",
    instrumental: bool = False,
    engine: str = "auto",
) -> dict:
    """Compose a song in MelodIA Studio and return the queued track/task ids.

    Args:
        prompt: free-form song idea, e.g. "cumbia sonidera about a city that never sleeps".
        genre: optional genre id (pop, cumbia, reggaeton, lofi, house, synthwave, rock, trap, jazz, ambient).
        duration_s: 15-600 seconds.
        lyrics: optional user lyrics (they win over the AI planner).
        instrumental: set True for a no-vocals track.
        engine: auto | demo-synth | ace-step | yue | musicgen.
    """
    payload = {"prompt": prompt, "duration_s": duration_s, "instrumental": instrumental, "engine": engine}
    if genre:
        payload["genre"] = genre
    if lyrics:
        payload["lyrics"] = lyrics
    return _api("/api/v1/compose", json=payload)


@mcp.tool()
def get_track(track_id: str) -> dict:
    """Get a track's status, metadata, lyrics and download URLs."""
    return _api(f"/api/v1/tracks/{track_id}")


@mcp.tool()
def list_tracks(limit: int = 10) -> dict:
    """List the most recent tracks in the library."""
    return _api(f"/api/v1/tracks?limit={limit}")


@mcp.tool()
def track_audio_url(track_id: str) -> str:
    """Get the direct audio download URL for a track."""
    return f"{API_URL}/api/v1/tracks/{track_id}/audio"


if __name__ == "__main__":
    mcp.run()  # stdio transport
