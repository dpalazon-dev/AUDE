import './scenes.css'

/** Tamaño de diseño de la ventana de la app: el contenedor del GIF (900×558) lo escala a 0,75. */
export const W = 1200
export const H = 744

export const cursor = (at: { x: number; y: number }) => ({ at, style: 'large' as const })
