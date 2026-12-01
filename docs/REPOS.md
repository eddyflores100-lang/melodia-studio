# Estudio de repositorios — qué adoptamos y por qué

Análisis de los 10 repos que planteaste (más los que añadimos al estudio) y
cómo se materializa cada uno dentro de MelodIA. / Analysis of the 10 repos you
proposed (plus the ones we added) and how each one lands inside MelodIA.

## 1. Tus 10 repos originales / Your original 10 repos

| # | Repo | Qué es / What it is | Cómo entra en MelodIA / How it lands |
| --- | --- | --- | --- |
| 01 | **Ableton MCP** | Puente MCP para controlar Ableton Live con Claude | Inspiró `mcp/server.py`: el studio entero es controlable desde Claude vía herramientas MCP (`compose_song`, `get_track`, `list_tracks`) |
| 02 | **ACE-Step 1.5** (`ace-step/ACE-Step-1.5`) | Modelo fundacional de música, MIT, <4 GB VRAM, API oficial | **Motor estrella**: adaptador nativo `app/engines/ace_step.py` contra la API async oficial (`/release_task` → `/query_result` → `/v1/audio`), verificado contra su `docs/en/API.md` |
| 03 | **YuE2** (`multimodal-art-projection/YuE`, Apache-2.0, ~13.8k★) | Letra → canción completa con voz, symbolic planning | Motor remoto vía contrato uniforme + `worker_examples/yue_worker.py` |
| 04 | **Ultimate Vocal Remover** | Separación de fuentes con redes neuronales | En el pipeline como **stems** vía `audio-separator` (familia Demucs/MDX), opcional y auto-detectado |
| 05 | **Basic Pitch** (Spotify) | Audio → MIDI (Apache-2.0) | **Exportación MIDI** en el pipeline (`basic_pitch.inference.predict_and_save`), opcional |
| 06 | **Matchering** | Mastering por referencia (RMS/FR/peak) | **Mastering** en el pipeline: `mg.process(target, reference, result)` con referencia subida por el usuario |
| 07 | **Surge XT** | Sinte híbrido GPL-3 | Filosofía adoptada en `demo_synth.py` (osciladores saw/square/triangle + envolventes ADSR). Ruta de integración: VST3 dentro de LMMS para producción manual |
| 08 | **Dexed** | Emulación Yamaha DX7 | Complemento de producción manual (VST en LMMS); los presets FM clásicos quedan en el roadmap de `style_tags` |
| 09 | **VCV Rack** | Modular Eurorack virtual | Referente conceptual del diseño modular de motores (`engines/base.py`: registro + contratos). Integración: exportar stems desde MelodIA y samplear en Rack |
| 10 | **LMMS** | DAW open source | DAW recomendado para el flujo post-MelodIA: descargas stems + MIDI y arreglas en LMMS con Surge XT/Dexed |

## 2. Repos añadidos al estudio / Repos we added

| Repo | Rol en MelodIA | Nota |
| --- | --- | --- |
| **AudioCraft / MusicGen** (`facebookresearch/audiocraft`) | Motor instrumental | Código MIT; los pesos MusicGen son **CC-BY-NC 4.0** (no comercial). Worker de referencia incluido |
| **Stable Audio Open** (stabilityai) | Alternativa instrumental, samples/loops | Revisar su licencia comunitaria antes de uso comercial |
| **DiffRhythm** | Alternativa de canción completa por difusión (rápida) | Candidato natural como quinto motor; el contrato de worker ya lo soporta |
| **python-audio-separator** (nomadkaraoke) | Separación de stems sin GUI | Mejor ergonomía Python que la GUI de UVR; mismo motor por debajo |
| **Demucs** (adobe-research) | Motor de separación | `htdemucs` por defecto, configurable con `MELODIA_STEMS_MODEL` |
| **pyloudnorm** | Loudness EBU R128 real | Fallback RMS implementado en stdlib si no está instalado |
| **FastAPI + Celery + Redis** | API y cola de render | Patrón demostrado en tu borrador original, endurecido (WAL, eager mode, stages en DB) |
| **Groq / Cerebras / Ollama** | LLM planner (letra + tags) | Cadena híbrida con fallback offline determinista |
| **transformers** | Ejecución de MusicGen sin AudioCraft completo | Menos dependencias en el worker GPU |

## 3. Los descartados (con motivo) / Skipped ones (with reasons)

| Candidato | Motivo del descarte |
| --- | --- |
| Spleeter | Deprecado por Adobe/Demucs en calidad y mantenimiento |
| Bark / Tortoise TTS | No generan canción estructurada; YuE2/ACE-Step los superan en este nicho |
| Riffusion (original) | Superseded; la versión actual cambió de rumbo comercial |
| Jukebox (OpenAI) | Coste computacional desproporcionado para hardware de consumo |
| MusicLM | Sin pesos públicos |

## 4. Cómo elegir motor / Choosing an engine

| Necesitas | Motor recomendado | Requisito |
| --- | --- | --- |
| Probar todo hoy, sin nada instalado | `demo-synth` | Solo CPU (viene de fábrica) |
| Canciones con voz comercial-grade | `ace-step` | GPU ≥ 8 GB (≤4 GB VRAM con offload) + API server |
| Máxima fidelidad vocal, interpretación | `yue` | GPU ~24 GB + worker |
| Instrumentales / beds rápidos | `musicgen` | GPU ≥ 4 GB + worker |
| Stems limpios | post `want_stems` | `pip install audio-separator` (torch) |
| Mastering tipo referencia | post `want_mastering` | `pip install matchering` + subir referencia |
| Partitura / MIDI editable | post `want_midi` | `pip install basic-pitch` (TF) |

## 5. Licencias — aviso honesto

- Código MelodIA: **MIT** (LICENSE).
- ACE-Step: MIT. YuE2: Apache-2.0. Basic Pitch: Apache-2.0.
- **MusicGen weights: CC-BY-NC 4.0 → no comercial.**
- Surge XT / Dexed / VCV Rack / LMMS: GPL (no se enlazan desde MelodIA, solo se
  recomiendan como herramientas separadas, lo que evita problemas de licencia).
- Matchering, audio-separator: revisa la licencia vigente en su repo antes de
  uso comercial. Esta tabla es orientativa, no asesoría legal.
