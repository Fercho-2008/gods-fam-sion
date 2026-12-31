# GOD'S FAM SION — Especificación técnica y funcional

**Borrador 1 · 31-12-2026 · Pendiente de la aprobación del usuario.**
Cuando se apruebe, este es el documento maestro: toda decisión lo respeta salvo un cambio expreso del usuario.

Leyenda de estado: ✅ decidido · 🔍 hay que comprobarlo con pruebas · ❌ descartado (no es viable con las condiciones).

---

## 1. Qué es

GOD'S FAM SION es un asistente personal para Windows, con el estilo de JARVIS:

- Usted le habla o le escribe.
- SION entiende lo que quiere y planifica los pasos.
- Usa los programas reales, comprueba que han funcionado y le informa.
- Le trata de usted, con humor fino de mayordomo británico. El humor es propio: no se copian frases de películas.

Es un programa **independiente**:

- GOD'S FAM funciona igual sin SION.
- SION funciona sin GOD'S FAM.
- Cuando están los dos, se entienden a través de una puerta local oficial (§8.1).

## 2. Condiciones innegociables

| Condición | Cómo se cumple |
|---|---|
| **0 € de coste** | Solo servicios gratuitos, **sin tarjeta y sin facturación activada**: proyectos sin cuenta de facturación, así no hay forma técnica de cobrar. Lista cerrada de proveedores y modelos permitidos dentro del código. |
| **Nunca cambiar de proveedor solo** | Al agotarse la cuota de un cerebro, SION para lo que necesite IA, avisa y **pregunta** si pasa al siguiente. |
| **Inteligencia online, PC ligero** | No se ejecuta ningún modelo de lenguaje en el PC. En el PC solo van la interfaz, el guardián, las habilidades y, opcionalmente, la voz de respaldo. |
| **Máximo 10 % de recursos** | Vigilante interno: si **SION** (sus procesos, no el PC entero) pasa del 10 % de CPU, RAM o GPU en una media de 30 s, pausa lo que esté haciendo y avisa. |
| **Nunca compras ni pagos** | Bloqueado en el código. No hay ninguna herramienta capaz de pagar. |
| **Nunca borrar, enviar ni encender la cámara o el micrófono sin permiso** | Bloqueado en el código. Borrar y enviar piden **doble confirmación** (§6). |
| **No usar la suscripción Gemini Plus como API** | La suscripción no da acceso a la API. Solo se usa dentro de la web oficial de Gemini, en la pestaña Imágenes (§8.6). |

## 3. Usos reales (para qué sirve)

**Domingo (PC de la iglesia):**

- «SION, prepara el culto»:
  - abre GOD'S FAM y comprueba la segunda pantalla;
  - carga el servicio del día y revisa canciones y citas bíblicas;
  - abre OBS en la colección correcta y comprueba cámaras y audio;
  - deja las ventanas colocadas e informa de lo que falte.
- Durante el culto: órdenes por voz o teclado («siguiente», «Juan 3:16», «pon el temporizador de 5 minutos»), sin tocar el ratón.
- Después: «guarda la grabación en la carpeta del domingo y apaga OBS».

**Día a día (portátil):**

- Preguntas cotidianas como a cualquier chat: el tiempo, explicaciones, ideas, buscar información actual.
- «Prepárame el entorno»: abre Photoshop, Reaper y OBS con las ventanas colocadas.
- Archivos: buscar, ordenar las descargas, renombrar, mover. Nunca borrar sin doble confirmación.
- Gmail: leer y resumir, redactar; enviar con doble confirmación.
- WhatsApp: redactar y enviar con doble confirmación.
- Recordatorios, documentos y hojas de cálculo.
- Crear imágenes con su Gemini Plus.
- SION STUDY: estudiar un programa nuevo y aprender a usarlo.

## 4. Arquitectura

No hay servidor propio en Internet, porque costaría dinero y complicaría la privacidad. El PC habla directamente con los cerebros gratuitos.

