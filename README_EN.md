# ♪ MelodIA Studio

[![CI](https://github.com/eddyflores100-lang/melodia-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/eddyflores100-lang/melodia-studio/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-blue.svg)](https://www.python.org/)
[![Tests](https://img.shields.io/badge/tests-25%20backend%20%2B%2043%20frontend-brightgreen.svg)](#quick-start)

**[Open MelodIA Studio 4.0 · Multitrack console](https://eddyflores100-lang.github.io/melodia-studio/)**

The studio opens in the arrangement view. Import or record audio, edit clips on the timeline, mix channels using EQ and effects, write notes in the piano roll and export stereo WAV or MIDI. Sessions are saved in this browser; download a portable `.melodia` project with its audio to move devices. Up to 16 tracks and ten minutes per session. No generation account is needed for editing or mixing.

**Optional AI composer and installable backend.**
LLM-driven lyric planning, multi-engine audio (remote GPU or procedural CPU)
and full post-production: loudness, stems, reference mastering and MIDI. No
mandatory paid dependencies, no local GPU required, one `docker compose up`.

> Built from a repo study of ACE-Step 1.5, YuE2, UVR, Basic Pitch, Matchering,
> MusicGen, Surge XT, Dexed, VCV Rack, LMMS and Ableton MCP → see
> [`docs/REPOS.md`](docs/REPOS.md) (Spanish) for what each one contributes.

---

## Highlights

- **Hybrid-brain composer**: an LLM chain (Groq → Cerebras → Ollama →
  deterministic offline templates) turns your idea into a structured
  `SongPlan`: title, lyrics with `[Verse]/[Chorus]`, technical style tags,
  BPM, key, section layout.
- **Plug-and-play multi-engine**:
  | Engine | Runs on | You need |
  | --- | --- | --- |
  | `demo-synth` | CPU (bundled) | nothing — NumPy drums, bass, chords and melody |
  | `ace-step` | remote GPU (official ACE-Step 1.5 API) | `MELODIA_ACE_STEP_URL` |
  | `yue` | remote GPU (MelodIA worker contract) | `MELODIA_YUE_URL` + worker |
  | `musicgen` | remote GPU (MelodIA worker contract) | `MELODIA_MUSICGEN_URL` + worker |
- **Studio-grade post-production** (optional, auto-detected): **-14 LUFS**
  normalization, **stems** separation, **reference mastering** (Matchering),
  **MIDI** export (Basic Pitch) and **MP3** encoding (ffmpeg).
- **Full studio UI**: composer, live stage-by-stage pipeline, seekable player,
  library with search/delete, dark theme, **bilingual ES/EN** (toggle top-right).
- **MCP server included**: Claude can compose and inspect the studio
  ([`mcp/README.md`](mcp/README.md)), Ableton-MCP style.

## Quick start

### 1. All-in Docker (recommended)

```bash
cp .env.example .env         # optional: LLM keys or GPU URL
docker compose up --build -d
# → http://localhost:8000
```

Services: `api` (FastAPI + UI), `worker` (Celery, `audio` queue), `redis`
(broker), optional `ollama` for a local LLM.

### 2. Demo without Docker, Redis or GPU (eager mode)

```bash
make install-backend && make install-frontend   # or pip/npm manually
make demo
# → http://localhost:8000 — tasks run in-process
```

With an empty `.env`: offline template lyrics and `demo-synth` audio. The
"works right now" path: prompt → real WAV song in seconds.

### 3. Attach a GPU (ACE-Step, YuE2, MusicGen)

Step-by-step guide in [`docs/DEPLOY_GPU.md`](docs/DEPLOY_GPU.md) (RunPod /
Vast.ai) and ready-made workers in [`worker_examples/`](worker_examples/).

## Architecture in 15 seconds

```text
prompt → FastAPI → Redis/Celery → [ LLM planner (fallback chain)
                                   → engine.render() (demo-synth | ACE-Step | YuE | MusicGen)
                                   → loudness → stems → mastering → MIDI → mp3 ]
       → SQLite (source of truth) ← 1.5 s UI polling → player/library
```

Details and rationale: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
Endpoint reference: [`docs/API.md`](docs/API.md).

## Post-production matrix

| Feature | Library | Skipped when |
| --- | --- | --- |
| -14 LUFS loudness | pyloudnorm (or stdlib RMS fallback) | never |
| Stems | audio-separator + torch | not installed |
| Reference mastering | matchering + upload | not installed / no reference |
| MIDI | basic-pitch + tensorflow | not installed |
| MP3 | ffmpeg | not on PATH |

Install all pro extras: `pip install -r backend/requirements-extras.txt`.

## Configuration (all optional)

`cp .env.example .env` — key variables: `MELODIA_ACE_STEP_URL`,
`MELODIA_YUE_URL`, `MELODIA_MUSICGEN_URL`, `MELODIA_GROQ_API_KEY`,
`MELODIA_CEREBRAS_API_KEY`, `MELODIA_OLLAMA_URL`, `MELODIA_TARGET_LUFS`,
`MELODIA_STEMS_MODEL`, `MELODIA_CELERY_TASK_ALWAYS_EAGER`. All documented
inline in `.env.example`.

## Development

```bash
make test          # 11 tests: planner, synthesizer and end-to-end API (eager)
make dev-api       # API on :8000 with reload
cd frontend && npm run dev   # UI on :5173 with /api proxy
```

Verified in this release: **11/11 pytest green**, Vite build ok, HTTP E2E
(compose → poll → WAV download) ok, UI smoke-tested headless at 1280 px and
375 px.

## Roadmap

- DiffRhythm engine via the worker contract (fifth engine).
- Bidirectional Ableton MCP controllers (export a Live project).
- `style_tags` → Dexed-style FM presets and Surge XT patches via LMMS.
- Custom style LoRAs with ACE-Step (training via its API).
- Multi-user auth + S3 storage.

## License

Code: **MIT** ([LICENSE](LICENSE)). Third-party models keep their own licenses
— note: MusicGen weights are CC-BY-NC (non-commercial). Details in
[`docs/REPOS.md`](docs/REPOS.md).
