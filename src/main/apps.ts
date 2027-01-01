/**
 * Programas y ventanas de Windows para las órdenes simples (abrir, cerrar, colocar, volumen).
 * - Programas: accesos directos del menú Inicio (los del usuario y los de todos) + unos cuantos de Windows.
 * - Ventanas: ayudante C# (resources/win/SionWin.cs) que PowerShell compila UNA vez en la carpeta de datos.
 *   Cada orden lanza un PowerShell corto (~0,5 s) que termina al acabar: en reposo no queda nada abierto.
 */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { BUILTIN_APPS, matchScore, type Place } from '@shared/commands'

export interface AppEntry { name: string; path: string; builtin?: boolean; proc?: string }
export interface WinInfo { h: number; title: string; proc: string; pid: number; min: boolean }

const START_DIRS = [
  join(process.env.APPDATA ?? '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  join(process.env.ProgramData ?? 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs')
]
const DESKTOP_DIRS = [join(process.env.USERPROFILE ?? '', 'Desktop'), join(process.env.USERPROFILE ?? '', 'OneDrive', 'Escritorio'), join(process.env.USERPROFILE ?? '', 'OneDrive', 'Desktop'), join(process.env.PUBLIC ?? 'C:\\Users\\Public', 'Desktop')]
// accesos que no son el programa en sí
const SKIP = /(desinstalar|uninstall|readme|l[eé]ame|help|ayuda|website|sitio web|documentation|license|licencia|release notes|manual)/i

let cache: { at: number; apps: AppEntry[] } | null = null

function walk(dir: string, out: AppEntry[], depth = 0): void {
  if (depth > 4 || !existsSync(dir)) return
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    try {
      if (statSync(p).isDirectory()) walk(p, out, depth + 1)
      else if (/\.(lnk|url)$/i.test(f) && !SKIP.test(f)) out.push({ name: f.replace(/\.(lnk|url)$/i, ''), path: p })
    } catch {
      /* sin permiso: se salta */
    }
  }
}

/** Programas de la Tienda (WhatsApp, Spotify…) que no tienen acceso directo: los da Windows con Get-StartApps. */
let storeApps: AppEntry[] = []
export async function loadStoreApps(): Promise<void> {
  try {
    const out = await helper({ op: 'startapps' })
    const list = (out ? JSON.parse(out) : []) as { Name: string; AppID: string }[] | { Name: string; AppID: string }
    storeApps = (Array.isArray(list) ? list : [list])
      .filter((a) => a?.Name && a.AppID && !SKIP.test(a.Name))
      .map((a) => ({ name: a.Name, path: 'shell:AppsFolder\\' + a.AppID }))
    cache = null
  } catch {
    /* sin la lista de Windows se usan solo los accesos directos */
  }
}

export function listApps(): AppEntry[] {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.apps
  const apps: AppEntry[] = []
  // PRIMERO los accesos del escritorio: son los que el usuario usa de verdad. Con el mismo nombre en el menú Inicio gana el
  // del escritorio (p. ej. GOD'S FAM: el del escritorio abre siempre la última versión; el del menú Inicio era una
  // instalación vieja, la 0.2.0, que ya no abre los datos y S.I.O.N. la abría)
  for (const d of DESKTOP_DIRS) walk(d, apps, 4)
  for (const d of START_DIRS) walk(d, apps)
  const names = new Set(apps.map((a) => a.name.toLowerCase()))
  for (const s of storeApps) if (!names.has(s.name.toLowerCase())) apps.push(s)
  cache = { at: Date.now(), apps }
  return apps
}

/** El programa que mejor encaja con lo dicho (o null si no hay ninguno claro). */
export function findApp(query: string, apps = listApps()): AppEntry | null {
  const q = query.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const b = BUILTIN_APPS[q]
  if (b) return { name: b.label, path: b.exe, builtin: true, proc: b.proc }
  let best: AppEntry | null = null
  let score = 0
  for (const a of apps) {
    const s = matchScore(query, a.name)
    if (s > score) {
      score = s
      best = a
    }
  }
  return score >= 40 ? best : null
}

