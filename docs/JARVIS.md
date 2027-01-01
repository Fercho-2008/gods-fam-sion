# S.I.O.N. → JARVIS: auditoría y plan (1-1-2027)

Responde al prompt del usuario «S.I.O.N. — JARVIS EVOLUTION» (14 puntos). Nada de esto está hecho todavía: es el plan.
Estados: ✅ probado de verdad · 🟡 hecho sin probar de verdad · ⏳ por hacer.

## Decisiones del usuario (1-1-2027)
| Tema | Decisión |
|---|---|
| Iniciativa no urgente | Frecuencia **ajustable por él** (control en el panel del asistente). Lo importante se dice siempre. |
| Silencio | **Nunca** por sí solo. Solo si él lo desactiva con un interruptor. |
| Dónde corre | **Casi todo por Internet**: oído con Groq/Cloudflare como ahora; nada de modelos locales pesados. |
| «Oye Sion» | Se sigue detectando en el PC (Vosk, ligero). Solo la orden va a Internet. |
| Tras contestar o avisar | Sigue escuchando **10 segundos** sin «Oye Sion». |
| Autonomía con un objetivo | Lo normal sin preguntar. Lo delicado (borrar, enviar, emitir, pagar) **siempre** pregunta. |
| Memoria de conversaciones | Guarda **lo importante; S.I.O.N. decide** (proyectos, decisiones, pendientes). |
| Investigar por su cuenta | Sí, **con límite diario** (para no gastar el cupo gratuito). |

**Cambio respecto al prompt, por decisión del usuario:** el prompt pide escucha local y usar la GPU. El usuario prefiere
Internet, así que **no** se añaden modelos locales. La RTX 2060 queda libre para OBS y GOD'S FAM.

## 1. Auditoría: lo que hay hoy

### Se conserva (funciona y está probado)
- **Guardián** (`src/shared/guardian.ts`): reglas fijas por acción (libre / aprendida / preguntar / doble / prohibida). Es la base de la seguridad y no se toca salvo para ampliarlo.
- **Piloto por dentro** (`src/main/pilot.ts` + `resources/win/SionUia.cs`): maneja programas con UI Automation sin ratón. Es el trabajo en segundo plano que pide el punto 9.
- **Registro de acciones** en SQLite (`sion.db`, tabla `actions`): es el que ha servido para encontrar los fallos de hoy.
- **Voz**: «Oye Sion» con Vosk en el PC, orden con Whisper de Groq, voz natural; cancelación de eco del navegador.
- **Órdenes para luego** (`scheduler.ts`), **avisos en cola** (`task:later`), **guía y estudio** (`study.ts`, `knowledge.ts`).
- **OBS, GOD'S FAM, Gmail, WhatsApp, archivos, web**: módulos propios; se reutilizan como herramientas del cerebro.
- **Sincronización cifrada** entre PCs por Cloudflare (`memorySync.ts`, `shareSync.ts`).

### Problemas reales encontrados (con prueba)
1. **El cerebro promete y no hace.** Responde en texto libre con una línea «ACCIONES: [...]» que luego se interpreta.
   Cuando el modelo se olvida de esa línea, no se hace nada: «Abro GOD'S FAM» y «Cierro Brave» el 1-1-2027.
   - Hoy se tapa con parches: `claimsAction`, `claimSentences`, repetir la pregunta y la vía rápida.
   - Es la causa principal de «dice que sí y no lo hace».
2. **El cerebro no razona por pasos ni comprueba.** Cada orden es una sola petición a la IA (`max_tokens 800`, temperatura 0,7). No planifica, no verifica después y no aprende del resultado: solo reintenta una vez.
3. **El primero que responde manda.** Se usa el proveedor «activo» y, si falla, *se propone* otro: no hay respaldo automático. El modelo de NVIDIA se eligió por velocidad (`nemotron-3-ultra`, 0,7 s), no por cómo hace las tareas de S.I.O.N.
4. **La conversación vive solo en la ventana** (`main.tsx`, estado de React):
   - se pierde al cerrar S.I.O.N.;
   - no se recuerda entre días;
   - la memoria (`memory.ts`) solo guarda lo que el usuario dicta (500 datos y atajos), sin resúmenes ni tipos.
5. **No hay iniciativa.** S.I.O.N. solo habla cuando termina algo que se le pidió. No hay nada que vigile y decida «esto merece decirlo».
6. **El conocimiento del entorno es una foto puntual.** `context.ts` mira ventanas, sonido y GOD'S FAM justo antes de preguntar a la IA.
   - No hay eventos: una ventana que se cierra, OBS sin señal, un programa que se cuelga…
   - No distingue entre lo comprobado y lo supuesto.
7. **Las tareas son una lista de pasos fija** (`tasks.ts`):
   - no tienen objetivo ni condición de fin;
   - no se pueden pausar ni reanudar;
   - no sobreviven a reiniciar S.I.O.N.;
   - el piloto se para a los **12 pasos**, un límite artificial.