```
             Internet (cerebros gratuitos, sin facturación)
   ┌───────────────┐ ┌───────────────┐ ┌───────────────┐ ┌──────────────┐
   │ NVIDIA build  │ │ Gemini API    │ │ Groq          │ │ Voz Edge     │
   │ (pensar)      │ │ (pensar,      │ │ (pensar,      │ │ (Álvaro)     │
   │               │ │  buscar,      │ │  Whisper:     │ │              │
   │               │ │  ver imágenes)│ │  oír)         │ │              │
   └───────▲───────┘ └───────▲───────┘ └───────▲───────┘ └──────▲───────┘
           └─────────── solo lo imprescindible ─┴────────────────┘
┌──────────────────────────────────┴─────────────────────────────────────┐
│ GOD'S FAM SION (Electron, en su PC)                                    │
│  Interfaz ── Orquestador (plan → pasos → comprobar → informar)         │
│              │                                                         │
│              ▼                                                         │
│  GUARDIÁN (código, no IA): permisos · prohibiciones · doble confirmación│
│           registro de acciones · parada de emergencia · tope del 10 %   │
│              │                                                         │
│              ▼                                                         │
│  Habilidades (complementos con manifiesto y permisos declarados):      │
│   Windows · Archivos · Navegador · GOD'S FAM · OBS · Gmail · WhatsApp  │
│   · Imágenes · Reaper · Photoshop · Claude Code · …                    │
│  Memoria (SQLite local) ── Voz (activación, micro, altavoz elegidos)   │
│  SION STUDY (en segundo plano, con tope de peticiones)                 │
└──────────────────────────────────────────────────────────────────────┘
```

### 4.1 Tecnologías

| Pieza | Elección | Por qué |
|---|---|---|
| Programa | **Electron + React + TypeScript** ✅ | Reutiliza lo probado en GOD'S FAM (actualizador firmado, voz, oído, permisos). Tauri gastaría menos RAM, pero obligaría a rehacer piezas de Node, con peor calidad. |
| Datos | **SQLite integrado (`node:sqlite`)** ✅ | Igual que en GOD'S FAM, sin módulos nativos. |
| Windows | **PowerShell** + **un ayudante pequeño en .NET para UI Automation** (leer y pulsar botones y menús de cualquier programa) + **winget** para instalar ✅ | Fiable y ligero. Las capturas de pantalla solo como último recurso. |
| Navegador | **Playwright** con un perfil propio, separado del suyo ✅ | Se abre solo cuando hace falta y se cierra después. |
| OBS | **obs-websocket v5** (oficial, viene con OBS) ✅ | Sin tocar la pantalla de OBS. |
| GOD'S FAM | **Puerta local oficial** (§8.1) ✅ | Instantáneo y sin ratón. |

### 4.2 Consumo previsto (se mide en la fase 1 🔍)

- En reposo, con la ventana oculta: unos 150 MB de RAM y un 0 % de CPU.
- Con la ventana visible: animación limitada a 30 fotogramas por segundo, que se para al minimizar.
- Playwright, el ayudante de UI Automation y la voz de respaldo solo existen mientras se usan.

## 5. Cerebros (IA online)

### 5.1 Proveedores gratuitos

| Proveedor | Para qué | Límite gratuito conocido (puede cambiar) |
|---|---|---|
| **NVIDIA build** | Conversar y planificar, **primero si gana en el banco de pruebas** 🔍 | Unas 40 peticiones/min, sin tope diario publicado |
| **Gemini API** | Buscar en Google, ver imágenes y capturas, respaldo | Unas 250/día con Flash (cifras contradictorias: se verán en su cuenta 🔍); Flash-Lite, unas 500/día |
| **Groq** | Oír (Whisper) y respaldo de conversación | Entre 1.000 y 14.000/día según el modelo |

- **El orden lo deciden las pruebas.** En la fase 1, un banco de 30 a 40 órdenes reales en español mide aciertos, tiempo y errores. El usuario ve los resultados y fija el orden.
- **SION elige el modelo por tarea.** Charla y preguntas sencillas van al modelo ligero; planificar algo nuevo, al mejor. La interfaz muestra siempre qué cerebro está usando y cuánta cuota queda.
- **Cuando se agota la cuota:**
  1. SION detiene lo que necesita IA.
  2. Avisa: «Se ha agotado la cuota gratuita de NVIDIA. ¿Paso a Gemini?».
  3. Espera su respuesta.
  4. Sin respuesta, no hace nada.
- **Lo que no gasta peticiones:**
  - órdenes simples reconocidas en el PC: abrir o cerrar programas, volumen, diapositivas, «pantalla en negro»…;
  - tareas ya verificadas, que se repiten en local;
  - saludos y avisos del sistema.