// ---- ayudante de ventanas ----
let dataDir = ''
let srcFile = ''
let uiaFile = ''
export function initApps(data: string, resources: string): void {
  dataDir = data
  srcFile = join(resources, 'win', 'SionWin.cs')
  uiaFile = join(resources, 'win', 'SionUia.cs')
}
/** .dll con huella del código en el nombre: se recompila solo cuando el código cambia */
const dllFor = (src: string, base: string) => join(dataDir, 'bin', `${base}-${createHash('sha1').update(readFileSync(src)).digest('hex').slice(0, 10)}.dll`)

function psScript(ui = false): string {
  const dllV = dllFor(srcFile, 'SionWin')
  // manejar programas por dentro (UI Automation): solo se carga cuando hace falta
  const uia = ui ? dllFor(uiaFile, 'SionUia') : ''
  const uiaLoad = ui
    ? `if (-not (Test-Path '${uia.replace(/'/g, "''")}')) { Add-Type -Path '${uiaFile.replace(/'/g, "''")}' -ReferencedAssemblies UIAutomationClient,UIAutomationTypes,WindowsBase -OutputAssembly '${uia.replace(/'/g, "''")}' -OutputType Library }`+'\n'+`Add-Type -Path '${uia.replace(/'/g, "''")}'`
    : ''
  return `[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ErrorActionPreference='Stop'
$dll = '${dllV.replace(/'/g, "''")}'
if (-not (Test-Path $dll)) { Add-Type -Path '${srcFile.replace(/'/g, "''")}' -ReferencedAssemblies System.Windows.Forms,System.Drawing -OutputAssembly $dll -OutputType Library }
Add-Type -Path $dll
${uiaLoad}
$a = $env:SION_ARGS | ConvertFrom-Json
switch ($a.op) {
  'list' { [SionWin]::List() }
  'watchshow' { [SionWin]::WatchShow([string]$a.procs, [int]$a.ms) }
  'fg' { [string][SionWin]::Fg() }
  'menus' { [SionWin]::Menus([long]$a.h) }
  'menudo' { [SionWin]::MenuDo([long]$a.h, [int]$a.id) }
  'escback' { [SionWin]::EscBack([long]$a.h) }
  'place' { [SionWin]::Place([long]$a.h, [string]$a.where) }
  'close' { [SionWin]::Close([long]$a.h) }
  'focus' { [SionWin]::Focus([long]$a.h) }
  'showhidden' { [SionWin]::ShowHidden([string]$a.procs, [string]$a.prefix, [string]$a.not) }
  'showhiddenof' { [SionWin]::ShowHiddenOf([string]$a.procs) }
  'volume' { [SionWin]::Volume([string]$a.vop, [int]$a.value) }
  'appvolume' { [SionWin]::AppVolume([string]$a.procs, [string]$a.vop, [int]$a.value) }
  'mediakey' { [SionWin]::MediaKey([string]$a.key) }
  # vídeo recién abierto: si se quedó parado (el navegador no arranca vídeos en ventanas ocultas), se le da a reproducir
  # antes de poner otra canción: pausa los YouTube que estén SONANDO (solo esos; devuelve cuántos)
  'uiytpauseall' { $n = 0; foreach ($h in @(([string]$a.hs).Split(',') | Where-Object { $_ } | ForEach-Object { [long]$_ })) { if ([SionUia]::YtPlay($h) -eq 'playing') { [void][SionUia]::YtButton($h, 'play'); $n++ } }; [string]$n }
  'uiytensure' { $h = [long]$a.h; $s = [SionUia]::YtPlay($h); if ($s -eq 'paused') { [void][SionUia]::YtButton($h, 'play'); Start-Sleep -Milliseconds 600; 'arrancado:' + [SionUia]::YtPlay($h) } else { $s } }
  'uiplay' {
    $hs = @(([string]$a.hs).Split(',') | Where-Object { $_ } | ForEach-Object { [long]$_ })
    $op = [string]$a.vop
    $st = @{}; foreach ($h in $hs) { $st[$h] = [SionUia]::YtPlay($h) }
    $t = 0
    if ($op -eq 'play') { $t = @($hs | Where-Object { $st[$_] -eq 'paused' })[0]; if (-not $t) { $t = @($hs | Where-Object { $st[$_] -eq '' })[0] } }
    elseif ($op -eq 'pause') { $t = @($hs | Where-Object { $st[$_] -eq 'playing' })[0]; if (-not $t) { $t = @($hs | Where-Object { $st[$_] -eq '' })[0] } }
    else { $t = @($hs | Where-Object { $st[$_] -eq 'playing' })[0]; if (-not $t) { $t = $hs[0] } }
    $states = ($hs | ForEach-Object { $st[$_] }) -join ','
    if (-not $t) { '{"target":0,"states":"' + $states + '"}' }
    else {
      # el botón del reproductor por dentro (sin foco ni teclas); si no está, las teclas de YouTube como antes
      $btn = if ($op -eq 'play' -or $op -eq 'pause') { [SionUia]::YtButton($t, 'play') } elseif ($op -eq 'next') { [SionUia]::YtButton($t, 'next') } else { '' }
      if (-not $btn) { $keys = @{ play = 'k'; pause = 'k'; next = '+n'; prev = '+p' }[$op]; [void][SionWin]::KeysTo($t, $keys) }
      Start-Sleep -Milliseconds 700
      $after = if ($op -eq 'play' -or $op -eq 'pause') { [SionUia]::YtPlay($t) } else { '' }
      # a veces el reproductor tarda en cambiar o no recoge la primera pulsación: se vuelve a mirar y, si hace falta, se pulsa otra vez
      $want = @{ play = 'playing'; pause = 'paused' }[$op]
      if ($want -and $after -and $after -ne $want) { Start-Sleep -Milliseconds 800; $after = [SionUia]::YtPlay($t); if ($after -ne $want) { [void][SionUia]::YtButton($t, 'play'); Start-Sleep -Milliseconds 700; $after = [SionUia]::YtPlay($t) } }
      '{"target":' + $t + ',"states":"' + $states + '","before":"' + $st[$t] + '","after":"' + $after + '"}'
    }
  }
  'uimedia' {
    $yt = [long]$a.yt; $op = [string]$a.vop
    # SOLO el reproductor de YouTube (sus teclas): el mezclador de Windows no se toca nunca (petición del usuario, 1-1-2027)
    if (-not $yt) { '{"found":0}' }
    else {
      $b = [SionUia]::YtVolume($yt)
      # 1.º POR DENTRO (sin teclas ni foco: el usuario puede seguir con lo suyo): barra de volumen y botón de silencio
      $tgt = -1
      if ($b -gt 0 -and $op -eq 'up') { $tgt = [Math]::Min(100, $b + 15) } elseif ($b -gt 0 -and $op -eq 'down') { $tgt = [Math]::Max(0, $b - 15) } elseif ($b -gt 0 -and $op -eq 'set' -and [int]$a.value -gt 0) { $tgt = [int]$a.value }
      if ($tgt -ge 0) { $af = [SionUia]::YtSetVolume($yt, $tgt); if ($af -ge 0 -and [Math]::Abs($af - $tgt) -le 3) { '{"found":1,"pressed":"uia","ytBefore":' + $b + ',"ytAfter":' + $af + '}'; return } }
      if (($op -eq 'mute' -and $b -gt 0) -or (($op -eq 'unmute' -or $op -eq 'up') -and $b -eq 0)) { if ([SionUia]::YtButton($yt, 'mute') -eq 'ok') { Start-Sleep -Milliseconds 350; $af = [SionUia]::YtVolume($yt); if (($op -eq 'mute' -and $af -eq 0) -or ($op -ne 'mute' -and $af -gt 0)) { '{"found":1,"pressed":"uia","ytBefore":' + $b + ',"ytAfter":' + $af + '}'; return } } }
      # si no se deja por dentro: las teclas de YouTube, como antes
      $keys = [SionWin]::YtVolumeKeys($op, [int]$a.value, $b)
      if ($keys) { [void][SionWin]::KeysTo($yt, $keys); Start-Sleep -Milliseconds 350 }
      $af = [SionUia]::YtVolume($yt)
      # quitado el silencio con «m» pero se pidió un número: se ajusta la barra en un segundo paso
      if ($keys -eq 'm' -and $op -eq 'set' -and [int]$a.value -gt 0 -and $af -gt 0) {
        $k2 = [SionWin]::YtVolumeKeys('set', [int]$a.value, $af)
        if ($k2) { [void][SionWin]::KeysTo($yt, $k2); Start-Sleep -Milliseconds 350; $af = [SionUia]::YtVolume($yt) }
      }
      '{"found":1,"pressed":"' + $keys + '","ytBefore":' + $b + ',"ytAfter":' + $af + '}'
    }
  }
  'keys' { [SionWin]::Keys([long]$a.h, [string]$a.keys) }
  'type' { [SionWin]::Type([long]$a.h, [string]$a.text) }
  'typeback' { [SionWin]::TypeBack([long]$a.h, [string]$a.text) }
  'startapps' { Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress }
  'target' { (New-Object -ComObject WScript.Shell).CreateShortcut([string]$a.path).TargetPath }
  'uisnap' { [SionUia]::Snapshot([long]$a.h) }
  # cerrar el cuadro abierto con Escape: el programa delante un instante, foco en su cuadro de texto, Escape y se devuelve la ventana
  'uiesc' { Add-Type -AssemblyName System.Windows.Forms; [void][SionWin]::Focus([long]$a.h); Start-Sleep -Milliseconds 120; $r = [SionUia]::FocusDialogEdit([long]$a.h); Start-Sleep -Milliseconds 120; [System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep -Milliseconds 250; if ([long]$a.back) { [void][SionWin]::Focus([long]$a.back) }; $r }
  # un menú (p. ej. los de VLC) no se abre si el programa no está delante: se trae delante solo entonces
  'uiact' { if ([string]$a.type -eq 'MenuItem' -and -not [SionUia]::IsFront([long]$a.h)) { [void][SionWin]::Focus([long]$a.h); Start-Sleep -Milliseconds 200 }; $web = [string]$a.act -eq 'type' -and [string]$a.type -ne 'ComboBox' -and ([SionUia]::ProcName([long]$a.h) -match '^(chrome|msedge|brave|firefox|opera|vivaldi)$') -and -not ([string]$a.name -match '^Barra de direcciones')
    $r = if ($web) { 'en «' + [string]$a.name + '» no se puede escribir' } else { [SionUia]::Act([long]$a.h, [int]$a.i, [string]$a.name, [string]$a.type, [string]$a.act, [string]$a.text) }
    # los editores de las webs (p. ej. el título en YouTube Studio) no aceptan el texto de golpe: foco y teclado, y se devuelve la ventana
    if ([string]$a.act -eq 'type' -and $r -like 'en *no se puede escribir') {
      Add-Type -AssemblyName System.Windows.Forms; $back = [SionUia]::ForegroundHandle()
      [void][SionWin]::Focus([long]$a.h); Start-Sleep -Milliseconds 200
      $r = [SionUia]::FocusEl([long]$a.h, [int]$a.i, [string]$a.name, [string]$a.type)
      if ($r -eq 'ok') { Start-Sleep -Milliseconds 150; [System.Windows.Forms.SendKeys]::SendWait('^a'); Start-Sleep -Milliseconds 80; $txt = ([string]$a.text) -replace '([+^%~(){}\[\]])', '{$1}'; if ($txt) { [System.Windows.Forms.SendKeys]::SendWait($txt) } else { [System.Windows.Forms.SendKeys]::SendWait('{DEL}') }; Start-Sleep -Milliseconds 150 }
      if ($back -and $back -ne [long]$a.h) { [void][SionWin]::Focus($back) }
    }
    $r }
  # atajo de teclado del programa (el piloto, cuando un botón no tiene nombre): se pulsa en su ventana y se devuelve el foco
  'uikeys' { [SionWin]::KeysTo([long]$a.h, [string]$a.keys) }
  'uiwait' { [SionUia]::Wait([long]$a.h, [string]$a.names, [string]$a.type, [int]$a.ms) }
  'uiseek' { [SionUia]::SeekAct([long]$a.h, [string]$a.names, [string]$a.type, [string]$a.act, [string]$a.text, [int]$a.ms) }
}`
}