8. **La personalidad depende del modelo.** La lleva un texto largo (`personaPrompt`). Con Nemotron sale una cosa y con Gemini otra. Repite coletillas («Entendido, señor», «A su servicio»).
9. **La voz no es una conversación.**
   - Solo vuelve a escuchar si S.I.O.N. acaba con una pregunta.
   - Con «Oye Sion» encendido oye la voz de una película y la toma como órdenes (registro del 1-1-2027).
   - No hay «espera», «eso no» ni «continúa».
10. **Fallos de fiabilidad arreglados hoy** (0.3.5), que muestran por qué hacen falta pruebas reales:
    - Brave se ocultaba por una regla de Windows;
    - GOD'S FAM no se abría;
    - el estudio dejaba paneles abiertos.

## 2. Proyectos que pidió estudiar
| Proyecto | Licencia | Estado | Decisión |
|---|---|---|---|
| Freefall (walidboulanouar) | MIT | Muy activo (48 k estrellas) | Ya se usan ideas (escribir por detrás y comprobar). Se puede copiar código citándolo. |
| Windows-MCP (CursorTouch) | MIT | Muy activo (13 k estrellas, Python) | **Ideas, no el programa**: obligaría a llevar Python y un servidor aparte. Vale la pena su «modo DOM» (leer solo la página web, sin los menús del navegador) y su forma de limpiar la lista de elementos. |
| TotalControl-MCP | **GPL-3.0** | Poco activo (5 estrellas, C#) | **No se copia código**: obligaría a que S.I.O.N. entero fuera GPL. Su idea de tomar el control con ratón y teclado reales va contra la regla de no quitarle el ratón. |
| uiagent (sanu443) | **Sin licencia** | 0 estrellas | **No se puede usar su código** (sin licencia = todos los derechos reservados). Solo se mira cómo organiza sus «recetas». |

No se añade ninguna dependencia nueva por ahora. Todo lo anterior se hace con lo que ya tiene S.I.O.N.

## 3. Arquitectura nueva (incremental, sin reescribir)

```
           voz / texto / eventos del PC
                      │
     ┌────────────────▼─────────────────┐
     │  NÚCLEO (proceso principal)      │  conversación, memoria y tareas viven AQUÍ,
     │  · Conversación persistente      │  no en el modelo: se cambia de modelo
     │  · Memoria (tipos + resúmenes)   │  sin perder nada
     │  · Gestor de tareas              │
     │  · Motor de iniciativa (reglas)  │◄── vigilantes por eventos (ventanas, OBS,
     │  · Guardián (reglas fijas)       │    GOD'S FAM, recursos): sin IA, sin capturas
     └──────┬──────────────────┬────────┘
            │ herramientas     │ pensar
   ┌────────▼──────┐   ┌───────▼────────────────────────┐
   │ Herramientas  │   │ Cerebro: NVIDIA preferente →   │
   │ (lo que ya    │   │ Groq → Gemini (respaldo        │
   │ existe: apps, │   │ automático, mismo contexto)    │
   │ piloto, OBS,  │   │ · rápido: órdenes sencillas    │
   │ GOD'S FAM…)   │   │ · razonado: objetivos y planes │
   └───────────────┘   └────────────────────────────────┘
```

**Cambio principal: el cerebro usa «llamadas a herramientas» del propio API** (*function calling*, compatible con OpenAI), en vez de escribir «ACCIONES:» en el texto.
- El modelo ya no puede prometer sin hacer: o pide la herramienta o no.
- Los parches (`claimsAction`, `claimSentences`) quedan solo como red de seguridad.
- Hay que comprobar **qué modelos gratuitos de NVIDIA lo soportan bien**. Se hará en la prueba del punto 1.

## 4. Plan por fases
Cada fase termina con sus **pruebas de aceptación hechas de verdad en el PC** y publicadas en `QUE-SABE-HACER.md`.
No se empieza una fase si la anterior no pasa.

### Fase A: Cerebro fiable (puntos 1, 11 y 13)
- **Banco de pruebas real**: unas 40 órdenes sacadas del registro, con el resultado correcto de cada una.
  - Se pasan a los modelos gratuitos de NVIDIA que existan con su clave y se comparan aciertos, tiempo y fallos.
  - Se elige el modelo con datos y se apunta el resultado.
- **Herramientas por el API** en vez de «ACCIONES:».
- **Respaldo con permiso** (decisión del usuario, 1-1-2027: «No, que pregunte»). NVIDIA es el preferente.
  - Si NVIDIA falla o agota el cupo, S.I.O.N. **pregunta** si pasar a Groq o a Gemini.
  - Con el «sí», sigue con el mismo historial, la misma memoria y la misma tarea, sin perder el hilo.
  - Se apunta qué proveedor contestó.
- **Dos niveles de pensar**:
  - rápido, para órdenes sencillas;
  - razonado, para objetivos: planificar, comparar, comprobar después de actuar y decir «no lo sé».
- **Aceptación**:
  - ≥ 95 % de aciertos en el banco;
  - 0 «dice que lo hace y no lo hace» en 40 órdenes;
  - apagar NVIDIA a mitad de una conversación: pregunta, y con el «sí» sigue con Groq sin perder el hilo.

### Fase B: Conversación y personalidad (puntos 5 y 6)
- **Conversación guardada en el núcleo**: sobrevive a reiniciar S.I.O.N.
- **10 s de escucha** tras cada respuesta o aviso.
- **Cortarle al hablar**: si usted habla mientras S.I.O.N. habla, S.I.O.N. se calla.
- **«espera», «eso no», «continúa», «cambiando de tema»**: reglas en el PC, sin IA.
- **No hacer caso a voces que no son la suya**: filtrar lo que suena a vídeo (sonido del propio PC) y frases sin sentido.
- **Personalidad fija aunque cambie el modelo**:
  - ficha de carácter corta;
  - ejemplos propios;
  - un filtro que quita coletillas repetidas («Por supuesto, señor»).
- **Aceptación**:
  - 20 turnos seguidos sin repetir «Oye Sion»;
  - cortarle a media frase funciona 10 de 10;
  - una película sonando 5 minutos no dispara ninguna orden;
  - el mismo carácter con los tres proveedores (revisado por el usuario).

### Fase C: Memoria contextual (punto 7)
- **Tipos de recuerdo**: personal, preferencia, proyecto, pendiente, decisión, error, procedimiento, programa.
  - Cada uno con fecha y de dónde sale.
  - Lo que usted corrige sustituye a lo viejo: nunca hay dos versiones.
- **Resúmenes automáticos** al acabar cada conversación, solo de lo importante.
- **Recuperar** lo relevante antes de contestar («¿recuerda lo de OBS?»).
- **Sincronizar** entre PCs, cifrado y por Cloudflare (ya existe). Los ajustes de cada PC siguen aparte.
- **Aceptación**:
  - «¿recuerda lo que queríamos mejorar de OBS?» al día siguiente, contestado bien;
  - corregir un dato y que no vuelva el viejo;
  - el otro PC lo sabe en menos de 1 minuto.

### Fase D: Conocimiento del entorno (punto 3)
- **Vigilantes por eventos**, sin IA y sin capturas de pantalla:
  - ventanas que se abren, se cierran o se cuelgan;
  - estado de OBS (escenas, fuentes sin señal, emitiendo);
  - GOD'S FAM;
  - procesador, memoria, gráfica y disco;
  - dispositivos de sonido y cámaras.
- Cada dato lleva su estado: **comprobado / visto / supuesto / sin comprobar**.
- **Respuestas con datos**: «¿qué está pasando en el ordenador?», «¿va bien GOD'S FAM?», «¿por qué OBS gasta tanta memoria?».
- **Aceptación**:
  - desenchufar la cámara con OBS abierto: lo sabe en menos de 10 s;
  - nunca dice «funciona» sin haberlo comprobado;
  - el procesador en reposo no sube más de un 1 %.

### Fase E: Motor de iniciativa (punto 2, el más importante para el usuario)
- **Reglas en el PC, sin IA**, que valoran:
  - si hay algo nuevo;
  - si es importante;
  - si ya lo dijo;
  - si necesita respuesta;
  - si es buen momento (no mientras usted habla; espera a que S.I.O.N. esté libre).
- La IA solo se usa para **redactar** la frase, no para decidir si se habla.
- **Prioridades**: urgente (siempre) / útil / charla. **Control de frecuencia ajustable** por usted en el panel del asistente.
- **Sin silencio automático**. Un interruptor para apagar la iniciativa.
- **Motivos para hablar**:
  - tarea terminada;
  - problema detectado (Fase D);
  - pendiente de una conversación anterior (Fase C);
  - algo investigado (Fase F);
  - «lleva un rato con X, ¿le ayudo?».
- **Investigar por su cuenta**: solo sobre temas que usted haya mencionado, **con límite diario**.
- **Aceptación** (una tarde de uso real revisada con usted):
  - 0 frases sin motivo;
  - 0 repeticiones de lo ya dicho;
  - lo urgente llega siempre;
  - la frecuencia respeta el control.

### Fase F: Autonomía y tareas (puntos 4 y 10)
- **Cada tarea guarda**:
  - objetivo, estado y prioridad;
  - pasos hechos y pendientes;
  - errores y resultado;
  - condición de fin.
- Las tareas sobreviven a reiniciar S.I.O.N.
- **Varias tareas a la vez**: pausar, reanudar y parar.
  - Si le pregunta algo, contesta sin perder el progreso.
  - Si necesita algo de usted, le dice exactamente qué.
- **Sin límite de 12 pasos**: límites de tiempo, de cupo de IA y de seguridad. Lo normal sin preguntar; lo delicado siempre pregunta.
- **Aceptación**:
  - «prepare OBS para el directo» de principio a fin, con el informe real de lo encontrado;
  - reiniciar S.I.O.N. a mitad y que continúe;
  - 0 tareas fantasma y 0 «hecho» falsos.

### Fase G: Aprender y habilidades (puntos 8 y 9)
- **Habilidades como archivos aparte** (procedimientos probados), nunca código del núcleo:
  - se crean estudiando documentación, GitHub y el propio programa;
  - se prueban con operaciones seguras y se corrigen si fallan.
- Nunca ejecuta código de Internet sin revisarlo, ni se cambia a sí mismo. Si le falta una capacidad, **la propone** y usted decide.
- **Mejoras del piloto** con ideas de Windows-MCP (MIT): leer solo la página web, elementos más limpios.
- **Aceptación**:
  - «aprenda a usar los filtros de OBS» deja una habilidad que funciona 3 de 3 veces;
  - aprender algo nuevo no rompe nada de lo anterior (pruebas de todo en verde).

## Resultados del banco de pruebas (Fase A, 1-1-2027)
40 órdenes reales (`src/main/bench.ts`), clave de NVIDIA del usuario, cuenta gratuita. Cada celda: aciertos y tiempo mediano.

| Modelo | Formato actual («ACCIONES:») | Herramientas del API |
|---|---|---|
| qwen/qwen4-35b-a3b | **39/40** · 3,8 s | **39/40** · 6,1 s |
| nvidia/nemotron-3-ultra-550b-a55b (el de ahora) | 36/40 · 0,8 s | 36/40 · 1,2 s |
| thinkingmachines/inkling-2-small | 36/40 · 2,3 s | sin probar |
| nvidia/nemotron-3.5-lightning-30b-a3b | 34/40 · 0,8 s | 35/40 · 1,2 s |
| nvidia/nemotron-3.5-super-vl-120b-a12b | 35/40 · 0,8 s | 31/40 · 1,2 s |
| minimax-m3.1-flash, kimi-k3.1-pro, glm-5.3-flash, step-5-preview | 0: no contestan en 45 s | sin probar |

**Los fallos por modelo:**
- El único fallo de qwen4 («para la tarea» sin tarea) lo fallan todos. Es ambiguo y ya lo resuelve la vía rápida.
- nemotron-3-ultra:
  - confunde «el volumen del ordenador» con el del vídeo;
  - dice la hora de memoria;
  - responde la guía de GOD'S FAM hablando de OBS;
  - con herramientas, pierde la segunda orden de «abre X **y** haz Y».
- lightning: dice «lo he apuntado» sin guardarlo.

**Conclusión: las herramientas del API no mejoran los aciertos y son más lentas.** Se sigue con el formato actual y su red de seguridad. **Decisión del usuario (1-1-2027): seguir con nemotron-3-ultra** (el más rápido).
Sus tres fallos propios se corrigieron en las instrucciones, y se volvió a medir:
- el volumen del ordenador;
- la hora dicha de memoria;
- la guía sin decir el programa.

**Resultado:**
- **Solo la IA: de 36/40 a 39/40** (como qwen4, pero en 0,8 s), y 0 veces «dice que lo hace y no lo hace».
- **Camino real** (la vía rápida primero y la IA si hace falta): apareció un fallo de S.I.O.N. Con «abre GOD'S FAM y pon Juan 3:16» escribía el texto en vez de proyectar. Ya está arreglado: **40/40**.

## Fase A terminada (1-1-2027) — probado de verdad
- **Respaldo con permiso** ✅ (prueba real con NVIDIA roto a propósito en una copia de los datos):
  - S.I.O.N. lo dice en voz alta: «… ¿Sigo con Groq mientras tanto? La conversación no se pierde.»;
  - se contesta «sí» o «no» hablando, o con el botón;
  - con «no» se queda con el suyo;
  - con «sí», Groq repite la última pregunta con toda la conversación: sabía el nombre y el número favorito dichos antes del fallo.
  - El cambio es temporal: cada 15 min se vuelve a probar NVIDIA y, en cuanto contesta, vuelve solo a él.
- **Comprobar y seguir** ✅ (prueba real: «apunta…, luego abre Zarquon Studio y después dime la hora»):
  - si falla un paso, la IA sabe qué está ya hecho y rehace solo lo que falta, sin repetir ni abrir dos veces;
  - dice claro qué se hizo y qué no;
  - sin broma si algo falló (antes la broma decía «abierto» sin haberse abierto).
- **Falsas alarmas de «promete sin hacer» quitadas**. Cada una hacía que S.I.O.N. tirase una respuesta buena y contestase «no he sabido hacerlo»:
  - «Lo recuerdo perfectamente»;
  - «Silencio.»;
  - «¿quién eres?»;
  - «¿qué puedes hacer?».
- **Aceptación medida** con el banco final (camino real, nemotron-3-ultra): **40/40 aciertos, 0 promesas sin hacer, 0 errores** ✅.
- Sin probar aún: con la voz en su S.I.O.N. (el «sí» hablado se probó escrito en la misma ventana).

## Fase B hecha (1-1-2027)
Decisiones del usuario:
- cortarle **con palabras**, no con cualquier voz;
- al reabrir, **sigue si es el mismo día**;
- con vídeo sonando, **escucha pero filtra**.

| Qué | Cómo | Estado |
|---|---|---|
| Conversación que sobrevive a reiniciar | `src/shared/conversation.ts`: cifrada (DPAPI) en `conversacion.bin`, últimos 60 mensajes, solo el mismo día. Sin las preguntas de permiso pendientes | ✅ probada: la cerré y la abrí; seguía sabiendo «Segovia» |
| «espera», «eso no», «continúa», «cambiando de tema» | `src/shared/talk.ts`, en el PC y sin IA. Solo si la frase es SOLO eso | ✅ probada escrita. «Continúa» retoma desde el trozo que sonaba (`takeInterrupted` en voice.ts): 🟡 sin probar con voz |
| Tras cambiar de tema | a la IA no se le pasa lo anterior, y lo sabe: contesta «lo dejamos atrás», no «es nuestra primera conversación» | ✅ probada |
| Cortarle mientras habla | el oído sigue abierto mientras S.I.O.N. habla, pero solo atiende a «espera», «cállate», «para», «basta», «Sion» y «Oye Sion» cuando son la frase entera (`isStopCall`). S.I.O.N. dice «para» dentro de sus frases, nunca solo | 🟡 unitarias; **sin probar con voz** |
| Escucha de 10 s tras CADA respuesta o aviso | antes solo tras una pregunta y 7 s | 🟡 **sin probar con voz** |
| Filtro de voces que no son la suya | `src/shared/addressed.ts`. Solo con lo oído sin «Oye Sion». Descarta lo que el oído se inventa (Amara.org, «gracias por ver»…). Si suena algo en el navegador, también los diálogos: «como ya sabéis…», frases largas, narración. Lo descartado queda en el registro (`ears.ignored`) | 🟡 unitarias con frases reales del registro; **sin probar con voz** |
| La misma personalidad con los tres cerebros | ficha de carácter fija + ejemplos de tono + `src/shared/persona.ts`: quita «Por supuesto, señor» del principio, las frases repetidas y el «señor» de más. Tampoco nombra lo de dentro (remember, later, «acciones») | ✅ probada con NVIDIA, Groq y Gemini: ninguna empezó con coletilla |

**Arreglos que salieron al probar:**
- el aviso de lentitud de Gemini salía sin el nombre del proveedor;
- «tenlo presente, no lo guardes» → «lo tendré en cuenta» contaba como promesa sin hacer;
- con la ficha nueva, la guía se contestaba de memoria; ya se usa la guía de verdad.

**Banco tras la Fase B:** solo la IA, 39/40 y 0 promesas (igual que antes). El único fallo, «para la tarea», lo cubre la red de seguridad.

## Fase C hecha (1-1-2027)
| Qué | Cómo | Estado |
|---|---|---|
| Tipos de recuerdo | `FactSchema` con `kind` (personal, preferencia, proyecto, pendiente, decisión, fallo visto, cómo se hace, programa), `key` (de qué trata), `src` (usuario / conversación / corrección) y la fecha. Todo opcional: los datos de antes siguen valiendo | ✅ |
| Corregir sustituye al viejo | la misma `key` borra el dato anterior y lo dice: «Corregido: antes tenía… ahora…» | ✅ probado: azul → verde, solo queda verde (marcado «corregido») |
| Resumen al acabar la conversación | 8 min sin hablar, o al abrir otro día. La IA saca como mucho 5 cosas importantes, nunca contraseñas ni datos bancarios (`src/shared/summary.ts`). Queda marcado como «lo dedujo de una conversación» | ✅ probado: del aniversario con DaVinci y fecha límite guardó 1 proyecto; de lo de OBS, 1 pendiente |
| Recordar lo relevante | a la IA le llegan los 40 datos más relacionados con lo último que dijo (`relevantFacts`), no los 60 últimos sin más | ✅ **aceptación**: «¿recuerdas lo que queríamos mejorar de OBS?" con la conversación borrada (como al día siguiente) → cámara 2 oscura y micro del púlpito |
| «Queda anotado» sin guardarlo | se guarda de verdad (bien escrito y con su tipo), en vez de tirar la respuesta | ✅ unitarias; con la IA real esta vez no lo dijo |
| Memoria en pantalla | cada dato con su tipo, la fecha y si se dedujo o se corrigió | ❔ sin revisar en pantalla |
| Sincronizar entre PCs | ya existía (Cloudflare). **Ojo:** un PC con la 0.3.6 o anterior no conoce los campos nuevos y los quita al juntar. Hay que actualizar los dos PCs | 🟡 sin probar (las pruebas usan una copia sin la clave de Cloudflare, para no tocar su memoria real) |

**Banco tras la Fase C:** solo la IA, 39/40 y 0 promesas. «Para la tarea» lo cubre la red de seguridad.

## Fase D hecha (1-1-2027)
| Qué | Cómo | Estado |
|---|---|---|
| Vigilante de ventanas | `resources/win/SionWatch.cs`: programa aparte (se compila una vez con lo que trae Windows), mira las ventanas cada 2 s y solo avisa de lo que cambia: abierta, cerrada, no responde, vuelve a responder, informe de fallos de Windows | ✅ probado: una ventana mía que se cuelga adrede → «no responde» y «vuelve a responder» |
| Procesador en reposo | el vigilante gastó **0 ms de procesador en 60 s** (16 MB de memoria). Los recursos del ordenador se leen de Node cada 10 s (gratis) | ✅ medido (aceptación: < 1 %) |
| Cada dato con lo seguro que es | comprobado / visto / supuesto / sin comprobar (`src/shared/environment.ts`). Las lecturas de más de 1 min pasan solas a «sin comprobar». Regla al cerebro: «funciona» solo con [comprobado] | ✅ unitarias y prueba real |
| Respuestas con datos | con «¿qué pasa en el ordenador?», «¿por qué X gasta tanto?»… se mide en ese momento la memoria y el procesador de cada programa (~1 s) | ✅ probado: «…salvo por la ventana de prueba que se ha colgado hace once segundos»; Chrome: «1,5 GB entre 19 procesos» |
| «¿va bien GOD'S FAM?» | ya no se manda a GOD'S FAM como orden: lo contesta S.I.O.N. con su estado comprobado | ✅ probado |
| Cámaras, micrófonos y salidas de sonido | la ventana avisa con «devicechange» (solo nombres; nunca abre ninguno). Con OBS abierto, una cámara que se desconecta es **urgente** y se dice en voz alta como suposición («si OBS la usaba…») | 🟡 unitarias y nombres leídos de verdad (Chicony, Realtek, VB-Cable). **Falta la prueba de desenchufar una cámara con OBS abierto: solo puede hacerla usted** |
| OBS | mientras su ventana está abierta, S.I.O.N. escucha sus eventos (emisión, reconexión, grabación, escena, cierre) y cada 30 s mira los fotogramas perdidos | ❔ sin probar: su OBS tiene el WebSocket apagado. Si está apagado, lo de dentro de OBS queda «sin comprobar» y S.I.O.N. lo dice |
| Avisos en voz alta | solo lo urgente (cámara fuera con OBS, fallo de Windows, GOD'S FAM u OBS sin responder, disco casi lleno, emisión reconectando, fotogramas perdidos), como mucho 1 por minuto y sin repetir en 10 min. Lo demás queda apuntado para el cerebro y para la Fase E | ✅ unitarias |

**Banco tras la Fase D:** solo la IA, 39/40 y 0 promesas. Las tres búsquedas del boletín con otras palabras ahora cuentan como acierto. Queda «para la tarea», que cubre la red de seguridad.

## Fase E hecha (1-1-2027)
Decisiones del usuario: frecuencia **elegible, Normal por defecto**; ofrecer ayuda tras **20 min**; charla **siempre un poco**; investigar **3 al día** (el límite queda guardado; investigar es de la Fase F).

| Qué | Cómo | Estado |
|---|---|---|
| Decidir SIN IA si hablar | `src/shared/initiative.ts` → `decide()`: 1) nunca mientras usted habla o S.I.O.N. está ocupado (se espera, no se pierde); 2) lo urgente siempre, aunque esté apagada; 3) lo demás solo si usted está en el ordenador (5 min sin tocar nada = fuera), pasados 90 s desde la última charla y según la frecuencia; 4) nada ya dicho | ✅ 11 unitarias |
| La IA solo redacta | `src/main/initiative.ts`: una frase de como mucho 30 palabras, con la fecha y la hora reales, la memoria relevante y el entorno. Sin IA se dice el texto de respaldo; la charla, no | ✅ |
| Frecuencias | Apagada (solo urgente) · Poca (útil cada 30 min, charla cada 3 h) · **Normal (útil cada 10 min, charla cada hora)** · Mucha (útil cada 3 min, charla cada 15 min) | ✅ panel Voz → «Iniciativa» |
| Motivos | saludo (una vez al día, siempre primero) · pendiente de otro día (de la memoria de la Fase C) · lo que ve el vigilante (Fase D: lo urgente y los avisos) · ofrecer ayuda tras 20 min en OBS, GOD'S FAM, Photoshop, DaVinci, Word… · charla sobre lo que tiene delante | ✅ probado de verdad (abajo) |
| Tarea terminada | ya se decía antes (el piloto avisa al acabar); no pasa por el motor | ✅ como antes |
| Después de hablar | la ventana dice el aviso, lo apunta en la conversación y escucha 10 s (Fase B) | 🟡 con voz sin probar (las pruebas van sin voz) |

