// Prepara build/python: Python portátil oficial (python.org, «embeddable») + edge-tts fijado, para el instalador.
// Así la voz de S.I.O.N. funciona a la primera en cualquier PC, sin instalar Python.
// Uso: node scripts/preparar-python.mjs   (necesita un Python 3.12 en este PC solo para descargar edge-tts)
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const VER = '3.12.10'
const PY_URL = `https://www.python.org/ftp/python/${VER}/python-${VER}-embed-amd64.zip`
// huella SHA-256 del zip oficial (se comprobó al fijar la versión); si no coincide, no se usa
const SHA256 = process.env.SION_PY_SHA256 || readPinned()
const EDGE = 'edge-tts==7.4.3'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'build', 'python')
const zip = join(root, 'build', `python-${VER}-embed-amd64.zip`)

function readPinned() {
  try {
    return readFileSync(join(root, 'scripts', 'python.sha256'), 'utf8').trim()
  } catch {
    return ''
  }
}

if (existsSync(join(out, 'python.exe')) && existsSync(join(out, 'Lib', 'site-packages', 'edge_tts')) && !process.argv.includes('--rehacer')) {
  console.log('build/python ya está preparado.')
  process.exit(0)
}

if (!existsSync(zip)) {
  console.log('Descargando', PY_URL)
  const r = await fetch(PY_URL)
  if (!r.ok) throw new Error('No se pudo descargar Python: HTTP ' + r.status)
  writeFileSync(zip, Buffer.from(await r.arrayBuffer()))
}
const sha = createHash('sha256').update(readFileSync(zip)).digest('hex')
if (!SHA256) {
  writeFileSync(join(root, 'scripts', 'python.sha256'), sha + '\n')
  console.log('Huella fijada por primera vez:', sha)
} else if (sha !== SHA256) {
  rmSync(zip)
  throw new Error(`La huella del zip de Python no coincide (${sha}). No se usa.`)
}

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
execFileSync('powershell.exe', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${out}' -Force`], { stdio: 'inherit' })

// el Python «embeddable» no lee site-packages salvo que se indique en su ._pth
const pth = join(out, 'python312._pth')
writeFileSync(pth, readFileSync(pth, 'utf8').replace(/\r?\n?$/, '\r\nLib\\site-packages\r\n'))

const py = process.env.SION_PYTHON || join(process.env.USERPROFILE ?? '', 'tools', 'python312', 'python.exe')
console.log('Instalando', EDGE, 'con', py)
execFileSync(py, ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-input', '--only-binary=:all:', '--python-version', '3.12', '--platform', 'win_amd64', '--target', join(out, 'Lib', 'site-packages'), EDGE], { stdio: 'inherit' })

const v = execFileSync(join(out, 'python.exe'), ['-c', 'import edge_tts;print(edge_tts.__version__)'], { encoding: 'utf8' }).trim()
console.log('Listo: build/python con edge-tts', v)
