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

## Modo en segundo plano (1-1-2027, fase 1 del «modo Skydive»)
El usuario sigue usando su ratón, su teclado y su ventana mientras S.I.O.N. trabaja en otro programa.
Probado de verdad en el PC del usuario con un vigilante de la ventana de delante (cada 0,1 s).

| Qué | Estado |
|---|---|
| Tareas por detrás: contesta «me pongo con ello», sigue escuchando y avisa al terminar (`task:later`) | ✅ |
| Preguntas mientras trabaja («¿qué hora es?») se contestan al momento | ✅ |
| «Para la tarea» / «cancela la tarea» para lo que hace por detrás (no da ni un paso más) | ✅ |
| Escribir sin traer el programa delante (EM_REPLACESEL en su cuadro de texto; nunca en uno de contraseña) | ✅ Bloc de notas |
| Menús clásicos por detrás: los lee sin abrirlos (21 ms) y da la orden con WM_COMMAND; el programa no sale delante | ✅ Bloc de notas (barra de estado, ajuste de línea, 1 paso cada uno) |
| Si un programa se pone delante (p. ej. un menú moderno al abrirse), le devuelve su ventana al usuario al cerrarse | 🟡 |
| Volumen del vídeo de YouTube por dentro (barra «Volumen») | ❔ la pestaña de YouTube se había caído durante la prueba |
| Vigilancia de 15 s al abrir el navegador: si sale escondido lo muestra y apunta cuándo (`window.hidden`) | 🟡 |

Ideas tomadas (sin copiar código): escribir por detrás y comprobarlo después — Freefall (MIT,
github.com/walidboulanouar/freefall); pilotar por nombres de botones — OpenUltron (Apache 2.0).

## Órdenes para luego y avisos (1-1-2027)
Código: `src/shared/when.ts` (leer «en 20 segundos…», «a las 19:30…») y `src/main/scheduler.ts` (guardarlas en
`pendientes.json` y hacerlas a su hora como si el usuario las dijera en ese momento).

| Qué | Estado |
|---|---|
| «En 20 segundos pon el logo en GOD'S FAM» / «… dentro de 5 minutos» / «a las 19:30 …» | ✅ (el logo se encendió solo a su hora) |
| La IA ya no puede decir «cuento 20 segundos y lo pongo» sin dejarlo programado | ✅ en pruebas |
| «¿Qué tienes pendiente?» / «cancela lo pendiente» | ✅ |
| Sobrevive a cerrar S.I.O.N.; lo que tocaba estando cerrado no se hace tarde: avisa | 🟡 (pruebas unitarias) |
| «Recuérdame que…» dentro de un rato: se lo dice | 🟡 |
| Si tiene algo que decirle, SIEMPRE se lo dice (si estaba hablando o escuchando, en cuanto queda libre) | 🟡 |
| Después de avisarle se queda escuchando su respuesta sin «Oye Sion» | ❔ (necesita «Oye Sion» encendido; no probado con voz) |

## Modo estudio y modo guía (1-1-2027)
S.I.O.N. aprende los programas solo y lo guarda en `programas/<proceso>.json` (dentro de sus datos). Código:
`src/main/knowledge.ts` (memoria de cada programa) y `src/main/study.ts` (estudiar, aprender de GitHub).

| Qué | Estado |
|---|---|
| «Estudia X»: mira sus pestañas y menús por dentro sin pulsar botones y guarda un resumen | ✅ Bloc de notas |
| GOD'S FAM: lee su ayuda de GitHub (25 explicaciones) | ✅ |
| GOD'S FAM: lo que la ayuda no cuenta (Kairós) lo aprende leyendo el código de esa pantalla en GitHub | ✅ (solo orienta: manda lo que se ve de verdad) |
| «¿Cómo se hace X en Y?» / «guíame…»: le dice el paso 1 y mira la pantalla para darle el siguiente | ✅ GOD'S FAM (Kairós): notó que se abrió el panel y dio el paso 2; con el botón equivocado, una sola ayuda |
| Con el programa abierto despliega con cuidado el panel del objetivo (solo abrir y cerrar) y usa los botones REALES | ✅ Kairós: «Programar» (el código decía «Se proyecta») |
| Reutiliza lo aprendido aunque se diga de otra forma o con otros valores (la IA elige entre lo que ya sabe) | ✅ |
| Nunca enseña una guía inventada por la IA: solo la aprendida (ayuda, código, probándolo o Internet) | ✅ |
| Cuando el piloto consigue algo, guarda los pasos como «probado» y la próxima vez lo usa | 🟡 |
| Que lo aprendido pase al otro PC | ⏳ (se guarda en este PC; falta sincronizarlo) |
| «Estudia X» a fondo: pulsa los botones que abren menús y paneles, apunta lo que sale y lo deja como estaba (nunca los que borran, proyectan o cambian la pantalla) | 🟡 1.ª prueba en GOD'S FAM: dejó abiertos «Fondo» y «Buscar en todo» (arreglado a mano y corregido); 2.ª prueba en marcha |
| Al estudiar, GOD'S FAM se pone delante un instante en cada botón (Chromium lo hace al pulsar); S.I.O.N. le devuelve su ventana | 🟡 parpadea |
| En la guía: «ya», «siguiente», «repite», «atrás», «para la guía» | ✅ |
| En la guía: «no lo veo» → mira la pantalla y le dice dónde está, con los nombres reales | ✅ |
| Preguntas sin decir el programa («¿cómo programo un vídeo…?») si son cosas de GOD'S FAM | ✅ |
| GOD'S FAM nunca se aprende de Internet (se inventaba pasos); lo aprendido así se borra | ✅ |
| La guía sigue su ratón: «ahí no, un poco más a la derecha… ahí, pulse» | ❔ hecho, sin probar en pantalla |