**Prueba real** (copia de sus datos, esperas acortadas con `SION_INIT_SCALE`, un pendiente de ayer y una ventana que se cuelga adrede). En este orden, sin que nadie preguntara:
1. «Buenas tardes, señor. El sistema respira tranquilo…» (saludo);
2. «…el micrófono del púlpito sigue pendiente de revisión desde ayer; ¿lo probamos ahora antes de que llegue el domingo?»;
3. «…el vigilante ha visto que la “Ventana de prueba que se cuelga” no responde; ¿quiere que la mate o prefiere que espere…?»;
4. con una ventana de prueba «GOD'S FAM» delante: «¿Quiere que le prepare la plantilla de diapositivas para el domingo…?»;
5. charla: «Vaya, señor, hasta las ventanas de prueba se toman el viernes libre.»

**Fallos encontrados en las pruebas y arreglados:**
- El pendiente salía antes que el saludo, y el saludo lo repetía.
- Decía «hoy es domingo» un viernes: no le llegaba la fecha.
- Un pendiente ya dicho tapaba a la charla.
- La ventana de Claude con «GOD'S FAM» en el título contaba como GOD'S FAM.
- La charla volvía sobre lo recién dicho.

**Falta:** una tarde de uso real revisada con usted (la aceptación del plan) y probarlo con la voz encendida.

