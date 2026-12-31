// Prueba real: abre la app compilada (npm run build) con datos temporales, comprueba la ventana y guarda una captura.
// Uso: node tests/e2e/smoke.mjs   (SION_SHOT=ruta.png para guardar la captura)
import { _electron as electron } from 'playwright-core'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const data = mkdtempSync(join(tmpdir(), 'sion-e2e-'))
const app = await electron.launch({ args: ['.', `--user-data-dir=${join(data, 'ud')}`], env: { ...process.env, GODSFAMSION_DATA_DIR: data, SION_NO_SPLASH: '1' } })
let fails = 0
const check = (ok, msg) => { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) fails++ }
try {
  const page = await app.firstWindow()
  await page.waitForSelector('.name', { timeout: 15000 })
  check((await page.title()) === "GOD'S FAM SION", 'título de la ventana')
  check((await page.textContent('.stage .name b')) === 'S.I.O.N.', 'nombre S.I.O.N.')
  check((await page.textContent('.by')).includes('Feray Asanov'), 'firma by Feray Asanov')
  await page.waitForFunction(() => /\d+\.\d+\.\d+/.test(document.querySelector('.ver')?.textContent ?? ''))
  check(true, 'versión recibida del proceso principal')
  check(existsSync(join(data, 'sion.db')), 'base de datos creada en la carpeta de datos')
  check(await page.isVisible('text=Ponga una clave en Ajustes'), 'sin clave: avisa de que hace falta un cerebro')
  check(await page.evaluate(() => document.querySelector('.stage canvas').width > 0), 'esfera dibujándose')
  if (process.env.SION_SHOT) await page.screenshot({ path: process.env.SION_SHOT })
  await page.click('text=Ponga una clave en Ajustes')
  await page.waitForSelector('.prov')
  check((await page.$$('.prov')).length === 3, 'Ajustes: NVIDIA, Gemini y Groq')
  check(await page.isDisabled('.prov >> nth=0 >> button:has-text("Comprobar y guardar")'), 'no deja guardar una clave vacía')
  check((await page.getAttribute('.prov >> nth=0 >> input', 'type')) === 'password', 'la clave se escribe oculta')
  await page.waitForSelector('.voicep .vrow')
  check(await page.isVisible('.voicep >> text=Voz de S.I.O.N.'), 'Ajustes: apartado de voz y oído')
  check(await page.isVisible('.voicep >> text=Necesita la clave de Groq'), 'sin clave de Groq el oído avisa')
  check(await page.isVisible('h2:has-text("Lo que ha aprendido")') && (await page.isVisible('text=Nada todavía')), 'Ajustes: lo que ha aprendido (vacío)')
  check(await page.isVisible('.obsp >> text=Desactivado'), 'Ajustes: OBS apagado por defecto')
  check(await page.isVisible('.gmailp >> text=Sin configurar'), 'Ajustes: Gmail sin configurar')
  check(await page.isVisible('.wap >> text=0 contactos'), 'Ajustes: WhatsApp sin contactos')
  await page.fill('.wap .wa-name', 'Prueba')
  await page.fill('.wap .wa-phone', '600 11 22 33')
  await page.click('.wap button:has-text("Añadir")')
  check(await page.isVisible('.wap .wa-list >> text=+34600112233'), 'Ajustes: añadir contacto de WhatsApp')
  await page.click('.wap .wa-list button:has-text("Quitar")')
  await page.click('.tut-tabs button:has-text("Conectar Gmail")')
  check(await page.isVisible('.tut >> text=Gmail API'), 'Tutoriales: guía de Gmail')
  await page.click('.tut-tabs button:has-text("Usar WhatsApp")')
  check(await page.isVisible('.tut >> text=Dispositivos vinculados'), 'Tutoriales: guía de WhatsApp')
  await page.click('.tut-tabs button:has-text("Conectar OBS")')
  check(await page.isVisible('.obs-mock >> text=Habilitar servidor WebSocket'), 'Tutoriales: guía de OBS con el dibujo')
  await page.click('.tut-tabs button:has-text("Conectar GOD\'S FAM")')
  check(await page.isVisible('.tut >> text=Comprobar ahora'), 'Tutoriales: guía de GOD\'S FAM')
  check(await page.isChecked('.voicep >> text=Mostrar esfera y tinte >> input'), 'esfera y tinte activados por defecto')
  if (process.env.SION_SHOT) await page.screenshot({ path: process.env.SION_SHOT.replace(/\.png$/, '-ajustes.png'), fullPage: true })
  await page.click('.tabs button[title="Centro de mando"]')
  await page.waitForSelector('button.hold')
  check(await page.isVisible('button.hold'), 'botón «Mantener para hablar»')
} catch (e) {
  check(false, String(e))
} finally {
  await app.close()
  rmSync(data, { recursive: true, force: true })
}
process.exit(fails ? 1 : 0)
