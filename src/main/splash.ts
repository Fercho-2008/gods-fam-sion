import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow, nativeImage } from 'electron'
import { VERSION as APP_VERSION } from './version'

/** Tiempo mínimo que se ve la pantalla de inicio (aunque el programa cargue antes). Igual que GOD'S FAM. */
export const SPLASH_MIN_MS = 6500 // «unos segundos más en pantalla» (31-12-2026)

const img = (dir: string, f: string) => `data:image/png;base64,${readFileSync(join(dir, f)).toString('base64')}`

function html(logo: string, fam: string, font: string): string {
  // marcas del reloj alrededor del logo (cada 6°, más largas cada 30°)
  const ticks = Array.from({ length: 60 }, (_, i) => `<i style="transform:rotate(${i * 6}deg)" class="${i % 5 ? '' : 'l'}"></i>`).join('')
  const segs = Array.from({ length: 24 }, (_, i) => `<i style="animation-delay:${(i * 0.13).toFixed(2)}s"></i>`).join('')
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>S.I.O.N.</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'">
<style>
  @font-face { font-family: Sora; src: url(${font}) format('truetype'); font-weight: 100 800 }
  html, body { margin: 0; height: 100%; overflow: hidden; background: #050608; font-family: Sora, "Segoe UI", sans-serif; color: #ece6e4; user-select: none; cursor: default }
  .stage { position: relative; width: 100vw; height: 100vh; overflow: hidden;
    background: radial-gradient(60% 95% at 25% 52%, #2c0907 0%, #12070a 48%, #050608 100%) }
  /* rejilla técnica que se apaga hacia el logo + línea de escaneo que baja */
  .grid { position: absolute; inset: 0;
    background: linear-gradient(rgba(255,60,45,.055) 1px, transparent 1px) 0 0/24px 24px,
                linear-gradient(90deg, rgba(255,60,45,.055) 1px, transparent 1px) 0 0/24px 24px;
    -webkit-mask-image: radial-gradient(80% 120% at 75% 50%, #000 30%, transparent 85%) }
  .scan { position: absolute; left: 0; right: 0; height: 90px; top: -90px;
    background: linear-gradient(180deg, transparent, rgba(255,70,50,.07) 85%, rgba(255,190,90,.18) 100%); animation: scan 3.2s linear infinite }
  /* marco: línea fina con esquinas doradas y muescas, como el centro de mando */
  .frame { position: absolute; inset: 10px; border: 1px solid rgba(255,70,50,.16) }
  .c { position: absolute; width: 22px; height: 22px; border: 0 solid #e8b450 }
  .c1 { left: -1px; top: -1px; border-width: 2px 0 0 2px } .c2 { right: -1px; top: -1px; border-width: 2px 2px 0 0 }
  .c3 { left: -1px; bottom: -1px; border-width: 0 0 2px 2px } .c4 { right: -1px; bottom: -1px; border-width: 0 2px 2px 0 }
  .notch { position: absolute; top: -1px; left: 50%; width: 120px; height: 3px; transform: translateX(-50%); background: linear-gradient(90deg, transparent, #e8b450, transparent) }
  /* cabecera */
  .top { position: absolute; left: 28px; right: 28px; top: 22px; display: flex; justify-content: space-between; font-size: 9.5px; letter-spacing: .22em; color: #8a7e7b }
  .top b { color: #e8b450; font-weight: 600 }
  /* logo dentro de un visor con dos aros que giran */
  .scope { position: absolute; left: 44px; top: 50%; width: 252px; height: 252px; margin-top: -132px }
  .halo { position: absolute; inset: -30px; border-radius: 50%; background: radial-gradient(circle, rgba(255,48,38,.38), rgba(179,13,12,.12) 45%, transparent 68%); animation: pulse 2.4s ease-in-out infinite }
  .ring { position: absolute; inset: 0; border-radius: 50%; border: 1px solid rgba(255,70,50,.35) }
  .ring.a { border: 2px solid transparent; border-top-color: #e8b450; border-right-color: rgba(232,180,80,.35); animation: spin 6s linear infinite }
  .ring.b { inset: 14px; border: 1px dashed rgba(255,90,60,.5); animation: spin 14s linear infinite reverse }
  .ticks { position: absolute; inset: -12px; animation: spin 40s linear infinite }
  .ticks i { position: absolute; left: 50%; top: 0; width: 1px; height: 5px; margin-left: -.5px; background: rgba(255,90,60,.45); transform-origin: 50% 138px }
  .ticks i.l { height: 9px; width: 2px; background: #e8b450 }
  .logo { position: absolute; inset: 34px; width: 184px; height: 184px; filter: drop-shadow(0 10px 22px rgba(0,0,0,.65)); animation: rise .9s cubic-bezier(.2,.8,.2,1) both }
  /* texto */
  .text { position: absolute; left: 332px; right: 30px; top: 50%; transform: translateY(-58%); animation: fade .9s .25s ease-out both }
  .name { display: inline-block; margin: 0; padding-left: .1em; font: 300 58px/1 Sora; letter-spacing: .13em; transform: scaleX(1.25); transform-origin: left;
    background: linear-gradient(180deg, #fff 0%, #f4f5f6 34%, #8d9297 49%, #c9ccd0 56%, #fff 82%, #e6e8ea 100%);
    -webkit-background-clip: text; background-clip: text; color: transparent; -webkit-text-stroke: 1px rgba(255,255,255,.65);
    filter: drop-shadow(0 1px 1px rgba(0,0,0,.95)) drop-shadow(0 0 14px rgba(255,48,38,.55)) }
  .mean { margin: 14px 0 0; font-size: 12.5px; line-height: 1.5; color: #c9bdba; max-width: 350px; font-weight: 300 }
  .mean b { color: #e8b450; font-weight: 600 }
  .rule { position: relative; width: 210px; height: 1px; margin: 18px 0 13px; background: rgba(255,70,50,.3) }
  .rule::before { content: ''; position: absolute; left: 0; top: -1px; width: 56px; height: 3px; background: linear-gradient(90deg, #ff3026, #e8b450) }
  .by { margin: 0; font-size: 12px; color: #9a8f8c; font-weight: 300 } .by b { color: #e8b450; font-weight: 600 }
  /* lema en su placa */
  .motto { display: inline-block; margin-top: 20px; white-space: nowrap; padding: 7px 14px 7px 0;
    font-size: 10px; letter-spacing: .2em; color: #f0d9a8; font-weight: 400;
    background: linear-gradient(90deg, rgba(232,180,80,.1), transparent); border-top: 1px solid rgba(232,180,80,.35); border-bottom: 1px solid rgba(232,180,80,.35);
    animation: famIn 1s .6s ease-out both }
  .motto i { color: #ff4a36; font-style: normal; margin: 0 .5em }
  /* pie */
  .fam { position: absolute; left: 28px; bottom: 18px; display: flex; align-items: center; gap: 8px; font-size: 9.5px; letter-spacing: .12em; color: #8a7e7b; animation: famIn .8s .45s ease-out both }
  .fam img { width: 20px; height: 20px } .fam b { color: #ece6e4; font-weight: 600 }
  .load { position: absolute; right: 28px; bottom: 18px; display: flex; align-items: center; gap: 10px; font-size: 9.5px; letter-spacing: .12em; color: #8a7e7b }
  .segs { display: flex; gap: 2px } .segs i { width: 4px; height: 8px; background: rgba(255,70,50,.15); animation: seg 3.12s steps(1) infinite }
  @keyframes seg { 0% { background: #e8b450; box-shadow: 0 0 6px rgba(232,180,80,.8) } 12% { background: rgba(255,70,50,.55); box-shadow: none } 40%, 100% { background: rgba(255,70,50,.15) } }
  @keyframes scan { to { top: 100% } }
  @keyframes spin { to { transform: rotate(360deg) } }
  @keyframes pulse { 0%, 100% { opacity: .7 } 50% { opacity: 1 } }
  @keyframes rise { from { opacity: 0; transform: scale(.9) } to { opacity: 1; transform: scale(1) } }
  @keyframes fade { from { opacity: 0; transform: translate(12px, -58%) } to { opacity: 1; transform: translate(0, -58%) } }
  @keyframes famIn { from { opacity: 0 } to { opacity: 1 } }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important } }
</style></head><body><div class="stage">
  <div class="grid"></div><div class="scan"></div>
  <div class="frame"><i class="c c1"></i><i class="c c2"></i><i class="c c3"></i><i class="c c4"></i><i class="notch"></i></div>
  <div class="top"><span><b>GOD'S FAM</b> · ASISTENTE</span><span>VERSIÓN ${APP_VERSION}</span></div>
  <div class="scope"><div class="halo"></div><div class="ticks">${ticks}</div><div class="ring"></div><div class="ring a"></div><div class="ring b"></div><img class="logo" src="${logo}" alt=""></div>
  <div class="text">
    <h1 class="name">S.I.O.N.</h1>
    <p class="mean"><b>S</b>ervicio <b>I</b>nteligente de <b>O</b>peraciones y <b>N</b>ecesidades</p>
    <div class="rule"></div>
    <p class="by">by <b>Feray Asanov</b></p>
    <div class="motto">ONE FAMILY.<i>·</i>ONE PURPOSE.<i>·</i>ONE WORSHIP.</div>
  </div>
  <div class="fam"><img src="${fam}" alt=""><span>PARTE DE <b>GOD'S FAM</b></span></div>
  <div class="load"><span>PREPARANDO EL CENTRO DE MANDO</span><span class="segs">${segs}</span></div>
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
  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html(img(resources, 'logo-sion.png'), img(publicDir, 'logo-godsfam.png'), `data:font/ttf;base64,${readFileSync(join(resources, 'fonts', 'Sora-VF.ttf')).toString('base64')}`))}`)
  return win
}
