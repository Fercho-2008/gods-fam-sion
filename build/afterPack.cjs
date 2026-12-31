// Tras empaquetar (antes de hacer el instalador): huella de los recursos pesados (res/: Python, modelo, scripts)
// + versión de Electron. Si en la versión nueva coincide, basta la actualización pequeña (solo app.asar).
const { createHash } = require('node:crypto')
const { readdirSync, readFileSync, statSync, writeFileSync } = require('node:fs')
const { join, relative } = require('node:path')

function files(dir) {
  const out = []
  for (const n of readdirSync(dir).sort()) {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) out.push(...files(p))
    else out.push(p)
  }
  return out
}

exports.default = async function afterPack(ctx) {
  const res = join(ctx.appOutDir, 'resources', 'res')
  const h = createHash('sha256')
  h.update('electron ' + ctx.packager.config.electronVersion + '\n')
  for (const f of files(res)) {
    const rel = relative(res, f).replace(/\\/g, '/')
    if (rel === 'res-key.txt') continue
    h.update(rel + '\n')
    h.update(readFileSync(f))
  }
  const key = h.digest('hex')
  writeFileSync(join(res, 'res-key.txt'), key + '\n')
  console.log('  • huella de recursos', key.slice(0, 16) + '…')
}
