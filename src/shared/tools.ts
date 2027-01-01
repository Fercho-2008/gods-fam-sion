/**
 * El catálogo de acciones como HERRAMIENTAS del API (function calling, formato OpenAI), para la Fase A del plan
 * JARVIS: con herramientas el modelo no puede decir «lo hago» sin pedir la acción (con «ACCIONES:» en el texto, sí).
 * Se sacan del mismo esquema que ya valida las acciones (CommandSchema): una sola fuente de verdad.
 */
import { z } from 'zod'
import { ACTION_CATALOG, CommandSchema, type Command } from './commands'

/** lo que dice el catálogo de esa acción: el trozo entre « · » que empieza por {"kind":"x" */
function describe(kind: string): string {
  for (const line of ACTION_CATALOG.split('\n')) {
    const i = line.indexOf(`{"kind":"${kind}"`)
    if (i < 0) continue
    const head = line.slice(0, line.indexOf(':')).trim()
    const rest = line.slice(i)
    const end = rest.indexOf(' · ', 1)
    return `${head}: ${(end > 0 ? rest.slice(0, end) : rest).slice(0, 700)}`
  }
  return kind
}

export function toolSpecs(): { type: 'function'; function: { name: string; description: string; parameters: object } }[] {
  return CommandSchema.options.map((o) => {
    const kind = (o.shape.kind as z.ZodLiteral<string>).value
    const schema = z.toJSONSchema((o as unknown as z.ZodObject<z.ZodRawShape>).omit({ kind: true }),{ target: 'draft-7', unrepresentable: 'any' }) as Record<string, unknown>
    delete schema.$schema
    return { type: 'function' as const, function: { name: kind, description: describe(kind), parameters: schema } }
  })
}

/** Lo que pidió el modelo → acciones validadas. Una mal formada sale como «invalida:x» (no se hace). */
export function toolCallsToCommands(calls: { function: { name: string; arguments: string } }[]): (Command | { kind: string })[] {
  return calls.map((c) => {
    let args: unknown = {}
    try {
      args = JSON.parse(c.function.arguments || '{}')
    } catch {
      return { kind: 'invalida:' + c.function.name }
    }
    const r = CommandSchema.safeParse({ ...(args as object), kind: c.function.name })
    return r.success ? (r.data as Command) : { kind: 'invalida:' + c.function.name }
  })
}
