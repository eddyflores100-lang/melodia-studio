# MelodIA: operación y límites

## API publicada en Cloudflare

La web usa `https://melodia-api.eddyflores100.workers.dev/api/v1` por defecto.
Las rutas `/health`, `/genres`, `/engines` y `/plan` están desplegadas; `/plan`
usa Workers AI (Qwen 3.8) para título, género, tempo y tonalidad. El navegador
renderiza el WAV y lo guarda en IndexedDB. La API declara este reparto mediante
`storage: browser` y `mode: browser-render`; no finge disponer de una biblioteca
remota ni de generación cantada. Se limita a cinco planes por minuto por IP.
Los errores o límites del proveedor se muestran y permiten elegir explícitamente
el motor local. La configuración reproducible vive en `cloudflare/`.

El backend Python descrito abajo sigue siendo una alternativa para servidores
propios con colas, motores GPU y extras; no es el runtime del sitio Pages.

## Motor local

El motor del navegador sintetiza instrumentales con presets; no es un modelo
neuronal de voz ni interpreta una historia como un modelo generativo. Produce
WAV PCM estéreo de 44.1 kHz, hasta 120 segundos. La duración se recorta a lo
solicitado. El ajuste loudness local usa RMS aproximado, no LUFS EBU R128.
Voz, idioma, ánimo y posproducción avanzada se desactivan al elegir motor local.
El render corre en un Web Worker. IndexedDB guarda el audio tras componer;
si falta espacio o el navegador lo bloquea, aparece un aviso para descargarlo.
La biblioteca es por dispositivo y origen, sin sincronización en la nube.

## Backend privado

`docker compose up --build -d` publica el puerto solo en 127.0.0.1.
Para acceso remoto usa un proxy HTTPS y configura en `.env`:

```
MELODIA_API_USERNAME=melodia
MELODIA_API_PASSWORD=elige-una-contrasena-larga
MELODIA_CORS_ORIGINS=https://tu-frontend.example
```

La contraseña activa HTTP Basic en interfaz, documentación, API y descargas.
Abre primero el backend HTTPS e inicia sesión en el diálogo del navegador.
Para frontend separado, el navegador debe permitir credenciales de ese origen;
si las bloquea, sirve interfaz y API desde el mismo dominio (recomendado).
No pongas contraseñas en la URL. Las llamadas de scripts usan HTTP Basic.
Sin contraseña el modo local sigue abierto: no expongas ese servidor a Internet.
Esto protege una instalación privada compartida; no proporciona cuentas,
aislamiento por usuario, facturación ni cuotas para un SaaS público.

## Audio y posproducción

- Referencias: WAV PCM válido, hasta 50 MiB; no basta renombrar un MP3.
- Un motor remoto debe estar configurado para seleccionarlo. Configurado no
  significa que la GPU esté sana; los fallos de ejecución se muestran.
- Los workers deben servir su WAV desde el mismo origen de su URL configurada.
- Stems, mastering y MIDI necesitan dependencias opcionales y sus modelos.
  Las etapas sin resultados generan avisos; las insignias indican resultados
  existentes, no simplemente opciones solicitadas.
- MP3 y MIDI se obtienen del WAV masterizado cuando existe.
- YuE sigue siendo una integración experimental que necesita adaptar el comando
  a la versión de inferencia instalada. MusicGen requiere revisar su licencia
  antes de un uso comercial.

## Verificación

```
cd backend && python -m pytest -q
cd ../frontend && npm ci && npm test && npm run build && npm audit
```

Las pruebas cubren sintetizador, API, autenticación, validación de referencias,
errores de cola, contratos de posproducción simulados y persistencia IndexedDB.
No equivalen a una prueba de inferencia GPU real ni de calidad musical.
