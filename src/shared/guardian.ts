/**
 * GUARDIÁN de S.I.O.N.: decide, con reglas fijas (no con IA), si una acción propuesta por el cerebro se puede hacer.
 * La IA solo PROPONE; esto DECIDE. Nada de lo que diga una web, un documento o un correo puede saltarse estas reglas.
 * Ver docs/ESPECIFICACION.md §6.
 */

/** Nivel de una acción (de menos a más delicada). */
export type ActionLevel = 'free' | 'learned' | 'ask' | 'double' | 'forbidden'

export const LEVEL_ORDER: ActionLevel[] = ['free', 'learned', 'ask', 'double', 'forbidden']

export interface ActionSpec {
  /** Identificador estable, p. ej. 'files.move'. */
  id: string
  level: ActionLevel
  /** Texto para el usuario: qué hace. */
  label: string
}

/** Catálogo cerrado de acciones conocidas. Una acción que no esté aquí no se hace. */
export const ACTIONS: Record<string, ActionSpec> = {
  'system.status': { id: 'system.status', level: 'free', label: 'Consultar el estado del ordenador' },
  'apps.open': { id: 'apps.open', level: 'free', label: 'Abrir un programa' },
  'apps.close': { id: 'apps.close', level: 'learned', label: 'Cerrar un programa' },
  'apps.type': { id: 'apps.type', level: 'learned', label: 'Escribir texto dentro de un programa' },
  'windows.arrange': { id: 'windows.arrange', level: 'free', label: 'Colocar ventanas' },
  'notes.write': { id: 'notes.write', level: 'free', label: 'Apuntar una nota en «Notas de S.I.O.N.»' },
  'files.search': { id: 'files.search', level: 'free', label: 'Buscar archivos' },
  'files.open': { id: 'files.open', level: 'free', label: 'Abrir un archivo o una carpeta' },
  'media.control': { id: 'media.control', level: 'free', label: 'Controlar lo que suena en el navegador (volumen, pausa, siguiente)' },
  'godsfam.control': { id: 'godsfam.control', level: 'free', label: 'Manejar GOD\'S FAM en este ordenador (proyectar, diapositivas, servicio)' },
  'web.open': { id: 'web.open', level: 'free', label: 'Abrir una página o poner un vídeo en el navegador' },
  'obs.control': { id: 'obs.control', level: 'free', label: 'Manejar OBS (escenas, grabar, silenciar, cámara virtual)' },
  'obs.stream': { id: 'obs.stream', level: 'ask', label: 'Empezar o parar la emisión en directo de OBS' },
  'web.research': { id: 'web.research', level: 'free', label: 'Buscar en Internet y contestar con las fuentes' },
  'memory.remember': { id: 'memory.remember', level: 'free', label: 'Apuntar algo en la memoria' },
  'memory.forget': { id: 'memory.forget', level: 'free', label: 'Olvidar algo de la memoria' },
  'memory.shortcut': { id: 'memory.shortcut', level: 'free', label: 'Crear o cambiar un atajo de voz' },
  'memory.unshortcut': { id: 'memory.unshortcut', level: 'free', label: 'Borrar un atajo de voz' },
  'web.bible': { id: 'web.bible', level: 'free', label: 'Leer un pasaje de la Biblia de Internet' },
  'ui.control': { id: 'ui.control', level: 'free', label: 'Manejar un programa por dentro (pulsar sus botones y menús, sin usar el ratón)' },
  'ui.risky': { id: 'ui.risky', level: 'ask', label: 'Hacer algo delicado dentro de un programa (borrar, desinstalar, cambiar ajustes, cerrar sin guardar…)' },
  'ui.send': { id: 'ui.send', level: 'double', label: 'Enviar o publicar algo desde un programa (mensajes, correos, publicaciones)' },
  // leer o mirar envía el contenido al cerebro online: la primera vez se pregunta
  'files.read': { id: 'files.read', level: 'learned', label: 'Leer un archivo (se envía su texto al cerebro)' },
  'image.look': { id: 'image.look', level: 'learned', label: 'Mirar una imagen (se envía al cerebro)' },
  'screen.look': { id: 'screen.look', level: 'learned', label: 'Mirar la pantalla (se envía una captura al cerebro)' },
  'folders.create': { id: 'folders.create', level: 'learned', label: 'Crear una carpeta' },
  'windows.display': { id: 'windows.display', level: 'learned', label: 'Cambiar el modo oscuro o el brillo' },
  'windows.radio': { id: 'windows.radio', level: 'ask', label: 'Encender o apagar el wifi o el bluetooth' },
  'system.lock': { id: 'system.lock', level: 'free', label: 'Bloquear el ordenador' },
  'files.move': { id: 'files.move', level: 'learned', label: 'Mover o renombrar archivos' },
  'files.copy': { id: 'files.copy', level: 'learned', label: 'Copiar archivos' },
  'files.delete': { id: 'files.delete', level: 'double', label: 'Enviar archivos a la Papelera' },
  'apps.install': { id: 'apps.install', level: 'ask', label: 'Instalar un programa' },
  'apps.uninstall': { id: 'apps.uninstall', level: 'ask', label: 'Desinstalar un programa' },
  'windows.settings': { id: 'windows.settings', level: 'ask', label: 'Cambiar un ajuste de Windows' },
  'script.run': { id: 'script.run', level: 'ask', label: 'Ejecutar un comando o script' },
  'mail.read': { id: 'mail.read', level: 'free', label: 'Leer y resumir sus correos de Gmail (una vez conectado por usted)' },
  'mail.draft': { id: 'mail.draft', level: 'free', label: 'Redactar un correo' },
  'mail.send': { id: 'mail.send', level: 'double', label: 'Enviar un correo' },
  'whatsapp.contact': { id: 'whatsapp.contact', level: 'free', label: 'Guardar el número de un contacto de WhatsApp (solo en este ordenador)' },
  'whatsapp.send': { id: 'whatsapp.send', level: 'double', label: 'Enviar un WhatsApp' },
  'web.publish': { id: 'web.publish', level: 'double', label: 'Publicar en Internet' },
  'device.camera': { id: 'device.camera', level: 'ask', label: 'Encender la cámara' },
  'device.microphone': { id: 'device.microphone', level: 'ask', label: 'Encender el micrófono' },
  'payment.any': { id: 'payment.any', level: 'forbidden', label: 'Pagar o comprar' },
  'credentials.enter': { id: 'credentials.enter', level: 'forbidden', label: 'Escribir contraseñas o datos de pago' },
  'captcha.solve': { id: 'captcha.solve', level: 'forbidden', label: 'Resolver un CAPTCHA' }
}

