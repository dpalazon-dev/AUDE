/** Trazos del lienzo «Dibujar». Adaptado de hrdkj/learnharness, codex/handwriting-contribution (48dd022); ver THIRD-PARTY.md.
 * Las coordenadas y la presión viven en un espacio de mundo sin límites. */
export interface Punto { x: number; y: number; pressure: number }
export interface Trazo { tool: "pen" | "eraser"; points: Punto[] }
export type Herramienta = Trazo["tool"] | "hand";

export function anchoDeTrazo(a: Punto, b: Punto): number {
	return 1.5 + 3 * (a.pressure + b.pressure) / 2;
}
function distanciaPuntoSegmento2(punto: Punto, a: Punto, b: Punto): number {
	const dx = b.x - a.x, dy = b.y - a.y;
	const longitud2 = dx * dx + dy * dy;
	const t = longitud2 === 0 ? 0 : Math.max(0, Math.min(1, ((punto.x - a.x) * dx + (punto.y - a.y) * dy) / longitud2));
	return (punto.x - a.x - t * dx) ** 2 + (punto.y - a.y - t * dy) ** 2;
}
function distanciaSegmentos2(a: Punto, b: Punto, c: Punto, d: Punto): number {
	const dx = b.x - a.x, dy = b.y - a.y, ex = d.x - c.x, ey = d.y - c.y;
	const determinante = dx * ey - dy * ex;
	if (determinante !== 0) {
		const t = ((c.x - a.x) * ey - (c.y - a.y) * ex) / determinante;
		const u = ((c.x - a.x) * dy - (c.y - a.y) * dx) / determinante;
		if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
	}
	return Math.min(distanciaPuntoSegmento2(a, c, d), distanciaPuntoSegmento2(b, c, d),
		distanciaPuntoSegmento2(c, a, b), distanciaPuntoSegmento2(d, a, b));
}
function loToca(trazo: Trazo, goma: Trazo): boolean {
	for (let i = 0; i < trazo.points.length; i++) {
		const a = trazo.points[Math.max(0, i - 1)]!, b = trazo.points[i]!;
		const radio = 12 + anchoDeTrazo(a, b) / 2;
		for (let j = 0; j < goma.points.length; j++) {
			const c = goma.points[Math.max(0, j - 1)]!, d = goma.points[j]!;
			if (distanciaSegmentos2(a, b, c, d) <= radio * radio) return true;
		}
	}
	return false;
}
/** Los gestos de goma quedan en el historial: deshacer devuelve el trazo entero que borraron. */
export function trazosVisibles(historial: readonly Trazo[]): Trazo[] {
	let visibles: Trazo[] = [];
	for (const trazo of historial) {
		if (trazo.tool === "pen" && trazo.points.length) visibles.push(trazo);
		else if (trazo.tool === "eraser") visibles = visibles.filter(lapiz => !loToca(lapiz, trazo));
	}
	return visibles;
}
export function pintarSegmento(contexto: CanvasRenderingContext2D, a: Punto, b: Punto, color: string): void {
	contexto.globalCompositeOperation = "source-over";
	contexto.strokeStyle = color;
	contexto.fillStyle = color;
	contexto.lineCap = "round";
	contexto.lineJoin = "round";
	contexto.lineWidth = anchoDeTrazo(a, b);
	contexto.beginPath();
	if (a.x === b.x && a.y === b.y) {
		contexto.arc(a.x, a.y, contexto.lineWidth / 2, 0, Math.PI * 2);
		contexto.fill();
	} else {
		contexto.moveTo(a.x, a.y); contexto.lineTo(b.x, b.y); contexto.stroke();
	}
}
export function pintarTinta(lienzo: HTMLCanvasElement, ancho: number, alto: number, trazos: readonly Trazo[], color: string,
	origen: { x: number; y: number } = { x: 0, y: 0 }): void {
	const contexto = lienzo.getContext("2d", { willReadFrequently: true });
	if (!contexto) throw new Error("No se pudo crear el lienzo.");
	contexto.resetTransform();
	contexto.clearRect(0, 0, lienzo.width, lienzo.height);
	contexto.setTransform(lienzo.width / ancho, 0, 0, lienzo.height / alto, origen.x * lienzo.width / ancho, origen.y * lienzo.height / alto);
	for (const trazo of trazosVisibles(trazos)) {
		trazo.points.forEach((punto, i) => pintarSegmento(contexto, trazo.points[Math.max(0, i - 1)]!, punto, color));
	}
}
