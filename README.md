# ♪ MelodIA Studio

[![CI](https://github.com/eddyflores100-lang/melodia-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/eddyflores100-lang/melodia-studio/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-blue.svg)](https://www.python.org/)
[![Tests](https://img.shields.io/badge/tests-11%2F11%20passing-brightgreen.svg)](#arranque-r%C3%A1pido--quick-start)

**Estudio musical IA open source, estilo Suno — pero tuyo.**
Planificación de letras con LLM, multi-motor de audio (GPU remota o CPU
procedural) y post-producción completa: loudness, stems, mastering por
referencia y MIDI. Sin dependencias obligatorias de pago, sin GPU local
obligatoria, en un `docker compose up`.

> Derivado del estudio de tus repos: ACE-Step 1.5, YuE2, UVR,
> Basic Pitch, Matchering, MusicGen, Surge XT, Dexed, VCV Rack, LMMS y
> Ableton MCP → ver [`docs/REPOS.md`](docs/REPOS.md) para qué adopta cada uno.

> 🎨 **UI v1.3 — tema "DSP Studio" de Google Stitch**: conectamos el MCP oficial
> de Stitch (`stitch.googleapis.com/mcp`) al proyecto del usuario
> *"MelodIA Music Generator"* y aplicamos su sistema de diseño: negro `#131315`,
> acento ámbar `#f59e0b`, violeta/cian secundarios, tipografías **Plus Jakarta
> Sans** + **JetBrains Mono**, labels técnicos con separador `//`, strip de
> estado de motores, segmented Simple/Custom, waveform en el reproductor y
> **portadas de álbum reales generadas con IA** (`public/covers`). Diseños
> fuente (10 pantallas HTML): [`docs/design_stitch/`](docs/design_stitch/) ·
> Capturas: [Crear](docs/img/ui_create.png) ·
> [Biblioteca](docs/img/ui_library.png) ·
> Roadmap público: [`docs/ROADMAP.md`](docs/ROADMAP.md).
>
> 🔊 **Ejemplos audibles** (pipeline completo real: planificador offline →
> demo-synth NumPy → loudness −14 LUFS → MP3, generados el 01/12/2026):
> [lofi](docs/audio/ejemplo_lofi.mp3) ·
> [cumbia](docs/audio/ejemplo_cumbia.mp3) ·
> [synthwave](docs/audio/ejemplo_synthwave.mp3)
>
> 🌐 **Frontend estático (GitHub Pages) + backend real**: el frontend publicado
> es un cliente real del backend. Sin backend muestra un estado honesto de
> "sin conexión"; para componer de verdad, arranca el backend
> (`docker compose up`) y conéctalo desde el panel **Backend API** de la barra
> lateral (o abriendo la página con `?api=http://localhost:8000`). El backend
> ya permite CORS desde cualquier origen. Bundle listo para subir en
> [`pages_bundle/`](../pages_bundle/) — ver [`LEEME-DEPLOY.md`](../pages_bundle/LEEME-DEPLOY.md).

---

## Qué hace / Highlights

- **Compositor con cerebro híbrido**: un LLM (Groq → Cerebras → Ollama →
  plantillas offline deterministas) convierte tu idea en un `SongPlan`
  estructurado: título, letra con `[Verse]/[Chorus]`, tags técnicos, BPM,
  tonalidad, secciones.
- **Multi-motor plug-and-play**:
  | Motor | Dónde corre | Qué necesitas |
  | --- | --- | --- |
  | `demo-synth` | CPU (incluido) | nada — compone batería, bajo, acordes y melodía con NumPy |
  | `ace-step` | GPU remota (API oficial ACE-Step 1.5) | `MELODIA_ACE_STEP_URL` |
  | `yue` | GPU remota (contrato MelodIA) | `MELODIA_YUE_URL` + worker |
  | `musicgen` | GPU remota (contrato MelodIA) | `MELODIA_MUSICGEN_URL` + worker |
- **Post-producción de estudio** (opcional, auto-detectada): normalización a
  **-14 LUFS**, separación de **stems**, **mastering por referencia**
  (Matchering), exportación **MIDI** (Basic Pitch) y **MP3** (ffmpeg).
- **UI de estudio (v1.2, fiel a Suno)**: negro plano monocromático, rail lateral
  con iconos de línea (barra inferior en móvil), caja de prompt central con
  chips y ajustes avanzados colapsables, pipeline en vivo por etapas,
  biblioteca con **portadas de álbum reales generadas con IA**, acciones al
  hover, reproductor delgado con seek, responsive y **bilingüe ES/EN**.
- **MCP incluido**: Claude puede componer y consultar el studio
  ([`mcp/README.md`](mcp/README.md)), al estilo del Ableton MCP.

## Arranque rápido / Quick start

### 1. Todo en Docker (recomendado)

```bash
cp .env.example .env         # opcional: claves LLM o URL de GPU
docker compose up --build -d
# → http://localhost:8000
```

Servicios: `api` (FastAPI + UI), `worker` (Celery, cola `audio`), `redis`
(broker), `ollama` opcional para LLM local.

### 2. Demo sin Docker, sin Redis, sin GPU (eager mode)

```bash
make install-backend && make install-frontend   # o pip/npm a mano
make demo
# → http://localhost:8000 — las tareas corren in-process
```

Con `.env` vacío: letras por plantillas offline y audio por `demo-synth`.
Es la ruta "funciona ya": prompt → canción WAV real en segundos.

### 3. Conectar una GPU (ACE-Step, YuE2, MusicGen)

Guía paso a paso en [`docs/DEPLOY_GPU.md`](docs/DEPLOY_GPU.md) (RunPod /
Vast.ai) y workers listos en [`worker_examples/`](worker_examples/).

## Arquitectura en 15 segundos

```text
prompt → FastAPI → Redis/Celery → [ LLM planner (fallback chain)
                                   → engine.render() (demo-synth | ACE-Step | YuE | MusicGen)
                                   → loudness → stems → mastering → MIDI → mp3 ]
       → SQLite (fuente de verdad) ← polling UI 1.5 s → reproductor/biblioteca
```

Detalles y justificación de cada decisión:
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Referencia de endpoints:
[`docs/API.md`](docs/API.md).

## Post-producción: qué activa cada extra

| Extra | Librería | Se salta si… |
| --- | --- | --- |
| Loudness -14 LUFS | pyloudnorm (o fallback RMS en stdlib) | nunca |
| Stems | audio-separator + torch | no instalada |
| Mastering por referencia | matchering + upload | no instalada / sin referencia |
| MIDI | basic-pitch + tensorflow | no instalada |
| MP3 | ffmpeg | no está en PATH |

Instala todo lo pro con: `pip install -r backend/requirements-extras.txt`.

## Configuración (todo opcional)

`cp .env.example .env` — variables principales: `MELODIA_ACE_STEP_URL`,
`MELODIA_YUE_URL`, `MELODIA_MUSICGEN_URL`, `MELODIA_GROQ_API_KEY`,
`MELODIA_CEREBRAS_API_KEY`, `MELODIA_OLLAMA_URL`, `MELODIA_TARGET_LUFS`,
`MELODIA_STEMS_MODEL`, `MELODIA_CELERY_TASK_ALWAYS_EAGER`. Documentadas con
comentarios dentro del propio `.env.example`.

## Desarrollo

```bash
make test          # 11 tests: planner, sintetizador y API end-to-end (eager)
make dev-api       # API en :8000 con reload
cd frontend && npm run dev   # UI en :5173 con proxy /api
```

Estado verificado en este release: **11/11 pytest verde**, build Vite ok,
E2E HTTP (compose → poll → descarga WAV) ok, UI probada en headless
(desktop 1280px y móvil 375px).

## Roadmap

- Motor DiffRhythm vía contrato de worker (quinto motor).
- Controladores Ableton MCP bidireccionales (exportar proyecto Live).
- `style_tags` → presets FM estilo Dexed y patches Surge XT vía LMMS.
- LoRA de estilo personalizado con ACE-Step (entrenamiento por API).
- Autenticación multi-usuario + S3.

## Licencias

Código: **MIT** ([LICENSE](LICENSE)). Los modelos terceros conservan la suya
— ojo: los pesos de MusicGen son CC-BY-NC (no comercial). Detalle en
[`docs/REPOS.md`](docs/REPOS.md).
