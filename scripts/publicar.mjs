// Publica una versión de S.I.O.N. desde ESTE PC (unos 3–5 minutos, sin esperar a GitHub Actions).
//   node scripts/publicar.mjs 0.2.0 "Novedades en una frase"            → prueba, compila, firma y sube a GitHub Releases
//   node scripts/publicar.mjs 0.2.0 "…" --local                         → igual pero sin subir nada (para probar)
// Necesita: la clave privada en C:\Users\<usuario>\Desktop\APP\claves-gods-fam-sion (nunca en el repositorio)
// y GitHub CLI (gh) con la sesión iniciada para subir.
import { createHash, createPrivateKey, sign } from 'node:crypto'
import { execFileSync, execSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const [version, notes = ''] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const local = process.argv.includes('--local')
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) {
  console.error('Uso: node scripts/publicar.mjs 0.2.0 "Novedades" [--local]')
  process.exit(1)
}
const KEY = process.env.SION_UPDATE_KEY_FILE || join(process.env.USERPROFILE ?? '', 'Desktop', 'APP', 'claves-gods-fam-sion', 'sion-update-private.pem')
if (!existsSync(KEY)) throw new Error('No encuentro la clave privada de firma: ' + KEY)
const run = (cmd) => execSync(cmd, { cwd: root, stdio: 'inherit' })
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim()

if (!local) {
  if (git('status', '--porcelain')) throw new Error('Hay cambios sin guardar en git: guárdelos antes de publicar.')
  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') throw new Error('Publique desde la rama main.')
}

// 1) versión
const pkgFile = join(root, 'package.json')
const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'))
pkg.version = version
writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n')
// el número también en package-lock.json (si no, el acceso de desarrollo lo ve como «cambio local» y no se actualiza)
const lockFile = join(root, 'package-lock.json')
const lock = JSON.parse(readFileSync(lockFile, 'utf8'))
lock.version = version
if (lock.packages?.['']) lock.packages[''].version = version
writeFileSync(lockFile, JSON.stringify(lock, null, 2) + '\n')

// 2) pruebas y compilación (si algo falla, no se publica)
run('npm run typecheck')
run('npm test')
run('npm run dist')

// 3) archivos y manifiesto firmado
const out = join(root, 'release', version)
const unpacked = join(out, 'win-unpacked', 'resources')
const full = `GodsFamSion-${version}-instalar.exe`
const asarName = `app-${version}.asar.gz`
writeFileSync(join(out, asarName), gzipSync(readFileSync(join(unpacked, 'app.asar')), { level: 9 }))
const info = (name) => {
  const b = readFileSync(join(out, name))
  return { name, size: b.length, sha256: createHash('sha256').update(b).digest('hex') }
}
const manifest = JSON.stringify({
  app: 'gods-fam-sion',
  version,
  date: new Date().toISOString().slice(0, 10),
  notes,
  resKey: readFileSync(join(unpacked, 'res', 'res-key.txt'), 'utf8').trim(),
  asar: info(asarName),
  full: info(full)
})
const sig = sign(null, Buffer.from(manifest, 'utf8'), createPrivateKey(readFileSync(KEY))).toString('base64')
writeFileSync(join(out, 'sion-update.json'), JSON.stringify({ manifest, sig }, null, 2))
const m = JSON.parse(manifest)
console.log(`\nVersión ${version}: instalador ${(m.full.size / 1048576).toFixed(1)} MB · actualización pequeña ${(m.asar.size / 1048576).toFixed(1)} MB`)

if (local) {
  console.log('Modo --local: no se sube nada. Archivos en', out)
  process.exit(0)
}

// 4) guardar la versión en git y subir a GitHub Releases (publicada: la ven los programas instalados)
const ghs = [join(process.env.USERPROFILE ?? '', 'tools', 'gh', 'bin', 'gh.exe'), 'C:\\Program Files\\GitHub CLI\\gh.exe']
const gh = ghs.find((p) => existsSync(p)) ?? 'gh'
git('add', 'package.json', 'package-lock.json')
git('-c', "user.name=GOD'S FAM", '-c', 'user.email=noreply@anthropic.com', 'commit', '-m', `Versión ${version}`)
git('tag', `v${version}`)
git('push', 'origin', 'main', `v${version}`)
execFileSync(gh, ['release', 'create', `v${version}`, join(out, full), join(out, asarName), join(out, 'sion-update.json'), '--repo', 'Fercho-2008/gods-fam-sion', '--title', `S.I.O.N. ${version}`, '--notes', notes || `Versión ${version}`], { cwd: root, stdio: 'inherit' })
console.log(`\nPublicada la versión ${version}. Los S.I.O.N. instalados la descargarán solos y la instalarán al cerrarse.`)
