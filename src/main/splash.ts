import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow, nativeImage } from 'electron'
import { VERSION as APP_VERSION } from './version'

/** Tiempo mínimo que se ve la pantalla de inicio (aunque el programa cargue antes). Igual que GOD'S FAM. */
export const SPLASH_MIN_MS = 4000

const img = (dir: string, f: string) => `data:image/png;base64,${readFileSync(join(dir, f)).toString('base64')}`

function html(logo: string, fam: string): string {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>S.I.O.N.</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; background: #06080b; font-family: "Segoe UI", sans-serif; color: #ece6e4; user-select: none; cursor: default }
  .stage { position: relative; width: 100vw; height: 100vh; overflow: hidden;
    background: radial-gradient(90% 120% at 22% 50%, #2a0b0a 0%, #12090a 45%, #06080b 100%) }
  /* rejilla de circuito muy tenue, como el logo, que se apaga hacia la izquierda */
  .grid { position: absolute; inset: 0;
    background: linear-gradient(rgba(255,48,38,.05) 1px, transparent 1px) 0 0/28px 28px,
                linear-gradient(90deg, rgba(255,48,38,.05) 1px, transparent 1px) 0 0/28px 28px;
    -webkit-mask-image: linear-gradient(90deg, transparent 30%, #000 85%) }
  /* esquinas doradas del centro de mando */
  .c { position: absolute; width: 18px; height: 18px; border: 0 solid rgba(232,180,80,.75) }
  .c1 { left: 12px; top: 12px; border-width: 2px 0 0 2px } .c2 { right: 12px; top: 12px; border-width: 2px 2px 0 0 }
  .c3 { left: 12px; bottom: 12px; border-width: 0 0 2px 2px } .c4 { right: 12px; bottom: 12px; border-width: 0 2px 2px 0 }
  .halo { position: absolute; left: 30px; top: 50%; width: 330px; height: 330px; transform: translateY(-50%);
    background: radial-gradient(circle, rgba(255,48,38,.42) 0%, rgba(179,13,12,.16) 45%, transparent 70%);
    animation: pulse 2.4s ease-in-out infinite }
  .logo { position: absolute; left: 62px; top: 50%; width: 266px; height: 266px; transform: translateY(-50%);
    filter: drop-shadow(0 12px 26px rgba(0,0,0,.6)); animation: rise .8s cubic-bezier(.2,.8,.2,1) both }
  .text { position: absolute; left: 356px; right: 34px; top: 50%; transform: translateY(-54%); animation: fade .8s .2s ease-out both }
  .name { margin: 0; font: 300 64px/1 "Segoe UI Light", "Segoe UI", sans-serif; letter-spacing: 10px; white-space: nowrap;
    text-shadow: 0 0 22px rgba(255,48,38,.55) }
  .mean { margin: 14px 0 0; font-size: 14px; line-height: 1.45; color: #c9bdba; max-width: 300px }
  .rule { width: 52px; height: 2px; margin: 20px 0 14px; background: linear-gradient(90deg, #ff3026, #e8b450) }
  .by { margin: 0; font-size: 14px; color: #9a8f8c } .by b { color: #e8b450; font-weight: 600 }
  .fam { position: absolute; left: 30px; bottom: 26px; display: flex; align-items: center; gap: 9px; font-size: 11px; color: #9a8f8c; animation: fade .8s .45s ease-out both }
  .fam img { width: 26px; height: 26px }
  .fam b { display: block; color: #ece6e4; font-size: 12px; letter-spacing: .5px }
  .ver { position: absolute; top: 22px; right: 36px; font-size: 11px; color: #7d716e }
  .load { position: absolute; right: 36px; bottom: 26px; font-size: 11px; color: #7d716e }
  .bar { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: rgba(255,255,255,.05); overflow: hidden }
  .bar span { position: absolute; top: 0; bottom: 0; width: 34%; background: linear-gradient(90deg, transparent, #ff3026, #e8b450, transparent);
    animation: slide 1.3s ease-in-out infinite }
  @keyframes slide { from { left: -34% } to { left: 100% } }
  @keyframes pulse { 0%, 100% { opacity: .75 } 50% { opacity: 1 } }
  @keyframes rise { from { opacity: 0; transform: translateY(-46%) scale(.93) } to { opacity: 1; transform: translateY(-50%) scale(1) } }
  @keyframes fade { from { opacity: 0; transform: translate(10px, -54%) } to { opacity: 1; transform: translate(0, -54%) } }
  .fam { transform: none } @keyframes famIn { from { opacity: 0 } to { opacity: 1 } } .fam { animation-name: famIn }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important } }
</style></head><body><div class="stage">
  <div class="grid"></div><i class="c c1"></i><i class="c c2"></i><i class="c c3"></i><i class="c c4"></i>
  <div class="halo"></div><img class="logo" src="${logo}" alt="">
  <div class="text">
    <h1 class="name">S.I.O.N.</h1>
    <p class="mean">Servicio Inteligente de Operaciones y Necesidades</p>
    <div class="rule"></div>
    <p class="by">by <b>Feray Asanov</b></p>
  </div>
  <div class="fam"><img src="${fam}" alt=""><span>Parte de<b>GOD'S FAM</b></span></div>
  <div class="ver">Versión ${APP_VERSION}</div>
  <div class="load">Preparando el centro de mando…</div>
  <div class="bar"><span></span></div>
</div></body></html>`
}

/** Pantalla de inicio 16:9 sin bordes, centrada, mientras carga el programa (como la de GOD'S FAM). */
export function createSplash(resources: string, publicDir: string): BrowserWindow {
  const win = new BrowserWindow({
    width: 720,
    height: 405,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    center: true,
    show: false,
    title: 'S.I.O.N.',
    backgroundColor: '#06080b',
    icon: nativeImage.createFromPath(join(resources, 'icon.png')),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, javascript: false, spellcheck: false }
  })
  win.once('ready-to-show', () => win.show())
  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html(img(resources, 'logo-sion.png'), img(publicDir, 'logo-godsfam.png')))}`)
  return win
}