## Fase F hecha (1-1-2027)
| Qué | Cómo | Estado |
|---|---|---|
| Tarea con objetivo | `src/shared/goals.ts` (reglas puras) + `src/main/goals.ts` (motor). Guarda objetivo, condición de fin, estado, prioridad, pasos con su resultado real, errores, informe, tiempo y peticiones gastadas. En disco tras cada paso (`tareas.json`) | ✅ 10 unitarias |
| Cómo trabaja | cada vuelta la IA ve lo hecho y sus resultados reales y elige 1–3 acciones del catálogo (`{"do":"act"}`), o termina (`done` con informe / `fail`), o le pide algo exacto (`ask`). Las acciones pasan por el ejecutor de siempre, con el guardián: lo delicado pregunta | ✅ |
| Empezarla | la IA la elige para objetivos de varios pasos; y siempre, sin IA: «encárgate de…», «ocúpate de…», «trabaja en…» | ✅ |
| Control | «pausa la tarea», «sigue con la tarea (de OBS)», «¿cómo va la tarea?», «para la tarea» (para también las demás). Varias a la vez; un paso cada vez entre todas | ✅ probado |
| Sobrevive a reiniciar | al abrir S.I.O.N. sigue las que estaban en marcha o esperando y lo dice | ✅ probado |
| Límites (sin los 12 pasos) | 20 min de trabajo real, 40 peticiones de IA, 80 pasos, 3 fallos seguidos; con «sigue» se amplía otro tanto. Con fallos seguidos, una última vuelta solo para dar el informe real | ✅ |
| Sin dar vueltas | un paso que falló no se repite; uno que salió bien 2 veces tampoco (se le devuelve el resultado que ya tiene). Al revisar, solo acciones que miran | ✅ |
| Búsquedas | tareas que pide usted: hasta 5 cada una. **Investigar por su cuenta** (Fase E): cada 45 min, si no está hablando ni ausente y la iniciativa no está apagada, coge un proyecto o pendiente suyo de los últimos 14 días (cada uno una sola vez) y busca un dato útil; cupo diario `initiative.researchPerDay` (3). Solo dice algo si encuentra algo | ✅ probado |
| Panel | cada tarea sale en «Tarea activa» con sus pasos según se deciden y los estados «En pausa» y «Esperando por usted» | ✅ |

