/**
 * Los recursos del personaje del tutor, en un solo sitio (spec «Recomendaciones del tutor», tickets 26 y 27). El asset final del
 * ticket 26 sustituye a estos ficheros (o a estas rutas) sin tocar el comportamiento de `PersonajeDelTutor`.
 *
 * - `cuerpo`: la imagen fija del personaje; es también la pose en que acaba la entrada y el recurso de respaldo.
 * - `cara`: la cara recortada del reposo (línea de la barra lateral, cabecera de la tarjeta del margen).
 * - `entrada`: el clip de «entra a la página» (WebM VP9 con transparencia; provisional, generado por `scripts/tutor/render-entrada.py`
 *   a partir del modelo de Blender del ticket 10).
 */
export const ASSETS_DEL_TUTOR = {
	cuerpo: "/tutor/profesor-cuerpo.png",
	cara: "/tutor/profesor-cara.png",
	entrada: "/tutor/profesor-entrada.webm",
} as const;
