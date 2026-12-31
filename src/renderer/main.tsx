import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { SionApi } from '../preload/index'
import './app.css'

declare global {
  interface Window {
    sion: SionApi
  }
}

/** Fase 0: esqueleto de la ventana. El centro de mando completo llega en la fase 1 (ver docs/maquetas/maqueta.html). */
function App() {
  const [version, setVersion] = useState('')
  useEffect(() => {
    void window.sion.info().then((i) => setVersion(i.version))
  }, [])
  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <b>S.I.O.N.</b>
          <span className="by">
            by <b>Feray Asanov</b>
          </span>
        </div>
        <span className="ver">versión {version}</span>
      </header>
      <main className="center">
        <div className="name">S.I.O.N.</div>
        <div className="fam">GOD&apos;S FAM</div>
        <p className="acro">
          <b>S</b>ervicio <b>I</b>nteligente de <b>O</b>peraciones y <b>N</b>ecesidades
        </p>
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
