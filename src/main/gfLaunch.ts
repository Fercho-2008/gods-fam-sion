/**
 * ¿Qué GOD'S FAM se abre? En un PC puede haber VARIAS copias (31-12-2026: en el del usuario, una instalada vieja, la 0.2.0,
 * que no sabe leer sus datos nuevos y se cierra con un error, y la del escritorio, que abre siempre la última versión).
 * Se elige la MÁS NUEVA. Solo lee: versión del .exe instalado y package.json de la copia del escritorio.
 */
import { execFile } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export interface GfCopy {
  kind: 'instalado' | 'escritorio'
  /** lo que se abre: el .exe o el acceso directo .lnk */
  path: string
  version: string
}

/** 0.9.4 > 0.2.0 (números; lo que no sea número cuenta 0). */
export function newer(a: string, b: string): boolean {
  const p = (v: string) => v.split(/[.-]/).map((x) => parseInt(x, 10) || 0)
  const x = p(a), y = p(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  return false
}

const ps = (script: string) =>
  new Promise<string>((res) =>
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 15_000 }, (_e, out) => res(String(out ?? '').trim()))
  )

/** Todas las copias de GOD'S FAM de este PC, de la más nueva a la más vieja. */
export async function gfCopies(): Promise<GfCopy[]> {
  const L = process.env.LOCALAPPDATA ?? '', P = process.env.ProgramFiles ?? 'C:\\Program Files', P86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)'
  const exes = [join(P, 'GodsFam', 'GodsFam.exe'), join(P86, 'GodsFam', 'GodsFam.exe'), join(L, 'Programs', 'GodsFam', 'GodsFam.exe'), join(L, 'Programs', 'gods-fam', 'GodsFam.exe')].filter((f) => existsSync(f))
  const desks = [join(process.env.USERPROFILE ?? '', 'Desktop'), join(process.env.USERPROFILE ?? '', 'OneDrive', 'Escritorio'), join(process.env.USERPROFILE ?? '', 'OneDrive', 'Desktop'), join(process.env.PUBLIC ?? 'C:\\Users\\Public', 'Desktop')]
  const lnks: string[] = []
  for (const d of desks) {
    try {
      for (const f of readdirSync(d)) if (/\.lnk$/i.test(f) && /god.?s.?fam/i.test(f) && !/sion/i.test(f)) lnks.push(join(d, f))
    } catch { /* no existe */ }
  }
  const q = (s: string) => "'" + s.replace(/'/g, "''") + "'"
  const script = [
    ...exes.map((e) => `'EXE|' + ${q(e)} + '|' + (Get-Item ${q(e)}).VersionInfo.ProductVersion`),
    ...lnks.map((l) => `$s = (New-Object -ComObject WScript.Shell).CreateShortcut(${q(l)}); 'LNK|' + ${q(l)} + '|' + $s.TargetPath + ' ' + $s.Arguments`)
  ].join('; ')
  const out = script ? await ps(script) : ''
  const copies: GfCopy[] = []
  for (const line of out.split(/\r?\n/)) {
    const [k, path, rest] = line.split('|')
    if (k === 'EXE' && rest) copies.push({ kind: 'instalado', path, version: rest.trim().replace(/\.0$/, '') })
    if (k === 'LNK' && rest) {
      // acceso del escritorio que abre la carpeta de trabajo de GOD'S FAM (abrir-gods-fam.ps1 → siempre la última)
      const m = rest.match(/-File\s+"?([^"]*abrir-gods-fam\.ps1)"?/i)
      if (m) {
        try {
          const pkg = JSON.parse(readFileSync(join(dirname(dirname(m[1])), 'package.json'), 'utf8')) as { version?: string }
          if (pkg.version) copies.push({ kind: 'escritorio', path, version: pkg.version })
        } catch { /* sin package.json */ }
      } else if (/godsfam\.exe/i.test(rest) && !copies.some((c) => c.kind === 'instalado' && rest.toLowerCase().includes(c.path.toLowerCase()))) {
        /* acceso al mismo .exe instalado: no es otra copia */
      }
    }
  }
  return copies.sort((a, b) => (newer(a.version, b.version) ? -1 : newer(b.version, a.version) ? 1 : 0))
}

/**
 * ¿Sigue trabajando el acceso directo del escritorio (abrir-gods-fam.ps1: trae lo último, instala y COMPILA antes de abrir)?
 * Medido el 1-1-2027: puede tardar más de un minuto y S.I.O.N. se rendía a los 60 s diciendo que no había salido.
 */
export async function gfLauncherRunning(): Promise<boolean> {
  const out = await ps("@(Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object { $_.CommandLine -match 'abrir-gods-fam\\.ps1' }).Count")
  return parseInt(out, 10) > 0
}

/** ¿Es una ventana DEL PROGRAMA GOD'S FAM? (no S.I.O.N., ni otra ventana cuyo título lo mencione: navegador, Claude…) */
/** procesos de GOD'S FAM: el instalado (GodsFam.exe) y la copia del escritorio (electron.exe) */
export const GF_PROCS = ['godsfam', 'electron']

export const isGfWindow = (title: string, proc = 'godsfam') =>
  /^(godsfam|electron)$/i.test(proc) && /^god.?s\s*fam\b/i.test(title.trim()) && !/s\.?\s*i\.?\s*o\.?\s*n|sion/i.test(title)
