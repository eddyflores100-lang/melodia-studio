# Roadmap — MelodIA Studio

> Estado al 01/12/2026. Este plan responde punto por punto a las debilidades y
> unknowns identificados en el *Informe de revisión y análisis competitivo*
> (ver `docs/`, diciembre 2026). Cada ítem indica **qué, por qué y cómo se
> verifica**. Orden por impacto sobre el posicionamiento: nicho abierto,
> auto-alojado, gratuito y agéntico.

## Debilidad 1 — Calidad de audio "de frontera"

Los modelos propietarios (Suno, Udio, ElevenLabs) lideran en calidad
perceptual por inversión a escala. No la igualamos por decreto: se acredita
con evidencia.

- **P0 (2 semanas) — Ejemplos audibles. ✅ HECHO (01/12/2026).** 3 MP3 generados
  por el pipeline completo (demo-synth CPU: lofi, cumbia, synthwave) enlazados
  desde el README (`docs/audio/ejemplo_*.mp3`); verificados end-to-end en
  navegador: compose desde la UI → pipeline 100% → reproducción real del WAV
  servido por el backend. *Pendiente adjuntarlos a la release cuando exista el
  repo público.*
- **P1 (1 mes) — Mini-benchmark objetivo propio** en `docs/benchmarks.md`:
  loudness alcanzado vs objetivo -14 LUFS, tiempo por canción por motor,
  tasa de éxito de la cadena LLM con/sin claves. *(resuelve parcialmente U3).*
- **P2 (trimestre) — Prueba ABX con ≥10 oyentes** sobre 3 géneros,
  MelodIA/ACE-Step 1.5 frente a resultados comerciales públicos.
  *(resuelve U3; protocolo en `docs/benchmarks.md`).*
- **P2 — Subir la potencia del motor:** ACE-Step 1.5 existe en niveles XL
  (4B, ≥12 GB VRAM con offload) y admite LoRA con 8 canciones/hora en una
  3090: fine-tuning por género documentado como receta. El registro
  multi-motor permite adoptar el siguiente modelo abierto que aparezca sin
  reescribir nada — esa es nuestra apuesta estructural para cerrar la brecha
  de calidad.

## Debilidad 2 — Las voces requieren GPU remota

`demo-synth` es instrumental por diseño (CPU/NumPy). Las voces llegan de
motores GPU (ACE-Step, YuE2, MusicGen).

- **P0 (1 semana) — Guía de voz con GPU por hora:** presets `.env` para
  ACE-Step 1.5 en proveedores de alquiler (p. ej. RunPod/Vast.ai), con coste
  estimado por canción y paso a paso del worker de referencia.
  *Verificación: `docs/gpu-voice.md` + prueba reproducida.*
- **P1 — Caché de modelos y profiles de VRAM** (el modelo 2B de ACE-Step 1.5
  corre con <4 GB; documentar el escalado por niveles de VRAM).
- **P2 — Vigilar voces ligeras CPU:** si aparece un modelo vocal viable en
  CPU/MPS, se integra como nuevo motor vía registro. *(plan, no promesa).*

## Debilidad 3 — Adopción 0 (estrellas/contribuidores)

- **P0 (esta semana) — Repo presentable:** nuevo diseño de UI (v1.1) ya
  compilado y servido por el backend; GIF/capturas en README; badges
  (CI, licencia, versión).
- **P1 (2-4 semanas) — Distribución sin fricción:** la imagen Docker se
  publica en GHCR por CI (`docker run` a un solo comando) y una demo
  desplegada (HF Spaces o similar) para probar sin instalar.
- **P1 — Ciclo comunitario:** `CONTRIBUTING.md`, plantillas de issue,
  etiqueta `good first issue`, roadmap público (este documento).
  *(mitiga el bus factor 1).*
- **P1 — Difusión dirigida:** "Show HN", r/SelfHosted, r/LocalLLaMA y foros
  de música + IA, con el ángulo honesto: "el único estudio completo que corre
  sin GPU y sin suscripción" (respaldado por la matriz del informe).

## Debilidad 4 — Bus factor 1

Cubierto por las medidas de comunidad anteriores + documentar decisiones
arquitectónicas en `docs/` (ya iniciado con `REPOS.md`) y CI verde como
red de seguridad. Meta: **≥2 contribuidores con PRs aceptados en 90 días**.

## Unknowns del informe → acciones

| ID | Unknown | Acción | Plazo |
|----|---------|--------|-------|
| U1 | Precio oficial Suno Pro (8 vs 10 USD/mes) | ✅ **RESUELTO (01/12/2026)** — `suno.com/pricing` renderizado con navegador real: Free $0; **Pro $10/mes (mensual) o $8/mes anual ($96/año)**; Premier $30/mes ($24/mes anual). Promo Black Friday al 01/12/2026: Pro anual $5.60/mes ($67.20 primer año). La cifra "8" era el plan anual; "10" el mensual — ambos oficiales. Re-verificado 02/12/2026 con búsqueda indexada: el snippet de `suno.com/pricing` confirma "Free $0/month, free forever" y `help.suno.com` (23/11/2026) confirma que ahora hay **CUATRO planes (Free, Pro, Premier, Platinum)** — tier Platinum nuevo no presente en la matriz original; terceros corroboran Pro $10 mensual / $8-mes anual. Fuentes: suno.com/pricing, help.suno.com/en/articles/2410049, rareconnections.io/suno-pricing. | hecho |
| U2 | `boppy.me` devolvió HTTP 403 | Reintento 01/12/2026: 403 en curl **y** en navegador real — bloqueo de Cloudflare a nivel red contra IPs de datacenter ("Sorry, you have been blocked"). Requeriría IP residencial o contacto con el autor; no es bloqueante para la matriz. Verificación indirecta 02/12/2026 vía índice de búsqueda: el propio blog de boppy.me declara que "Boppy runs ACE-Step free with ads — web sin cuenta ni tarjeta (verificado 23/10/2026), apps iOS/Android, 26 idiomas", y su página `/ai-model` confirma que todas sus canciones se generan con ACE-Step 1.5 (uso comercial permitido). Dato nuevo relevante: el repo oficial `ace-step/ACE-Step-1.5` afirma "100% free, no GPU required" (soporta CPU además de CUDA/MPS/ROCm/Intel XPU) → las **voces también son alcanzables sin GPU de alquiler**, solo más lentas; el preset P0 de GPU por hora queda como acelerador opcional. Fuentes: boppy.me/blog/best-open-source-ai-music-models, boppy.me/ai-model, github.com/ace-step/ACE-Step-1.5. | parcialmente resuelto |
| U3 | Calidad perceptual no medida | Benchmark objetivo → luego ABX | 1-3 meses |
| U4 | `s/e` ≠ ausencia de función | Revisar changelogs de Suno/Udio/ElevenLabs antes de publicar la matriz fuera | continuo |
| U5 | Origen de datos de entrenamiento de ACE-Step 1.5 / YuE2 | Auditar dataset cards y LICENSE de ambos repos antes de uso comercial serio | 1 mes |

## Métricas de éxito (90 días)

1. ≥3 ejemplos audibles en el README y release v1.1 publicada.
2. Imagen Docker en GHCR + demo en vivo accesible.
3. `docs/benchmarks.md` con cifras propias (loudness, tiempo/canción, éxito LLM).
4. ≥2 contribuidores externos con PRs aceptados.
5. ≥100 estrellas (proxy de adopción, no objetivo en sí mismo).
