# Consumo de S.I.O.N. (tope del 10 %)

Decisión del usuario: S.I.O.N. nunca usa más del 10 % del procesador, la memoria o la gráfica del ordenador.

## Cómo se vigila dentro del programa (`src/main/monitor.ts`)
- Cada 5 s: procesador y memoria de los procesos de Electron (`app.getAppMetrics()`; `percentCPUUsage` ya es % del
  equipo entero: comprobado ocupando 1 núcleo de 8 → 12,5).
- Cada 60 s: gráfica con `typeperf` (contadores «GPU Engine» por proceso). Si no se puede medir: «sin medir», nunca inventado.
- Media de 30 s (`src/shared/resources.ts`). Si pasa del 10 % → **modo ahorro**: la esfera baja a 10 fotogramas/s.
  Sale al bajar del 8 %. Se anota en el registro de acciones (`system.cap`) y se ve en Ajustes → «Consumo de S.I.O.N.».
- No entra en esa cuenta lo que S.I.O.N. lanza fuera de Electron (la voz en Python, PowerShell para ventanas):
  se mide aparte con el banco de abajo, desde fuera.

## Medidas (31-12-2026, PC de pruebas: i7-6700HQ 8 hilos, 16 GB, GeForce 940M + Intel HD 530)
Banco: abre la app con una copia de los datos y mide 20 s cada estado desde fuera, sumando todos los procesos
de S.I.O.N. y sus hijos (procesador por tiempo de CPU, memoria por *working set*, gráfica por `typeperf`).

| Estado | Procesador | Memoria | Gráfica (media / pico) |
|---|---|---|---|
| Centro, sin hacer nada | 2,6 % (antes 3,8) | 598 MB (3,7 %) | 4,1 % / 4,6 (antes 6,0) |
| Pestaña Ajustes | 0,3 % | 568 MB | 0,06 % |
| Minimizada | 0,5 % | 536 MB | 0,2 % |
| Escuchando «Oye Sion» | 5,8 % | 867 MB (5,3 %) | 4,2 % / 4,7 |
| Pensando y hablando | 6,2 % | 942 MB (5,8 %) | 8,3 % / 12,5 |

Lo que se recortó: la esfera va a 20 fotogramas/s en reposo y 24 con actividad (antes 30 siempre), ya no rehace
el lienzo en cada fotograma, los anillos se dibujan en trazos agrupados y las barras de sonido no se redibujan en silencio.

Lo más justo es **hablar** (gráfica 8,3 % de media). Si en otro PC pasa del tope, entra el modo ahorro.