- **Lo que sí gasta:** cada frase de conversación es una petición, y cada tarea nueva entre 3 y 15.

### 5.2 Qué se envía a Internet

- **Se envía:** el texto de su petición, los recuerdos *relevantes* para esa petición (no toda la memoria), y la lista de herramientas y del estado necesario (por ejemplo, «OBS abierto, escena Culto»).
- **No se envía nunca sin su permiso:**
  - archivos, documentos o correos completos;
  - capturas de pantalla;
  - contraseñas.
- **Su nombre y los de sus contactos** se sustituyen por marcas antes de enviar y se reponen en el PC, una idea tomada de OpenUltron.
- **Aviso:** en los planes gratuitos, el proveedor puede usar lo enviado para mejorar sus modelos. En la UE, Google aplica condiciones de privacidad más estrictas (pendiente de verificar en las condiciones actuales 🔍).

### 5.3 Sin Internet o sin cuota

Sigue funcionando todo lo que no necesita IA:

- órdenes simples;
- tareas verificadas;
- GOD'S FAM y OBS por sus puertas locales;
- la voz de respaldo (Bruno).

SION nunca ejecuta IA en el PC, así que se mantiene por debajo del 10 %.

## 6. Seguridad, permisos y autonomía

**Principio:** la IA **propone** acciones y el **guardián** (código determinista, no IA) **decide** si se permiten. Ninguna frase de una web, un documento o un correo puede saltarse el guardián.

### 6.1 Niveles de acción

| Nivel | Ejemplos | Comportamiento |
|---|---|---|
| **Libre** | Leer el estado, abrir programas, colocar ventanas, buscar archivos, consultar CPU, RAM y temperaturas, preguntas | Lo hace y lo anota |
| **Aprendido** | Mover y renombrar archivos, configurar OBS, preparar GOD'S FAM | La 1.ª vez explica y pregunta. Una vez aprobado y verificado, lo hace solo dentro del permiso concedido |
| **Siempre pregunta** | Instalar o desinstalar programas, cambiar ajustes de Windows, ejecutar scripts nuevos | Pregunta cada vez |
| **Doble confirmación** | **Borrar archivos, enviar correos o WhatsApp, publicar** | Usted lo pide → SION muestra exactamente qué va a hacer → «¿Está seguro?» → solo con su segundo «sí» |
| **Prohibido** | Pagar, comprar, introducir datos de pago, contraseñas, saltarse CAPTCHAs | Imposible: no existe la herramienta |
| **Cámara y micrófono** | Encenderlos | Solo con su permiso explícito. El micro se abre con la tecla o tras la palabra «SION» |

### 6.2 Otras protecciones

- **Archivos:** puede leer y organizar **todas las carpetas**. `C:\Windows` y `Archivos de programa` son solo lectura salvo en una instalación aprobada.
- **Lo que llega de fuera no es fiable:** el contenido de webs, documentos y correos se marca como «no fiable». Lo que diga ese texto nunca puede disparar una acción de nivel «siempre pregunta» o superior.
- **Registro de acciones:** queda guardado qué se hizo, cuándo, con qué permiso y el resultado. Se puede consultar en la interfaz.
- **Parada de emergencia:**
  - botón grande en la interfaz;
  - tecla global (pulsar Esc dos veces o Ctrl+Alt+S);
  - mover el ratón mientras SION lo controla.
- **Botón de SILENCIO** grande, que corta la voz y cierra el micrófono al instante.
- **Claves de las API:** guardadas con el cifrado de Windows (`safeStorage`/DPAPI), nunca en archivos de texto ni en el repositorio. El usuario las mete en Configuración; nunca se pegan en un chat.
- **Recuperación:** las acciones sobre archivos se pueden deshacer (por ejemplo, devolver a su sitio lo movido). Lo «borrado» va a la Papelera, nunca a un borrado definitivo.
- **Complementos:** cada habilidad declara sus permisos. Las de terceros no se instalan sin revisarlas.

## 7. Memoria

SQLite local, en `%APPDATA%\GodsFamSion`. Guarda:

- preferencias (cómo le gusta cada cosa);
- proyectos;
- aplicaciones conocidas (versión, rutas, puertas);
- habilidades;
- historial de tareas;
- errores encontrados;
- procedimientos verificados.

