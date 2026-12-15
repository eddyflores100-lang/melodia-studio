# ♪ MelodIA Studio

**Graba, edita y exporta una sesión multipista desde el navegador.**

[Abre el estudio](https://eddyflores100-lang.github.io/melodia-studio/) y prueba el flujo completo con audio propio: importa un clip, duplica el fragmento en otra pista, ajusta el panorama y exporta tus stems en un ZIP. La edición y exportación no requieren configurar un generador de IA; la voz cantada tiene sus propios requisitos de proveedor y cuota.

Si MelodIA encaja en tu flujo de audio, puedes guardar el proyecto con una estrella o [contarnos qué falla al reproducir tu sesión](https://github.com/eddyflores100-lang/melodia-studio/issues).

[![CI](https://github.com/eddyflores100-lang/melodia-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/eddyflores100-lang/melodia-studio/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-blue.svg)](https://www.python.org/)
[![Tests](https://img.shields.io/badge/tests-25%20backend%20%2B%2043%20frontend-brightgreen.svg)](#arranque-r%C3%A1pido--quick-start)

**[Abrir MelodIA Studio 4.0 · Consola multipista](https://eddyflores100-lang.github.io/melodia-studio/)**

La aplicación abre directamente en **Consola**. Importa un archivo de audio, graba una toma con el micrófono o usa **Biblioteca → Abrir en consola**. La sesión inicial contiene tres pistas de audio y un teclado MIDI vacíos.

- **Arreglo:** mueve, corta, recorta y duplica clips; ajusta fundidos y recupera cambios con deshacer/rehacer.
- **Mezclador:** volumen, panorama, solo, silencio, EQ de cuatro bandas, envíos de reverberación y delay, medidores estéreo, compresor de canal y compresor master.
- **Piano roll:** escribe notas, cambia su duración e intensidad, cuantiza, transpón y descarga MIDI. Inserta progresiones de acordes o arpegios y edita sus velocidades.
- **Exportación:** mezcla, pista seleccionada o paquete ZIP de stems alineados. Exporta WAV de 16/24 bits o flotante de 32 bits a 44,1, 48, 88,2 o 96 kHz. La normalización opcional mide el pico de la mezcla.
- **Proyectos:** guardado local en este navegador. Desde Archivo puedes descargar una sesión `.melodia` con el audio y abrirla en otro dispositivo. Hasta 16 pistas y 10 minutos; los formatos de importación dependen del decodificador del navegador.

[Estudio DAW](https://eddyflores100-lang.github.io/melodia-studio/#studio) · [Crear Pro](https://eddyflores100-lang.github.io/melodia-studio/#create-pro) · [MIDI](https://eddyflores100-lang.github.io/melodia-studio/#piano) · [Biblioteca](https://eddyflores100-lang.github.io/melodia-studio/#library) · [Now Playing](https://eddyflores100-lang.github.io/melodia-studio/#mixer) · [Master](https://eddyflores100-lang.github.io/melodia-studio/#master) · [Diez diseños originales](https://eddyflores100-lang.github.io/melodia-studio/#designs).

**Crear con IA** está disponible en el generador del DAW y en su propia estación. La consola y la exportación funcionan sin cuenta de generación.
El modo **Canción con voz** permite conectar Hugging Face/ACE-Step con tu token
y cuota ZeroGPU; MiniMax vía fal.ai es una alternativa opcional que usa saldo.
La credencial solo vive durante la sesión: no se guarda en el navegador,
la biblioteca, el repositorio ni los logs de aplicación. Las tareas enviadas
se conservan y se pueden retomar sin enviar otra generación. No se cambia
una petición vocal a un instrumental ni a un proveedor de pago automáticamente.

En **Canción con voz → Conectar mi Hugging Face**, el propio estudio abre
un cuadro protegido para el token y verifica la cuenta antes de crear.
La idea, la letra, el proveedor y la conexión se conservan al pasar a Biblioteca
y volver, o al alternar entre voz e instrumental. Las tareas siguen esperando
su resultado al navegar; solo recargar o cerrar la aplicación descarta la credencial.
Si una respuesta de envío es ilegible o no confirma el identificador, se exige
revisar el historial antes de reenviar para evitar duplicados.

**Verificación vocal:** contratos y errores probados; el intento público real
fue rechazado por cuota ZeroGPU (180 s solicitados, 152 s disponibles).
Todavía no se ha verificado audio cantado desde una cuenta autenticada.
Las pruebas de interfaz usan respuestas simuladas para comprobar navegación,
validación de credenciales, errores y conservación de tareas; no consumen GPU.

**Versión publicada: API conectada automáticamente en Cloudflare Workers.**
El botón Crear obtiene un plan musical de Cloudflare AI y lo convierte en audio
instrumental en el navegador. No exige Docker ni una URL manual. Los ajustes
antiguos `/api/v1` de GitHub Pages se migran automáticamente. El audio se guarda
en este dispositivo. **La voz cantada requiere autenticar tu proveedor y disponer de cuota o saldo**. Véase [operación](docs/OPERATIONS.md).

**Motores opcionales del backend instalable.**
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
> 🌐 **Modo navegador y backend**: el motor local genera instrumentales WAV
> sin servidor, guarda las canciones en IndexedDB y compone en un Web Worker
> para mantener la interfaz disponible. Los datos pertenecen a ese navegador;
> borrar los datos del sitio también borra la biblioteca. Descarga tus audios.
> Para voz generativa y posproducción avanzada, conecta un backend con el motor
> y las dependencias correspondientes. Si el backend falla, la interfaz ofrece
> cambiar al motor local sin sustituir automáticamente una petición remota.
> Consulta [operación y seguridad](docs/OPERATIONS.md).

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
make test          # Backend tests: planner, sintetizador y API end-to-end (eager)
make dev-api       # API en :8000 con reload
cd frontend && npm run dev   # UI en :5173 con proxy /api
```

Estado verificado en esta revisión: **25 pruebas de backend y 26 de frontend**,
compilación Vite correcta y `npm audit` sin vulnerabilidades reportadas.
Los adaptadores GPU y los extras se probaron mediante contratos simulados;
la inferencia GPU real y la prueba visual completa siguen pendientes.
La ejecución visual local no estuvo disponible por falta del navegador.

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