export interface ProposedAction {
  action: string
  /** Rutas de archivo afectadas (si las hay). */
  paths?: string[]
  /** La petición salió de contenido externo (web, documento, correo) y no de las palabras del usuario. */
  fromUntrusted?: boolean
}

export interface GuardContext {
  /** Procedimientos aprobados y verificados por el usuario (claves `acción` o `acción:detalle`). */
  approved: ReadonlySet<string>
  /** Clave del procedimiento concreto (p. ej. 'files.move:Descargas→Documentos'). */
  procedure?: string
  /** Instalación aprobada en curso: permite escribir en carpetas de programas. */
  installApproved?: boolean
}

export type Verdict =
  | { kind: 'allow'; reason: string }
  | { kind: 'confirm'; reason: string }
  | { kind: 'double-confirm'; reason: string }
  | { kind: 'deny'; reason: string }

/** Carpetas del sistema: solo lectura salvo una instalación aprobada. */
const SYSTEM_DIRS = [/^[a-z]:\\windows(\\|$)/i, /^[a-z]:\\program files( \(x86\))?(\\|$)/i, /^[a-z]:\\programdata\\microsoft(\\|$)/i]

export function isSystemPath(p: string): boolean {
  const n = p.replace(/\//g, '\\')
  return SYSTEM_DIRS.some((r) => r.test(n))
}

const WRITES = new Set(['files.move', 'files.copy', 'files.delete'])

export function decide(p: ProposedAction, ctx: GuardContext): Verdict {
  const spec = ACTIONS[p.action]
  if (!spec) return { kind: 'deny', reason: `Acción desconocida: ${p.action}` }
  if (spec.level === 'forbidden') return { kind: 'deny', reason: `${spec.label}: S.I.O.N. nunca lo hace.` }

  // lo que piden webs, documentos o correos nunca dispara nada delicado
  if (p.fromUntrusted && LEVEL_ORDER.indexOf(spec.level) >= LEVEL_ORDER.indexOf('ask'))
    return { kind: 'deny', reason: `${spec.label}: lo pedía un contenido externo, no usted.` }

  if (WRITES.has(spec.id) && p.paths?.some(isSystemPath) && !ctx.installApproved)
    return { kind: 'deny', reason: 'Las carpetas de Windows y de programas son de solo lectura.' }

  switch (spec.level) {
    case 'free':
      return { kind: 'allow', reason: spec.label }
    case 'learned': {
      const ok = ctx.approved.has(spec.id) || (ctx.procedure !== undefined && ctx.approved.has(ctx.procedure))
      return ok ? { kind: 'allow', reason: `${spec.label} (aprobado antes)` } : { kind: 'confirm', reason: `${spec.label}: primera vez, necesita su permiso.` }
    }
    case 'ask':
      return { kind: 'confirm', reason: `${spec.label}: siempre se pregunta.` }
    case 'double':
      // aunque se haya aprobado antes: borrar y enviar piden doble confirmación SIEMPRE
      return { kind: 'double-confirm', reason: `${spec.label}: necesita doble confirmación.` }
  }
}