Cómo se usa:

- **Recuperación:** búsqueda local por palabras y temas. Solo se envían al cerebro los 3 a 8 recuerdos relevantes para cada petición.
- **Dos PCs:** se exporta e importa la memoria y las habilidades con un archivo, así el portátil y la iglesia comparten lo aprendido. Sincronizar sin un servidor de pago queda para estudiarlo 🔍.
- **Control:** el usuario ve, edita y borra recuerdos desde la sección Memoria. SION pregunta antes de recordar algo que no se le pidió recordar.

## 8. Habilidades e integraciones

Cada habilidad es un complemento con: manifiesto (nombre, versión, permisos), herramientas que ofrece al cerebro, comprobaciones de resultado y pruebas. Añadir una no obliga a reconstruir el programa.

### 8.1 GOD'S FAM (prioridad alta)

- Se añadirá a GOD'S FAM, en una versión nueva, una **puerta local para SION**:
  - solo escucha en el propio PC (127.0.0.1);
  - con clave de emparejamiento y versión de protocolo;
  - con una **lista cerrada de órdenes**: estado (qué hay en pantalla, servicio actual), preparar servicio, añadir canciones o versículos, revisar canciones y citas, comprobar la proyección, siguiente/anterior/negro/logo, temporizadores…
- GOD'S FAM funciona igual sin SION. El usuario lo ha autorizado; se hará cuando toque, en la rama de GOD'S FAM.
- Se reutiliza del SION de GOD'S FAM, adaptándolo: el intérprete de órdenes en español (`interpret.ts`), la personalidad, la ayuda, los permisos y el reconocedor de la palabra de activación.

### 8.2 OBS

- Por obs-websocket v5: escenas, fuentes, perfiles, colecciones, grabar y emitir, audio.
- **Nunca toca una emisión o grabación en curso** sin permiso.

### 8.3 Windows

