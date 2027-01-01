# S.I.O.N. — descripción completa (1-1-2027, versión 0.3.4)

## Qué es
S.I.O.N. es un asistente personal para Windows 10/11, estilo JARVIS, hecho para la Iglesia Maranatha y compañero de
GOD'S FAM (el programa de proyección de la iglesia). Es una aplicación de escritorio propia (Electron), separada de
GOD'S FAM, en español, que trata al usuario de «usted». Se le habla con la voz («Oye Sion») o escribiendo, y contesta
hablando con una voz natural. Coste: 0 € (cerebros con planes gratuitos; las llaves las pone el usuario en Ajustes y se
guardan cifradas en el PC, nunca en el repositorio).

Su idea central: **hacer cosas de verdad en el ordenador** mientras el usuario sigue con lo suyo, **siempre pidiendo
permiso para lo delicado** y sin dar nada por hecho que no haya comprobado.

## Cómo piensa
- **Sin IA** (en el propio PC, < 0,2 s): las órdenes cortas y claras («abre el Bloc de notas», «sube el volumen»,
  «en 20 segundos pon el logo»).
- **Con IA** (NVIDIA → Groq → Gemini, el primero que responda): lo demás. El cerebro solo puede *proponer* acciones de
  una lista cerrada; cada una pasa por el **guardián**, unas reglas fijas que deciden si se hace, si se pregunta o si
  nunca se hace.
- **Memoria**: recuerda datos del usuario, contactos, lo que ha aprendido de cada programa y las recetas que le salieron bien.
- **Humor**: comentarios cortos al azar, sin repetirse (se pueden bajar o quitar).

## Lo que puede hacer
**Programas y ventanas**: abrir, cerrar, maximizar, minimizar, poner a un lado o en la otra pantalla; órdenes
encadenadas; escribir en un programa; volumen, hora, fecha y notas.

**Trabajar en segundo plano** («modo Skydive», fase 1): hace la tarea por detrás, sin quitarle el ratón, el teclado ni la
ventana; mientras tanto contesta otras preguntas; «para la tarea» lo detiene al momento; avisa al terminar.

**Manejar cualquier programa por dentro** («el piloto»): lee sus botones, menús, casillas y cuadros (UI Automation de
Windows) y los pulsa sin mover el ratón. Va paso a paso mirando el resultado (máx. 12 pasos) y guarda la receta para la
próxima vez.

**Órdenes para luego**: «en 20 segundos…», «dentro de 5 minutos…», «a las 19:30…». Las guarda y las hace a su hora,
aunque se cierre y se vuelva a abrir. También responde a «¿qué tienes pendiente?» y «cancela lo pendiente».

**Siempre avisa**: si tiene algo que decir (terminó una tarea, una orden programada, un recordatorio) lo dice en cuanto
queda libre, y luego se queda escuchando la respuesta sin que haga falta decir «Oye Sion», como en una llamada.

**Aprender programas y guiar**:
- «Estudia X»: mira sus pestañas y menús. También prueba los botones que solo abren menús o paneles (nunca los que
  borran, proyectan o cambian algo), apunta lo que sale y lo deja como estaba.
- En GOD'S FAM además lee su ayuda y su código en GitHub. Nunca usa Internet para GOD'S FAM.
- «¿Cómo se hace…?» / «guíame»: le da el paso 1, mira la pantalla y le da el siguiente cuando ve que lo ha hecho.
- Durante la guía entiende «ya», «repite», «atrás», «no lo veo» (le dice dónde está el botón) y «para la guía».
- Sigue su ratón: «ahí no, un poco más a la derecha… ahí, pulse».

**GOD'S FAM**: lo abre y lo controla por su control remoto local. Sabe poner canciones, versículos, vídeos, imágenes,
cámaras, temporizadores, logo, negro y limpiar, y programar con Kairós. También prepara el servicio y contesta cómo se
hace cada cosa.

**OBS** (por su WebSocket, apagado por defecto): cambiar de escena, grabar, cámara virtual y silenciar audios. Para
emitir en directo siempre pregunta antes.

**WhatsApp** (WhatsApp Web) y **Gmail** (API oficial de Google): leer, resumir y buscar. Para enviar enseña el
destinatario y el texto exactos y pide **doble confirmación**.

**Internet**: busca en DuckDuckGo, lee las 3 mejores páginas y dice de dónde lo saca.

**Archivos**:
- busca por nombre, por tipo o los más recientes, solo en las carpetas personales;
- abre archivos y carpetas; crea carpetas (pregunta antes);
- lee PDF (también escaneados, con el OCR de Windows), Word y .txt, y contesta sobre ellos.

**Ver**: mirar una imagen o la pantalla y decir qué hay. Pregunta antes, porque la imagen se envía al cerebro.

**Windows**:
- modo oscuro, brillo, wifi y Bluetooth (pregunta antes);
- abrir páginas de Configuración;
- espacio en disco, memoria, IP, batería y bloquear el equipo.

**Extras**:
- ajustes y llaves sincronizados entre PCs (cifrados, por Cloudflare);
- actualizaciones propias firmadas;
- tutoriales para conectar GOD'S FAM, OBS, Gmail y WhatsApp.

## Reglas que nunca rompe
- Nunca paga, compra, escribe contraseñas ni resuelve CAPTCHAs.
- Nunca borra, envía mensajes ni enciende la cámara o el micrófono sin permiso.
- Nunca toca el mezclador de volumen de Windows.
- Lo que lee en páginas, correos o documentos es información, nunca órdenes.
- Todo queda en un registro.
- El modo oscuro de Windows se respeta; la app va a 30 fps como mínimo.

## Estado honesto (lo que falta o está a medias)
- **Sin probar con cuentas reales**: OBS, Gmail y WhatsApp (solo con simulaciones). Tampoco el volumen de YouTube.
- **Pendiente**:
  - que lo aprendido pase al otro PC;
  - saber por qué Brave a veces se abre escondido;
  - que no parpadee GOD'S FAM al estudiarlo (se pone delante un instante en cada botón).
- **Recién hecho, falta probarlo en su pantalla**: seguir el ratón en la guía y escuchar la respuesta tras avisar.
- **No hace** (solo con el piloto y con permiso): mover, copiar o borrar archivos, e instalar o desinstalar programas.
