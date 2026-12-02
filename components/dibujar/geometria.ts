import { anchoDeTrazo, trazosVisibles, type Trazo } from "./trazos";

/** Escala fija de exportación: el 50 % del tamaño en pantalla (decisión de quien estudia, 2026-11-28). */
export const ESCALA_EXPORTACION = 50;
const MARGEN = 24;
const LADO_MAX = 2000;

export interface Desplazamiento { x: number; y: number }
export interface Rectangulo extends Desplazamiento { width: number; height: number }

/** El origen del mundo está en el centro del lienzo, más el desplazamiento de la mano. */
export function origenDeVista(ancho: number, alto: number, desplazamiento: Desplazamiento): Desplazamiento {
	return { x: ancho / 2 + desplazamiento.x, y: alto / 2 + desplazamiento.y };
}
/** Incluye los extremos redondeados y el ancho pintado de cada segmento. */
export function limitesDeTinta(historial: readonly Trazo[]): Rectangulo | undefined {
	let izquierda = Infinity, arriba = Infinity, derecha = -Infinity, abajo = -Infinity;
	for (const trazo of trazosVisibles(historial)) {
		for (let i = 0; i < trazo.points.length; i++) {
			const a = trazo.points[Math.max(0, i - 1)]!, b = trazo.points[i]!;
			const radio = anchoDeTrazo(a, b) / 2;
			izquierda = Math.min(izquierda, a.x - radio, b.x - radio); arriba = Math.min(arriba, a.y - radio, b.y - radio);
			derecha = Math.max(derecha, a.x + radio, b.x + radio); abajo = Math.max(abajo, a.y + radio, b.y + radio);
		}
	}
	return izquierda === Infinity ? undefined : { x: izquierda, y: arriba, width: derecha - izquierda, height: abajo - arriba };
}
/** Independiente de la cámara, del tamaño del lienzo y de lo borrado. */
export function limitesDeExportacion(historial: readonly Trazo[], margen = MARGEN): Rectangulo | undefined {
	const tinta = limitesDeTinta(historial);
	if (!tinta) return undefined;
	const x = Math.floor(tinta.x - margen), y = Math.floor(tinta.y - margen);
	return { x, y, width: Math.ceil(tinta.x + tinta.width + margen) - x, height: Math.ceil(tinta.y + tinta.height + margen) - y };
}
/** Tamaño en píxeles del PNG: escala fija por la densidad de pantalla, con tope por lado. */
export function tramaDeExportacion(limites: Rectangulo, pixelRatio: number): { width: number; height: number } {
	if (![limites.x, limites.y, limites.width, limites.height, pixelRatio].every(Number.isFinite) ||
		limites.width <= 0 || limites.height <= 0 || pixelRatio <= 0) throw new Error("No se puede exportar el dibujo. Tu dibujo se ha conservado.");
	const escala = Math.min(pixelRatio * ESCALA_EXPORTACION / 100, LADO_MAX / limites.width, LADO_MAX / limites.height);
	return { width: Math.max(1, Math.min(LADO_MAX, Math.round(limites.width * escala))),
		height: Math.max(1, Math.min(LADO_MAX, Math.round(limites.height * escala))) };
}
/** Lo que se exporta de un historial, o undefined si no hay tinta visible. */
export function planDeExportacion(historial: readonly Trazo[], pixelRatio: number): { limites: Rectangulo; trama: { width: number; height: number } } | undefined {
	const limites = limitesDeExportacion(historial);
	return limites ? { limites, trama: tramaDeExportacion(limites, pixelRatio) } : undefined;
}