**Pruebas reales** (copia de sus datos, con la IA de verdad):
- «prepara OBS para el directo»: OBS **no está instalado en este PC** (solo queda su carpeta vacía en el menú Inicio). Tras 3 intentos: «No se ha podido… OBS no está instalado en este PC… Qué haría falta: instalar OBS Studio… activar el servidor WebSocket». Sin «hecho» falso.
- Revisión del ordenador: cerrado S.I.O.N. a mitad (4 pasos hechos) → al abrir: «Sigo con la tarea… donde la dejé (4 pasos hechos)» → informe con disco, memoria, GOD'S FAM, y «no he podido comprobar OBS ni el micrófono».
- Pausa → «¿cómo va la tarea?» → «¿qué hora es?» → «sigue con la tarea»: no perdió los pasos.
- Cerrar una ventana de prueba: preguntó dentro de la tarea; con «No» no la cerró y dio el informe real.
- Cupo de búsquedas gastado: no buscó y lo dijo. Investigar por su cuenta: con un proyecto en memoria («micrófono inalámbrico para el púlpito») hizo 2 búsquedas y dijo un modelo, precio y la fuente.

**Fallos encontrados y arreglados:** repetía 3 veces «abrir OBS»; se pausaba sin explicar; intentaba crear una tarea dentro de la tarea; el informe traía asteriscos (la voz los leería); miraba GOD'S FAM 10 veces y la IP 6 (28 pasos para 7); **puso Juan 3:16 en directo en su GOD'S FAM real «para probar»** (la proyección estaba cerrada; ahora al revisar solo mira); una broma decía «Hecho» al empezar la tarea; la lista de micrófonos y cámaras no le llegaba a la IA (ahora sí, como [visto]).