Abrir y cerrar programas, ventanas y escritorios, buscar y organizar archivos, CPU, RAM, GPU y temperaturas (reutiliza el monitor de GOD'S FAM CHECK), ajustes, instalar con winget (siempre pregunta) y ejecutar scripts (siempre pregunta).

### 8.4 Navegador

- Buscar, leer páginas y PDF, comparar precios (sin comprar), descargar y rellenar formularios (sin enviar sin confirmación), varias pestañas.
- Ante un CAPTCHA, un inicio de sesión o un pago, **para y le pide ayuda**.

### 8.5 Gmail y WhatsApp

- **Gmail:** API oficial de Google, gratuita en uso personal. Usted autoriza una vez en la ventana oficial de Google. Puede leer, resumir y redactar; **enviar, con doble confirmación**.
- **WhatsApp (opción b, elegida por el usuario):**
  - SION maneja **WhatsApp Desktop** con UI Automation: lee el chat, escribe y pulsa Enviar **tras la doble confirmación**.
  - **Riesgo aceptado:** es una zona gris de las normas de WhatsApp y puede romperse si cambian su aplicación. Por eso solo envía mensajes uno a uno, nunca en masa.

### 8.6 Imágenes (Gemini Plus)

- Pestaña con la **web oficial de Gemini** dentro de SION. Usted inicia sesión una vez y crea las imágenes con su Plus; SION las guarda donde usted diga.
- SION **no** escribe en esa web de forma automática: sería frágil y podría incumplir las condiciones de Google.

### 8.7 Reaper, Photoshop y Claude Code 🔍

- Reaper tiene scripts y control remoto, Photoshop tiene scripting, y Claude Code tiene línea de comandos con la suscripción del usuario.
- Se estudian una por una, con SION STUDY.

## 9. SION STUDY

«SION, estudia OBS»:

1. Identifica el programa y su versión.
2. Busca la documentación oficial y sus API.
3. Lee la interfaz por accesibilidad, sin pulsar nada peligroso.
4. Prueba en un **entorno seguro**: un perfil o una colección de prueba, un proyecto vacío o una copia.
5. Comprueba qué produce cada acción.
6. Anota las limitaciones.
7. Crea una habilidad con sus comprobaciones.
8. Guarda lo aprendido.
9. Presenta un informe: qué probó, qué funcionó, qué no.

Reglas:

- Corre en segundo plano, con progreso visible y un botón para detenerlo.
- Tiene un **tope diario de peticiones** propio, para no comerse la cuota del día.
- **Nunca experimenta durante una emisión real** ni con GOD'S FAM proyectando.
- No cambia configuraciones importantes, y siempre se pueden deshacer.
- Una función solo cuenta como «sabida» si se ha **verificado**. Lo leído sin probar queda como «sin verificar».

## 10. Voz

| Pieza | Elección |
|---|---|
| **Activación** | **Las dos a la vez**: tecla para hablar (configurable) y la palabra «SION», con un reconocedor local muy ligero (el de Windows que ya usa GOD'S FAM, u openWakeWord si funciona mejor 🔍). Nada sale del PC hasta oír «SION». |
| **Oír** | El audio de la orden se envía a la nube: Whisper de Groq o NVIDIA, o Gemini directamente 🔍 según el banco de pruebas. |
| **Hablar** | **Álvaro (voz neuronal de Microsoft), tono −10 Hz y velocidad −6 %**. Es gratis pero por una vía **no oficial** y necesita Internet. **Respaldo automático: Bruno (Piper, local)**. |
| **Dispositivos** | Se eligen el micrófono y la salida. Por defecto **nunca** la salida de la mesa de la iglesia ni una que capture OBS: aviso si se elige una de esas. |
| **Reconocer al dueño** 🔍 | Idea de OpenUltron: ignorar otras voces. Se estudia si cabe en el 10 %. |

## 11. Interfaz

- **Estilo:** centro de mando de ciencia ficción, profesional, **sin copiar ninguna interfaz comercial**.
- **Color:** **rojo y dorado** o **verde y dorado**, a elegir con las maquetas.
- **Datos:** **todos reales**. Si algo no está conectado, se dice.
- **Ventana principal:**
  - **Arriba:** nombre, hora, estado de los cerebros (cuál está activo y la cuota que queda), alertas y ajustes.
  - **Izquierda:** sistema (CPU, RAM, GPU y temperatura reales, con el consumo propio de SION frente al tope del 10 %) e integraciones (GOD'S FAM, OBS, Gmail, WhatsApp, navegador: conectado o no).
  - **Centro:** **esfera 3D ligera** que reacciona a su voz y a la de SION, barra de sonido y los estados Escuchando / Pensando / Planificando / Ejecutando. Debajo, la conversación.
  - **Derecha:** tareas en curso con su progreso, «Necesita su confirmación» (dobles confirmaciones), acciones rápidas (Preparar el culto, Organizar ventanas…), **SILENCIO** y **PARADA DE EMERGENCIA**.
  - **Abajo:** barra «Hablar con SION», micrófono y salida elegidos, y modo de autonomía.
- **Secciones:** Conversación · Tareas · Habilidades · Memoria · Integraciones · SION STUDY · Imágenes · Historial de acciones · Permisos · Configuración.
- **Sin molestar:**
  - nada parpadea;
  - las alertas son discretas;
  - se reduce a la bandeja del sistema;
  - existe un modo compacto (solo la esfera y la barra).
- **Rendimiento:**
  - la esfera se dibuja con pocas partículas, como mucho a 30 fotogramas por segundo;
  - se para al ocultar la ventana;
  - se mide en la GeForce 940M para no pasar del 10 %.

## 12. Actualizaciones, repositorio y versiones

- **Repositorio público nuevo:** `Fercho-2008/gods-fam-sion`, separado de GOD'S FAM.
- **Contenido:** README, documentación, incidencias, Releases y versionado semántico.
- **Ramas:** `main` (publicable) y ramas de trabajo cuando convenga.
- **Actualizador propio con firma Ed25519**, el mismo diseño que GOD'S FAM UPDATE, con **una clave nueva distinta** guardada fuera del repositorio.
- **Datos del usuario** (memoria, habilidades, permisos) en `%APPDATA%\GodsFamSion`, separados de la instalación. Copia automática antes de cada actualización y de cada migración.
- **Nunca se suben:** claves, datos personales, copias de seguridad ni modelos de voz.
- **Probado** en su portátil (i7-6700HQ, 16 GB, GeForce 940M, Windows 10) y en el PC de la iglesia.

## 13. Fases (cada una se prueba antes de pasar a la siguiente)

| Fase | Contenido | Se da por hecha cuando… |
|---|---|---|
| **0. Base** | Repositorio, estructura, guardián, registro de acciones, configuración y claves cifradas, vigilante del 10 %, actualizador | Pruebas automáticas en verde y consumo en reposo medido en su PC |
| **1. Conversar** | Ventana con la esfera, texto y voz (tecla y «SION»), Álvaro con Bruno de respaldo, los tres cerebros con aviso de cuota, banco de pruebas de cerebros, preguntas cotidianas con búsqueda, órdenes simples sin IA, abrir y colocar programas, memoria básica | Usted mantiene una conversación por voz y SION abre y coloca programas. Banco de pruebas presentado |
| **2. GOD'S FAM** | Puerta local en GOD'S FAM (versión nueva), «prepara el culto», revisar canciones y citas, controlar la proyección | Probado con su servicio real y la segunda pantalla |
| **3. OBS** | Escenas, fuentes, grabar, comprobar cámaras y audio, nunca en directo sin permiso | Probado con su OBS |
| **4. Día a día** | Archivos, Gmail, WhatsApp (doble confirmación), imágenes con Gemini Plus, organizar Windows, recordatorios, navegador | Cada integración con sus pruebas |
| **5. SION STUDY** | Estudiar programas en un entorno seguro, habilidades verificadas, informes | Estudia OBS y GOD'S FAM y crea habilidades que funcionan |
| **6. Más** | Reaper, Photoshop, Claude Code, reconocer al dueño, sincronizar los dos PCs | — |

## 14. Riesgos y límites (sinceros)

- **Las cuotas gratuitas cambian sin aviso.** Google, NVIDIA o Groq pueden reducirlas. Por eso hay tres proveedores, y lo aprendido funciona sin IA.
- **La voz Álvaro usa una vía no oficial** que Microsoft puede cortar. Bruno siempre queda de respaldo.
- **WhatsApp por interfaz** puede romperse con cada actualización de WhatsApp, y está en zona gris de sus normas.
- **Un agente no acierta al 100 %.** Por eso existen el guardián, las comprobaciones de resultado, deshacer y la doble confirmación.
- **❌ No viable a 0 €:** la herramienta «Computer Use» de Gemini (es de pago); conversación continua con Gemini Live (agota la cuota); Grok (sin plan gratuito garantizado); usar Gemini Plus como API.

## 15. Decisiones tomadas por el usuario (31-12-2026)

- Gemini Plus solo para imágenes, en su web.
- Tope del 10 %.
- Las dos activaciones a la vez.
- Oír en la nube.
- Voz Álvaro con el tono 2.
- Electron, reutilizando lo de GOD'S FAM.
- Puerta local en GOD'S FAM autorizada.
- Más humor, estilo JARVIS.
- Solo «SION».
- Diseño rojo y dorado o verde y dorado (por elegir).
- Acceso a todas las carpetas.
- Instalar y ajustes de Windows siempre preguntan.
- En los dos PCs.
- Gmail y WhatsApp (b) con doble confirmación.
- Repositorio público.
- Copiar ideas de OpenUltron, OpenJarvis y Mark-LVIII, nunca su código.
- Orden de los cerebros según el banco de pruebas (NVIDIA primero si gana).
- **Color: rojo y dorado.** Diseño: maqueta 3 (`docs/maquetas/maqueta.html`), estilo «centro de mando», con la esfera de GOD'S FAM.
- **SION = Servicio Inteligente de Operaciones y Necesidades** (se muestra bajo la esfera). Bajo «SION» pone «GOD'S FAM».
- **Firma visible: «by Feray Asanov».**
- **Activación por voz: «Oye SION», flexible.** Acepta variantes («oye Sion», «hey Sion», «ey Sion», «hola Sion», acentos y pequeños errores de reconocimiento), pero no salta con palabras que solo terminan en «-sión» (televisión, decisión…). También funciona la tecla Ctrl+Espacio.
- **Instalador (pendiente, más adelante):** hay que crear el instalador de Windows (como el de GOD'S FAM, generado en GitHub Actions).
  Las claves NO viajan con el instalador ni se exportan (decisión del 31-12-2026): en cada PC se vuelven a poner siguiendo la guía paso a paso de Ajustes.
- **Logo:** lo proporcionará el usuario (ninguna de las versiones A–D le convenció). Tipografía del nombre en la esfera: pendiente de elegir (`docs/maquetas/tipografias.png`).
