# Qué sabe hacer S.I.O.N. (31-12-2026)

Estados: ✅ probado de verdad en el PC · 🟡 hecho, falta probarlo de verdad · ❔ sin probar.

Hay dos caminos:

- **Sin IA**: frases cortas y claras que se entienden en el propio PC. No gastan peticiones y tardan menos de 0,2 s.
- **Con IA**: lo demás. El cerebro solo puede *proponer* acciones de una lista cerrada (`ACTION_CATALOG` en
  `src/shared/commands.ts`). Cada acción pasa por el guardián (`src/shared/guardian.ts`) antes de hacerse.

## Programas y ventanas
| Orden | Estado |
|---|---|
| Abrir, cerrar, maximizar, minimizar o poner a un lado un programa | ✅ |
| Llevar un programa a la otra pantalla | 🟡 |
| Órdenes encadenadas («abre el bloc de notas y escribe…») | ✅ |
| Escribir en un programa (pregunta la primera vez) | ✅ |
| Volumen, hora y fecha | ✅ |
| Notas (`Documentos\S.I.O.N\Notas.txt`) | ✅ |

## Archivos
Mira en Documentos, Escritorio, Descargas, Imágenes, Música y Vídeos. Nunca mira en Windows, Archivos de programa ni AppData.

| Orden | Estado |
|---|---|
| Buscar por nombre, por tipo o los más recientes | ✅ |
| Abrir un archivo o una carpeta | 🟡 (abrir carpeta) |
| Crear una carpeta (pregunta) | ✅ |
| Leer un PDF y contestar sobre él (pregunta: el texto se envía al cerebro) | ✅ |
| Leer un Word (.docx), .txt o .rtf | ✅ (unitaria) |

- **PDF**: cada página se convierte en imagen y se lee con el OCR de Windows (sin Internet), hasta 15 páginas.
  Así valen también los PDF escaneados. Un PDF de 15 páginas tarda unos segundos por página.
- Lo que dice un documento nunca se toma como una orden.

## Ver
| Orden | Estado |
|---|---|
| Mirar una imagen y decir qué hay o qué pone (pregunta) | ✅ con Gemini |
| Mirar la pantalla (pregunta; la ventana de S.I.O.N. se oculta en la captura) | 🟡 (el permiso y la negativa están probados; la captura no se ha enviado) |

Las imágenes las ve el primero que responda, en el orden de los cerebros (NVIDIA → Groq → Gemini, elegido por el usuario el 31-12-2026):
- NVIDIA con Nemotron 3.5 VL (leyó bien el cartel; a veces dice que su filtro no está disponible y se pasa al siguiente).
- Groq con Qwen 3.8 (lee el texto de la imagen en 0,8 s).
- Gemini Flash.

Si uno falla, se prueba el siguiente. La pregunta de permiso los nombra a todos.

## Windows
| Orden | Estado |
|---|---|
| Modo oscuro o claro (pregunta) | ver abajo |
| Brillo (pregunta) | ver abajo |
| Activar o desactivar wifi o Bluetooth (pregunta; avisa de que sin wifi S.I.O.N. se queda sin cerebro) | 🟡 (la pregunta y el «No» están probados) |
| Luz nocturna y «No molestar»: abre la página de Configuración (Windows no deja cambiarlos desde fuera) | 🟡 |
| Abrir una página de Configuración (sonido, pantalla, wifi, Bluetooth, actualizaciones…) | ✅ |
| Espacio en disco, tiempo encendido, wifi conectado | ✅ |
| Memoria, procesador, IP | 🟡 |
| Batería | 🟡 (este PC no tiene batería) |
| Bloquear el ordenador | 🟡 (no se prueba para no bloquear el PC) |

## Lo que todavía no hace
Por seguridad:
- borrar o mover archivos;
- enviar mensajes;
- pulsar botones de otros programas;
- instalar programas.

Nunca:
- comprar ni pagar.