function helper(args: Record<string, unknown>): Promise<string> {
  mkdirSync(join(dataDir, 'bin'), { recursive: true })
  const enc = Buffer.from(psScript(String(args.op).startsWith('ui')), 'utf16le').toString('base64')
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc],
      { env: { ...process.env, SION_ARGS: JSON.stringify(args) }, timeout: 30_000, windowsHide: true, maxBuffer: 4 << 20 },
      (err, stdout, stderr) => (err ? reject(new Error((stderr || err.message).toString().slice(0, 300))) : resolve(stdout.toString().trim()))
    )
  })
}

export async function listWindows(): Promise<WinInfo[]> {
  const out = await helper({ op: 'list' })
  return out ? (JSON.parse(out) as WinInfo[]) : []
}
export const placeWindow = (h: number, where: Place) => helper({ op: 'place', h, where })
export const closeWindow = (h: number) => helper({ op: 'close', h })
export const focusWindow = (h: number) => helper({ op: 'focus', h })
/** la ventana que el usuario tiene delante ahora mismo (0 si no se sabe) */
export const foreground = async () => Number(await helper({ op: 'fg' })) || 0
/** Saca la ventana principal OCULTA de un programa abierto (número de ventana, o 0 si no hay). */
/** saca las ventanas de esos programas que se han quedado ocultas (sin quitar el foco); devuelve cuántas. Nada de lo que abre S.I.O.N. debe quedar escondido. */
export const revealWindows = async (procs: string[]): Promise<number> => (procs.length ? Number(await helper({ op: 'showhiddenof', procs: procs.join(',') })) || 0 : 0)
/** vigila esas ventanas ms milisegundos y muestra al momento la que salga escondida */
export const watchShow = async (procs: string[], ms: number): Promise<{ shown: number; first: number }> => JSON.parse((await helper({ op: 'watchshow', procs: procs.join(','), ms })) || '{"shown":0,"first":-1}')
export const showHidden = async (procs: string[], prefix: string, not = ''): Promise<number> => Number(await helper({ op: 'showhidden', procs: procs.join(','), prefix, not })) || 0
export const typeInto = (h: number, text: string) => helper({ op: 'type', h, text })
/** escribir SIN traer el programa al frente ni usar el teclado: «ok» o '' si ese programa no lo permite */
export const typeBack = (h: number, text: string) => helper({ op: 'typeback', h, text })
export const setVolume =(vop: string, value = 0) => helper({ op: 'volume', vop, value })
/** volumen de un programa en el mezclador de Windows (los navegadores: lo que suena en YouTube) */
export const setAppVolume = async (procs: string[], vop: string, value = 0): Promise<{ found: number; level: number; muted: boolean }> => JSON.parse(await helper({ op: 'appvolume', procs: procs.join(','), vop, value }))
/** Volumen de lo que suena en el navegador + quitar el silencio / subir la barra de YouTube (yt = ventana de YouTube o 0). */
export const mediaVolume = async (procs: string[], yt: number, vop: string, value = 0): Promise<{ found: number; level?: number; muted?: boolean; ytUnmuted?: boolean; ytUp?: boolean; silent?: boolean; ytBefore?: number; ytAfter?: number }> => JSON.parse(await helper({ op: 'uimedia', procs: procs.join(','), yt, vop, value }))
/** Reproducir/pausar/siguiente en YouTube COMPROBÁNDOLO (hs = ventanas de YouTube). */
export const ytPlay = async (hs: number[], vop: 'play' | 'pause' | 'next' | 'prev'): Promise<{ target: number; states: string; before?: string; after?: string }> => JSON.parse(await helper({ op: 'uiplay', hs: hs.join(','), vop }))
/** vídeo de YouTube recién abierto en esa ventana: si está parado, se le da a reproducir (devuelve lo que ha pasado) */
/** pausa los vídeos de YouTube que estén sonando en esas ventanas (antes de poner otra canción) */
export const ytPauseAll = (hs: number[]) => (hs.length ? helper({ op: 'uiytpauseall', hs: hs.join(',') }) : Promise.resolve('0'))
export const ytEnsure = (h: number) => helper({ op: 'uiytensure', h })
export const mediaKey = (key: 'pause' | 'play' | 'next' | 'prev') => helper({ op: 'mediakey', key })
export const pressKeys = (h: number, keys: string) => helper({ op: 'keys', h, keys })
/** Escape por detrás (cerrar un menú o cuadro abierto) sin traer el programa al frente */
export const escBack = (h: number) => helper({ op: 'escback', h })
/** Escape de verdad en el cuadro abierto (el programa se pone delante un instante y se devuelve la ventana back) */
export const escFront = (h: number, back = 0) => helper({ op: 'uiesc', h, back })