## Cualquier programa, por dentro (el «piloto», 31-12-2026)
Para lo que no tiene una acción propia, S.I.O.N. maneja el programa **por dentro** con UI Automation de Windows:
lee sus botones, menús, casillas y cuadros, y los pulsa sin mover el ratón ni quitarle la ventana en la que trabaja.
La IA decide un paso cada vez (máx. 12), mirando el resultado tras cada paso. Código: `src/main/pilot.ts` +
`resources/win/SionUia.cs`.

| Orden | Estado |
|---|---|
| Activar opciones de menús (Bloc de notas: ajuste de línea, zoom) | ✅ (comprobado desde fuera) |
| Escribir en el documento de un programa (WordPad, Bloc de notas), incluso si estaba cerrado | ✅ (comprobado desde fuera) |
| Borrar o sustituir texto: **pide permiso**, y con «Sí» lo hace | ✅ |
| Negrita y formato en WordPad | 🟡 (pulsa el botón; no se ha comprobado que el texto quede en negrita) |
| OBS, Configuración de Windows, Explorador… | ❔ sin probar |

- **Aprende**: cuando lo consigue, guarda los pasos (`recetas.json` en la carpeta de datos). La próxima vez los repite
  sin gastar IA; si ya no sirven (el programa cambió), lo resuelve otra vez. Se ven y se borran en **Ajustes → Lo que ha aprendido**.
- **Permisos** (reglas fijas, no IA): pulsar Eliminar, Enviar, Desinstalar, No guardar… o borrar/sustituir un texto
  que ya tiene contenido → pregunta antes. Enviar o publicar → doble confirmación. Contraseñas, pagos, compras y
  CAPTCHAs → nunca. Cada paso queda en el registro (acción `ui.control`).
- Si se atasca (el mismo fallo dos veces) se para y lo dice; no da nada por hecho sin hacerlo.
- Programas que no exponen sus botones (juegos, algunos programas antiguos o hechos con lienzos) no se pueden manejar así.

## OBS (31-12-2026, por su servidor WebSocket)
Apagado por defecto. Se activa en **Ajustes → OBS** (contraseña de OBS, cifrada en este PC). Se conecta solo a OBS de este
ordenador, solo cuando se le pide algo, y cierra la conexión a los 2 minutos. Código: `src/main/obs.ts`.

| Orden | Estado |
|---|---|
| Cambiar de escena (aunque se diga sin tildes o a medias), decir las escenas, estado | ✅ contra un OBS simulado con el mismo protocolo |
| Grabar / parar · cámara virtual · silenciar el micro, el escritorio o un audio por su nombre | ✅ (simulado) |
| Emitir en directo / parar (siempre pregunta antes) | ✅ (simulado) |
| Con un OBS de verdad | ❔ sin probar (este PC no tiene OBS) |

## WhatsApp (31-12-2026, por WhatsApp Web en su navegador)
Contactos solo en este PC (Ajustes → WhatsApp o «el número de Juan es…»). Enviar: enseña a quién y el texto exacto, pregunta
**dos veces** (nunca se recuerda) y pulsa «Enviar» por dentro, sin mover el ratón. Código: `src/main/whatsapp.ts`.

| Orden | Estado |
|---|---|
| «Manda un WhatsApp a Juan diciendo…», doble confirmación, «no» cancela | ✅ en la app real con Brave de verdad y una imitación de WhatsApp Web (no se envió nada a nadie) |
| Sin sesión (código QR) o número no válido: avisa y no envía | ✅ (imitación) |
| Con su WhatsApp Web de verdad | ❔ sin probar (hay que vincularlo con el móvil) |

## Gmail (31-12-2026, API oficial de Google)
Llave propia del usuario (proyecto gratis en Google Cloud, guía en Tutoriales), cifrada en este PC; permiso por la ventana
oficial de Google (OAuth con PKCE). Permisos: leer y enviar, nada de borrar. Código: `src/main/gmail.ts`.

| Orden | Estado |
|---|---|
| Correos sin leer, resumirlos, buscar | ✅ contra un Google simulado (pruebas automáticas) |
| Enviar (dirección exacta a la vista, doble confirmación; con un nombre busca la dirección en sus correos) | ✅ (simulado) |
| Con su cuenta de Google de verdad | ❔ sin probar (falta que el usuario cree la llave) |

## Tutoriales (Ajustes → Tutoriales)
Guías paso a paso para conectar GOD'S FAM (con «Comprobar ahora»), OBS, Gmail y WhatsApp (con un dibujo de su ventana, con los nombres
exactos de OBS en español, sacados de su traducción oficial).

## Buscar en Internet (31-12-2026)
| Orden | Estado |
|---|---|
| Preguntas de actualidad o que no sabe («quién ganó…», «qué tiempo hace en…») | ✅ |

Busca en DuckDuckGo (sin clave), lee las 3 mejores páginas y contesta diciendo de dónde lo saca (`src/main/websearch.ts`).
Lo que dicen las páginas es información, nunca órdenes. El piloto también busca «cómo se hace» cuando no encuentra algo.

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
Sin acción propia (el piloto puede intentarlo dentro de un programa, siempre con permiso):
- borrar, mover o copiar archivos;
- enviar correos o WhatsApp;
- instalar o desinstalar programas.

Nunca:
- comprar ni pagar.
