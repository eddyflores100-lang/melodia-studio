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

## Canciones con voz y credenciales por sesión

El botón **Canción con voz** abre dos integraciones. ACE-Step usa el Space
oficial `ACE-Music/Ace-Step-v1.5` y un token de Hugging Face del propio usuario.
MiniMax usa el endpoint `fal-ai/minimax-music/v2.6` de fal.ai y su propia API key;
esta opción consume saldo y nunca se selecciona como sustitución automática.

Las credenciales se introducen en un campo de contraseña, se mantienen solo en
memoria y se envían por HTTPS a la API del estudio, que las reenvía únicamente
al proveedor elegido. No se escriben en IndexedDB, localStorage, URLs, respuestas
ni logs de la aplicación. Al cambiar de proveedor o salir del compositor hay
que volver a introducirlas. No pegues credenciales en conversaciones o commits.

`POST /api/v1/vocal-account` verifica el token con Hugging Face y muestra la
cuota si el token ya permite consultarla; no exige ampliar permisos de facturación.
`POST /api/v1/vocal-jobs` planifica una letra original (o preserva exactamente
la letra aportada) y envía una sola tarea. Su identificador y sus metadatos se
guardan sin la credencial. `GET /api/v1/vocal-jobs/{engine}/{id}` consulta esa
tarea, mediante SSE para ACE-Step y polling para fal.ai. **Retomar resultado**
solo vuelve a consultarla; no envía otra generación. Un timeout del envío se
marca como resultado desconocido, sin reintento automático, y pide revisar el
historial antes de permitir un nuevo envío. Cerrar la espera conserva la tarea;
no cancela ni reembolsa el trabajo del proveedor.

El audio devuelto se valida contra el origen del proveedor, se descarga sin
la credencial y se conserva en la biblioteca del navegador. Una tarea sin
archivo de audio no se declara completada. La duración de MiniMax depende
de la letra y se mide sobre el archivo entregado; no se promete una duración
exacta que el modelo no permite solicitar.

ZeroGPU tiene cuotas de uso. La prueba pública de esta revisión fue rechazada
porque el Space exigía reservar 180 s de GPU y quedaban 152 s. El acceso anónimo
no es un servicio ilimitado; esta revisión no demuestra una generación cantada
correcta con una cuenta autenticada. No hay compra de créditos, cambio de cuenta,
rotación de IP ni reintentos para eludir la cuota.

Fuentes de los contratos: [Hugging Face Spaces API](https://huggingface.co/docs/hub/spaces-api-endpoints),
[Space oficial de ACE-Step](https://huggingface.co/spaces/ACE-Music/Ace-Step-v1.5),
[MiniMax Music 2.6](https://fal.ai/models/fal-ai/minimax-music/v2.6/api).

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
