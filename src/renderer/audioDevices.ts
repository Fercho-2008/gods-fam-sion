/**
 * Micrófono y altavoz elegidos en Ajustes (vacío = el predeterminado de Windows).
 * Se recuerdan por id y por nombre: Windows a veces cambia el id al reconectar un aparato, y así se vuelve a encontrar.
 * Si el elegido no está conectado, se usa el predeterminado (S.I.O.N. nunca se queda mudo ni sordo por eso).
 */
export interface AudioCfg {
  micId: string
  micLabel: string
  outId: string
  outLabel: string
}

export const audioCfg: AudioCfg = { micId: '', micLabel: '', outId: '', outLabel: '' }
const subs = new Set<() => void>()

export function setAudioCfg(c: Partial<AudioCfg>): void {
  Object.assign(audioCfg, c)
  subs.forEach((f) => f())
}
export function onAudioCfg(f: () => void): () => void {
  subs.add(f)
  return () => void subs.delete(f)
}

/** Aparatos reales (sin las entradas «predeterminado» y «comunicaciones», que son alias). */
export async function listDevices(): Promise<{ mics: MediaDeviceInfo[]; outs: MediaDeviceInfo[] }> {
  const all = (await navigator.mediaDevices?.enumerateDevices().catch(() => [])) ?? []
  const real = (k: MediaDeviceKind) => all.filter((d) => d.kind === k && d.deviceId !== 'default' && d.deviceId !== 'communications')
  return { mics: real('audioinput'), outs: real('audiooutput') }
}

/** id actual del aparato elegido; undefined = no hay elegido o no está conectado (se usa el predeterminado). */
async function resolve(kind: 'audioinput' | 'audiooutput', id: string, label: string): Promise<string | undefined> {
  if (!id && !label) return undefined
  const { mics, outs } = await listDevices()
  const list = kind === 'audioinput' ? mics : outs
  return (list.find((d) => d.deviceId === id) ?? (label ? list.find((d) => d.label === label) : undefined))?.deviceId
}

/** Restricciones para abrir el micrófono elegido. */
export async function micConstraints(base: MediaTrackConstraints): Promise<MediaTrackConstraints> {
  const id = await resolve('audioinput', audioCfg.micId, audioCfg.micLabel)
  return id ? { ...base, deviceId: { exact: id } } : base
}

type SinkCtx = AudioContext & { sinkId?: string; setSinkId?: (id: string) => Promise<void> }

/** Hace que el audio de S.I.O.N. salga por el altavoz elegido (o el predeterminado). */
export async function applySink(ac: AudioContext): Promise<void> {
  const c = ac as SinkCtx
  if (!c.setSinkId) return
  const want = (await resolve('audiooutput', audioCfg.outId, audioCfg.outLabel)) ?? ''
  if ((c.sinkId ?? '') === want) return
  await c.setSinkId(want).catch(() => c.setSinkId?.('').catch(() => {}))
}