/** Un elemento de un programa tal como lo ve UI Automation (botón, menú, casilla, cuadro de texto…). */
export interface UiEl { i: number; t: string; n: string; a: string; p: string; v: string; s: string; en: boolean; /** dentro de (grupo con nombre) */ g?: string; /** tamaño «ancho x alto» */ z?: string; /** dónde está en la pantalla «x,y,ancho,alto» (píxeles reales) */ r?: string; /** clase («tb-btn active»): dice cuál está elegido */ c?: string }
/** Lo que hay dentro de las ventanas del programa (sin mover el ratón ni quitarle el foco a nadie). */
export async function uiSnapshot(h: number): Promise<UiEl[]> {
  const [out, menus] = await Promise.all([helper({ op: 'uisnap', h }), classicMenus(h).catch(() => [])])
  let els = out ? (JSON.parse(out) as UiEl[]) : []
  // los programas hechos con Chromium (GOD'S FAM, navegadores) enseñan sus botones ~2 s DESPUÉS de la primera
  // pregunta (medido el 1-1-2027: 13 elementos y, al repetir, 163): si salen casi vacíos, se espera y se repite una vez
  if (els.length && els.length < 20 && !menus.length) {
    await new Promise((r) => setTimeout(r, 2200))
    const again = await helper({ op: 'uisnap', h }).catch(() => '')
    if (again) els = JSON.parse(again) as UiEl[]
  }
  // menús clásicos de Windows: primero, porque se pulsan POR DETRÁS (sin abrir el menú ni traer el programa al frente)
  return [...menus, ...els]
}
/** Tipo de los elementos que son opciones de un menú clásico (se pulsan con WM_COMMAND, sin abrir el menú). */
export const MENU_TYPE = 'opción de menú (por detrás)'
const MENU_BASE = 50_000
async function classicMenus(h: number): Promise<UiEl[]> {
  const out = await helper({ op: 'menus', h })
  const list = out ? (JSON.parse(out) as { p: string; id: number; c: number; g: number; k: string }[]) : []
  return list.map((m, n) => ({ i: MENU_BASE + n, t: MENU_TYPE, n: m.p, a: String(m.id), p: 'I', v: '', s: m.c ? 'marcado' : '', en: !m.g, ...(m.k ? { z: m.k } : {}) }))
}
/** Pulsa, escribe, marca, elige o despliega un elemento por dentro. Devuelve «ok» o por qué no se pudo. */
/** ¿Aparece en la ventana algo con uno de estos nombres (inicio del nombre)? Busca en toda la página; espera hasta ms. Devuelve el nombre o ''. */
export const uiWait = (h: number, names: string[], ms = 8000, type = '') => helper({ op: 'uiwait', h, names: names.join('|'), type, ms })
/** Busca por nombre en toda la página y pulsa o escribe. «ok» o el motivo. */
export const uiSeekAct = (h: number, names: string[], act: 'click' | 'type', ms = 8000, type = '', text = '') => helper({ op: 'uiseek', h, names: names.join('|'), type, act, text, ms })
import { shortcutKeys } from '@shared/keys'
export const uiKeys = (h: number, combo: string): Promise<string> => {
  const keys = shortcutKeys(combo)
  return keys ? helper({ op: 'uikeys', h, keys }) : Promise.resolve(`«${combo}» no es un atajo que pueda pulsar (una sola combinación; nunca las que cierran, borran o guardan)`)
}
export const uiAct = async (h: number, el: Pick<UiEl, 'i' | 'n' | 't'>, act: 'click' | 'type' | 'toggle' | 'select' | 'expand' | 'collapse', text = ''): Promise<string> => {
  if (el.t === MENU_TYPE) {
    if (act !== 'click' && act !== 'toggle') return 'a una opción de menú solo se le puede dar la orden («click»)'
    // por el nombre (no por el número): así una receta aprendida sigue valiendo aunque el menú cambie de orden
    const m = (await classicMenus(h)).find((x) => x.n === el.n)
    if (!m) return `el menú ya no tiene «${el.n}»`
    if (!m.en) return `«${el.n}» está en gris (no se puede usar ahora)`
    return helper({ op: 'menudo', h, id: Number(m.a) })
  }
  return helper({ op: 'uiact', h, i: el.i, name: el.n, type: el.t, act, text })
}

