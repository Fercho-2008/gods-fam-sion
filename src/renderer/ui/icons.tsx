/** Iconos de línea propios (24×24, trazo 1,6): sin librerías ni fuentes de iconos. */
const P: Record<string, string> = {
  centro: 'M4 11.5 12 5l8 6.5M6.5 10v9h11v-9M10 19v-5h4v5',
  apps: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  tareas: 'M9 6h11M9 12h11M9 18h11M4 6l1.2 1.2L7.5 5M4 12l1.2 1.2L7.5 11M4 18l1.2 1.2L7.5 17',
  historial: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4 4.5v3.5h3.5M12 8v4.5l3 2',
  study: 'M2.5 9 12 4.5 21.5 9 12 13.5zM6.5 11v4.5c1.5 1.4 3.5 2 5.5 2s4-.6 5.5-2V11M21.5 9v5',
  habilidades: 'M12 3.5 14 9l5.5.5-4.2 3.6 1.3 5.4L12 15.7 7.4 18.5l1.3-5.4L4.5 9.5 10 9z',
  memoria: 'M9 4.5a3 3 0 0 0-3 3 3 3 0 0 0-1.5 5.5A3 3 0 0 0 8 18a2.5 2.5 0 0 0 4 1V5.5a2.5 2.5 0 0 0-3-1M15 4.5a3 3 0 0 1 3 3 3 3 0 0 1 1.5 5.5A3 3 0 0 1 16 18a2.5 2.5 0 0 1-4 1',
  ajustes: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M19.4 13.5l1.6 1.2-1.8 3.1-1.9-.7a7 7 0 0 1-1.9 1.1L15 20h-3.6l-.4-2a7 7 0 0 1-1.9-1.1l-1.9.7-1.8-3.1 1.6-1.2a7 7 0 0 1 0-2.2L5.4 9.9l1.8-3.1 1.9.7A7 7 0 0 1 11 6.4l.4-2H15l.4 2a7 7 0 0 1 1.9 1.1l1.9-.7 1.8 3.1-1.6 1.2a7 7 0 0 1 0 2.4',
  pulso: 'M3 12h4l2.5-6 4 12L16 12h5',
  cpu: 'M7 7h10v10H7zM10 10h4v4h-4zM9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3',
  ram: 'M3.5 8h17v8h-17zM7 11v2M10.5 11v2M14 11v2M17.5 11v2M6 16v2.5M18 16v2.5',
  gpu: 'M3 7.5h15.5V16H3zM18.5 10h2.5v3.5h-2.5M7.5 11.75a2 2 0 1 0 4 0 2 2 0 0 0-4 0M5.5 16v2.5',
  red: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M3.5 12h17M12 3.5c2.3 2.3 3.3 5.2 3.3 8.5s-1 6.2-3.3 8.5c-2.3-2.3-3.3-5.2-3.3-8.5s1-6.2 3.3-8.5',
  mic: 'M12 3.5a3 3 0 0 0-3 3V12a3 3 0 0 0 6 0V6.5a3 3 0 0 0-3-3M6 11.5a6 6 0 0 0 12 0M12 17.5V21',
  mudo: 'M11 5 6.5 9H3.5v6h3L11 19zM16 9.5l5 5M21 9.5l-5 5',
  voz: 'M11 5 6.5 9H3.5v6h3L11 19zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  enviar: 'M4 12 20 4.5 15.5 20l-3.2-6.3zM12.3 13.7 20 4.5',
  stop: 'M7 7h10v10H7z',
  rayo: 'M13 3 5 13.5h6L10.5 21 19 10h-6z',
  usuario: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4.5 20a7.5 7.5 0 0 1 15 0',
  lista: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  nube: 'M7 18a4 4 0 0 1-.6-8A5.5 5.5 0 0 1 17 9a4.5 4.5 0 0 1 .5 9z'
}
export type IconName = keyof typeof P

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name]} />
    </svg>
  )
}
