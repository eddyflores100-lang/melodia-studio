# Arquitectura de MelodIA Studio

*(English summary at the end.)*

## 1. Principio de diseño

El objetivo es un clon de Suno **despliegable en cualquier parte**: desde un
portátil sin GPU hasta un clúster con motores remotos. La regla que gobierna
todo el diseño es:

> **El pipeline nunca se bloquea por un componente externo.** Cada pieza
> (LLM, motor de audio, post-producción) tiene un fallback y un motivo de
> "salto" explícito.

## 2. Vista por capas

```mermaid
flowchart LR
    U[Usuario / Claude MCP] --> API[FastAPI :8000]
    API --> DB[(SQLite WAL)]
    API --> Q[Redis]
    Q --> W[Celery worker]
    W --> P{Pipeline}
    P --> L[LLM planner<br/>Groq → Cerebras → Ollama → offline]
    P --> E[Motor de audio]
    E --> D[demo-synth CPU]
    E --> A[ACE-Step 1.5 API]
    E --> Y[YuE worker]
    E --> M[MusicGen worker]
    P --> PP[Post-producción<br/>loudness · stems · mastering · MIDI · MP3]
    PP --> S[FS: data/tracks · stems · midi]
    API -.-> UI[React dist servido en /]
```

## 3. Ciclo de vida de una canción

1. **`POST /api/v1/compose`** valida el pedido (motor, referencia de
   mastering si aplica), crea la fila `Track` en SQLite y encola la tarea
   Celery (`queue=audio`). Responde en milisegundos.
2. **Planning**: el orquestador LLM (`app/llm/orchestrator.py`) intenta la
   cadena `groq → cerebras → ollama → offline`. El plan offline
   (`app/llm/offline.py`) es determinista (semilla = CRC32 del prompt) y
   repara cualquier campo vacío del LLM (`SongPlan.merged_with`).
3. **Rendering**: `resolve_engine()` elige el motor. El `demo-synth` compone
   en CPU con NumPy (batería programada, bajo, pads, melodía pentatónica,
   arpegios con eco); los motores remotos hablan la API oficial de ACE-Step o
   el contrato de worker uniforme.
4. **Post-producción** (opcional por pedido): loudness -14 LUFS (pyloudnorm o
   fallback RMS), stems (audio-separator), mastering por referencia
   (Matchering), MIDI (Basic Pitch), MP3 (ffmpeg). Cada paso registra su
   motivo si se salta.
5. **Consulta**: `GET /api/v1/tracks/{id}` lee SQLite (fuente de verdad) y la
   UI hace polling cada 1.5 s mostrando el `stage` exacto.

## 4. Decisiones y por qué

| Decisión | Razón |
| --- | --- |
| **SQLite en WAL** en vez de Postgres por defecto | Cero servicios extra; API y worker comparten el archivo sin bloqueos. Migrar = `MELODIA_DATABASE_URL` |
| **Progreso en DB, no solo en Celery** | El estado sobrevive a reinicios del broker y lo lee cualquiera |
| **Eager mode** (`MELODIA_CELERY_TASK_ALWAYS_EAGER=true`) | Demos y tests sin Redis; el backend de resultados pasa a memoria (`cache+memory://`) |
| **Contrato uniforme de worker** para YuE/MusicGen | Cualquier GPU host se integra en ~50 líneas; ACE-Step usa su API nativa |
| **demo-synth procedural** | Garantiza que "sin GPU" != "sin música"; también sirve de oracle determinista para los tests |
| **Extras opcionales** (torch/TF) | Instalar audio-separator o basic-pitch es caro; se auto-detectan y se saltan con motivo |
| **Letra propia del usuario gana** | Si `lyrics` viene en el request, ni el LLM ni las plantillas la pisan |
| **Secciones adaptativas** | `sections_for()` reduce plantilla según compases totales para no pasar de la duración pedida |

## 5. Contratos clave

**SongPlan** (JSON que viaja del planner a los motores): `title`, `lyrics`
(con `[Verse]`/`[Chorus]`), `style_tags[]`, `bpm`, `key`, `mood`, `energy`,
`genre_id`, `instruments[]`, `sections[{name, bars}]`, `language`, `planner`,
`seed`.

**Motor** (`engines/base.py`): `available(settings) -> (bool, detail)` +
`render(plan, out_path, settings, on_progress) -> RenderResult`. Registro por
id; `auto` = primer remoto configurado, si no `demo-synth`.

**Worker remoto**: `POST /generate` → `{job_id}`; `GET /jobs/{id}` →
`{status, audio_url}`; descarga WAV.

## 6. Escalar y endurecer

- **Más throughput GPU**: varias réplicas del worker + `worker_concurrency`;
  o prefork de ACE-Step con `batch_size`.
- **Multi-usuario**: Postgres, almacenamiento S3 (`audio_relpath` ya es
  relativo), auth JWT antes de `/compose`, rate limit por API key.
- **Calidad del synth**: el demo-synth es honesto — es una demo musical, no
  un sustituto de los modelos neuronales; su valor es la continuidad del
  pipeline y los tests deterministas.

---

### English summary

MelodIA is a modular Suno-style studio: FastAPI + SQLite(WAL) + Celery/Redis
queue + pluggable audio engines. The pipeline (plan → render → loudness →
stems → mastering → MIDI → encode) never blocks on external services: the LLM
planner falls back from Groq/Cerebras/Ollama to deterministic offline
templates, and the audio falls back from remote GPU engines (ACE-Step 1.5
official API, YuE/MusicGen worker contract) to a NumPy procedural composer.
Progress lives in SQLite so the UI polls truth, not broker state. Heavy
post-production libs are optional and auto-detected.

### Plugins de cómputo en la consola publicada

Crear usa por defecto GPU remota en la edición pública. El panel **Plugins / GPU**
muestra las APIs, las cuentas de esta sesión y los trabajos. Antes de enviar una
tarea, el cliente consulta las firmas de las APIs Gradio oficiales de ACE-Step
y MusicGen. Los dos adaptadores ACE-Step admiten audio instrumental o voz.
La versión anterior necesita letra para voz. MusicGen produce bocetos breves.
Al conectar una cuenta se consulta su inventario de hasta 100 Spaces públicos
Gradio y se comprueban los contratos de los candidatos musicales antes de usar
los endpoints oficiales. El usuario elige una cuenta o acceso público para cada envío.
Los tokens quedan en memoria. El modo automático no llama a fal.ai.

Cada trabajo registra en IndexedDB el intento de envío y después el identificador
devuelto por el proveedor. La interfaz vuelve a quedar disponible al aceptarse.
La GPU trabaja en el proveedor. Al reabrir el estudio se recuperan los trabajos
públicos y, tras reconectar la cuenta correspondiente, sus trabajos autenticados.
La descarga y el guardado del audio requieren el navegador abierto y un resultado
aún disponible en el proveedor. Ante una respuesta de envío ambigua se conserva
el intento sin repetirlo. Las cuotas y la retención de los resultados las controla
cada proveedor. Un fallo de GPU se muestra en la cola sin generar audio de reemplazo.