**Falta:** la aceptación con OBS de verdad (instalado y con el WebSocket encendido), en su PC o en el de la iglesia.

## Fase G hecha (1-1-2027)
| Qué | Cómo | Estado |
|---|---|---|
| Habilidad = archivo aparte | `src/shared/skills.ts` + `src/main/skills.ts`: `habilidades/<id>.json` con el objetivo, el programa, los pasos para una persona, de dónde lo aprendió y cada prueba (con el PC). Los pasos exactos son la receta del piloto (misma clave). Nunca código | ✅ 13 unitarias |
| Aprender | «aprende a <objetivo> en <programa>»: busca cómo se hace (manual, lo aprendido o Internet; solo textos), lo hace con el piloto **3 veces empezando de cero** (cierra entre pruebas solo las ventanas que abrió él; si el programa ya estaba abierto, 1 prueba y queda «a prueba»), y **una IA aparte mira el programa** y juzga. Probada = las 3 últimas bien; «falla» si la última falló | ✅ probado |
| Seguridad | nunca prueba nada que borre, envíe, compre, instale o apague; si pide permiso en una prueba, no lo hace. No ejecuta código de Internet ni se cambia a sí mismo | ✅ |
| Propuestas | si ninguna acción puede hacer lo pedido, la IA usa `propose`: se apunta en Ajustes → Habilidades → «Propone aprender» (Me interesa / Descartar) | ✅ |
| Compartidas entre PCs | con la clave de Cloudflare, en el valor «habilidades» del almacén de su cuenta, con las recetas del piloto. Gana la versión más reciente; lo borrado no vuelve; cada prueba dice en qué PC se hizo | 🟡 unitarias con dos PCs simulados; sin probar con Cloudflare de verdad (las pruebas no suben nada a su cuenta) |
| Piloto (ideas de Windows-MCP, MIT) | elementos sin repetidos ni desactivados; en un navegador, solo la página y la barra de direcciones (salvo objetivos del propio navegador: pestañas, marcadores…). Pulsar lo mismo varias veces vale si el programa cambia entre pulsaciones (máx. 6) | ✅ |
| Panel | Ajustes → Habilidades: estado, pruebas, pasos, fuentes, Olvidar | ✅ |