const LAUNCHERS = new Set(['powershell', 'pwsh', 'cmd', 'wscript', 'cscript', 'conhost', 'explorer', 'rundll32', 'mshta', 'node', 'npm'])

/** Nombre del proceso del programa (p. ej. «obs64» para «OBS Studio»), para encontrar su ventana. */
export async function procOf(app: AppEntry): Promise<string | null> {
  if (app.proc) return app.proc
  if (app.builtin || !/\.lnk$/i.test(app.path)) return null
  try {
    const t = await helper({ op: 'target', path: app.path })
    const p = t ? basename(t).replace(/\.exe$/i, '').toLowerCase() : null
    // accesos que lanzan un script (p. ej. GOD'S FAM de desarrollo → powershell): ese no es el proceso de la ventana
    return p && !LAUNCHERS.has(p) ? p : null
  } catch {
    return null
  }
}

/** La ventana del programa pedido: por proceso conocido, por nombre del proceso o por título. Nunca la de S.I.O.N. */
export function findWindow(wins: WinInfo[], query: string, proc: string | null, ownPid: number[]): WinInfo | null {
  let best: WinInfo | null = null
  let score = 0
  for (const w of wins) {
    if (ownPid.includes(w.pid)) continue
    // la consola de un acceso que se está preparando («GOD'S FAM - preparando») no es el programa
    if (/^(powershell|pwsh|cmd|conhost|wscript|cscript|windowsterminal)$/i.test(w.proc) && !/powershell|consola|terminal|simbolo/i.test(query)) continue
    let s = 0
    if (proc && w.proc.toLowerCase() === proc) s = 120
    s = Math.max(s, matchScore(query, w.proc))
    // por el título SOLO si el título ES el programa: entero, empieza por él o su última parte («documento - Programa»).
    // Antes valía con que el nombre saliera en medio del título: una ventana de Claude que decía «…de GOD'S FAM» se
    // tomaba por GOD'S FAM, S.I.O.N. contestaba «ya estaba abierto» y no lo abría.
    const title = w.title.trim()
    const tail = title.split(/ [-–—|] /).pop() ?? ''
    const head = title.split(/ [-–—|] /)[0] ?? ''
    for (const part of [title, head, tail]) {
      const m = matchScore(query, part)
      if (m >= 80) s = Math.max(s, m) // 100 = igual; 80 = empieza por el nombre
    }
    // «GOD'S FAM» no es «GOD'S FAM SION» (el asistente) ni al revés
    if (/sion/i.test(title) !== /sion/i.test(query) && /god['’]?s fam/i.test(title)) s = 0
    if (s > score) {
      score = s
      best = w
    }
  }
  return score >= 40 ? best : null
}
