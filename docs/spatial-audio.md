# Canales de instrumento y escucha espacial

Cada parte del ensamble dispone de una pista con su propia entrada, EQ,
compresión, nivel y medidor. Dos instrumentos que comparten un banco o un
nombre de rol se separan en pistas distintas; los cinco sonidos del banco
de percusión también se separan.

En la escucha estéreo, cada pista conserva su panorama en el sonido directo,
las primeras reflexiones y la reverberación. La sala y el eco pertenecen a
cada pista. Cambiar panorama o distancia actualiza el grafo activo; no vuelve
a disparar el ataque de las notas.

Las grabaciones usan ataques según la familia instrumental, respuesta de
brillo a la intensidad y releases distintos para cuerdas, vientos e
instrumentos golpeados. Una nota termina con su resonancia dentro de la
cola de exportación. Las pausas y los límites de bucle siguen siendo
respetados. La interpretación conserva la semilla y añade pequeñas
variaciones de tiempo, duración e intensidad.

## Salidas y exportaciones

- **Monitor estéreo:** mezcla espacial de las pistas para los dos canales
  disponibles en un teléfono, auriculares o interfaz estéreo.
- **OUT N:** salida física mono directa, después del EQ y nivel de pista.
  La ganancia master también controla estas salidas. Los efectos espaciales
  pertenecen al monitor; no se suman a otras salidas físicas.
- **WAV multicanal:** un canal mono por pista, con EQ y nivel, respetando
  solo y silencio. Se exporta antes del master y de los efectos espaciales.
- **WAV 5.1:** frontal izquierdo, frontal derecho, centro, subgrave, lateral
  izquierdo y lateral derecho. Panorama y distancia distribuyen cada pista.
- **Stems ZIP:** un WAV estéreo por pista, con sus propios efectos,
  alineado desde el principio y sin procesamiento del bus master.

Una interfaz con dos salidas físicas no proporciona ocho altavoces
independientes. Las pistas siguen siendo independientes dentro de la sesión
y pueden exportarse por separado. El WAV 5.1 requiere reproducción compatible.

Los archivos previamente guardados conservan su audio. Los nuevos renders y
los cinco ejemplos incluidos utilizan el motor actualizado.

## Verificación reproducible

`npm test` comprueba el audio renderizado: panorama, niveles, EQ, mute/solo,
canales discretos, releases y restauración de sesiones. El motor de prueba
JavaScript no implementa convolución real.

`npm run test:browser` ejecuta Chromium con el grafo nativo y comprueba
salidas físicas, solo acústico, WAV 5.1, separación estéreo y el mezclador en
1440 y 393 píxeles. Instalar antes Chromium con
`npx playwright install --with-deps chromium`.

`npm run render:examples` regenera los MP3 con el mismo grafo, usando una
implementación nativa independiente de Web Audio y los bancos incluidos.
Requiere ffmpeg. No usa una cuenta ni consume generación remota.

Estas comprobaciones validan el funcionamiento técnico; la naturalidad
musical sigue necesitando una evaluación auditiva.

## Ataques y articulaciones grabadas

La revisión de timbre incorpora 162 grabaciones nuevas de notas cortas y
sostenidas de VSCO 2 CE. Los ataques cortos de clarinete, trompeta, flauta y
violín usan dos tomas por tono y capa; el trombón usa una grabación sostenida
cuando la duración lo requiere. Clarinete y sordina tienen más tonos y dos
capas de dinámica para reducir la transposición de una sola muestra.

`regions.json` registra el inicio audible y la calibración de cada grabación.
Se elimina el silencio previo, conservando 12 ms antes del ataque, y se retiran
los crescendos artificiales que se aplicaban a cada nota. El registro del
solista se limita al rango cubierto por sus grabaciones. Las nuevas sesiones
sitúan el acompañamiento y las respuestas por debajo del solista.

`python scripts/build-articulations.py` reconstruye las grabaciones desde
archivos WAV de una revisión fija del repositorio de origen; requiere numpy
y ffmpeg. `ARTICULATIONS.json` enumera los archivos y la licencia CC0.
La prueba de audio nativo comprueba que una nota de clarinete de 150 ms suena
antes de su liberación y que dos notas repetidas usan tomas distintas.

El modo local se identifica como maqueta editable. Genera notas y reproduce
muestras; la generación de una interpretación completa se realiza en los
plugins musicales externos. Las métricas de separación y ataque no son una
medida de calidad musical perceptiva.