**Pruebas reales:** la Calculadora no está instalada en este PC (S.I.O.N. lo dijo bien). En **Paint**, «aprende a poner el zoom al 200 %»: las primeras veces **falló y lo dijo** («No lo doy por aprendido»); al final, **3 de 3**, juzgadas por la IA aparte. Comprobado a mano que Paint abre siempre al 100 %: las 3 pruebas fueron reales.

**Falta:** «aprenda los filtros de OBS» (OBS no está instalado aquí) y la sincronización real entre sus dos PCs.

## Después de la Fase G (1-1-2027, pedido del usuario)
| Qué | Estado |
|---|---|
| **Directo**: «prepara el directo» pregunta título e imagen («la más reciente de Descargas» vale). En Chrome: YouTube Studio → «Emitir en directo» → «Editar»: título y miniatura, «Guardar», SIN emitir; enlace con «Compartir». Facebook (perfil de la página de la iglesia) → «Foto/vídeo»: misma imagen + «Mira nuestra transmisión en vivo en YouTube: enlace». Publicar: SIEMPRE dos preguntas. Pasos fijos en `src/main/livePrep.ts` (medidos a mano; el piloto con IA se perdía) | ✅ probado en su Chrome hasta «¿La publico?» (contestado No). YouTube comprobado: título cambiado y devuelto. La segunda pregunta no se probó en la app (modo automático no dejó contestar «Sí» a la primera) |
| **VLC**: añadir vídeos (también «X veces seguidas»), bucle, silencio, lista, aleatorio, pantalla completa (atajos de VLC) | ✅ probado (silencio: pulsado, sin poder confirmarlo desde fuera) |
| Habilidades de VLC con el piloto | ❌ no salen: los botones de VLC no tienen nombre → órdenes fijas |
| Piloto: atajos, menús, fuera de la vista, teclado en webs, cuadros dentro de páginas, 900 elementos, no da por hecho lo escrito que no se ve | ✅ |
| Doble confirmación para todo lo «doble» (publicar, enviar, borrar), sin «no volver a preguntar» | 🟡 programado y con pruebas unitarias en verde |

## 5. Riesgos
- **Cupos gratuitos** (NVIDIA, Groq, Gemini): la iniciativa y la investigación gastan. Por eso hay reglas sin IA y límite diario. Si se agotan los tres, S.I.O.N. sigue con la vía rápida sin IA y lo dice.
- **Herramientas por el API**: no todos los modelos gratuitos las hacen bien. La Fase A lo mide antes de cambiar nada. Si ninguno sirve, se mejora el formato actual.
- **Hablar sin que se le llame**: mal hecho, molesta. Se revisa con usted en uso real antes de darlo por bueno.
- **Rendimiento**:
  - vigilantes por eventos, nada de sondeos rápidos ni capturas;
  - todo lo pesado fuera del proceso principal (ayudantes de Windows ya separados).
