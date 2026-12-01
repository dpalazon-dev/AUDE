/**
 * Dónde pone el globo junto al elemento resaltado. Es una función pura: recibe rectángulos y devuelve una posición, así
 * se calcula en cada fotograma sin depender de ninguna biblioteca de posicionamiento (el ancla se mueve sin avisar).
 */
export type Lado = "top" | "right" | "bottom" | "left";
export interface Caja { left: number; top: number; width: number; height: number }
export interface Colocacion {
	left: number; top: number; lado: Lado;
	/** Dónde cae la flecha, en píxeles desde el borde del globo (a lo largo del lado que toca el elemento). */
	flecha: number;
	/** Sin sitio junto al elemento: el globo va en la esquina de la ventana y no lleva flecha. */
	esquina: boolean;
}

const OPUESTO: Record<Lado, Lado> = { top: "bottom", bottom: "top", left: "right", right: "left" };
const ARISTA = 18; // lo que la flecha no puede acercarse a una esquina del globo

/** El globo en ese lado: el eje que toca el elemento debe caber tal cual; el otro se desplaza para no salirse de la ventana. */
function candidato(lado: Lado, ancla: Caja, globo: { width: number; height: number }, ventana: { width: number; height: number }, hueco: number, margen: number) {
	const horizontal = lado === "top" || lado === "bottom";
	const left = horizontal ? ancla.left + ancla.width / 2 - globo.width / 2
		: lado === "left" ? ancla.left - hueco - globo.width : ancla.left + ancla.width + hueco;
	const top = !horizontal ? ancla.top + ancla.height / 2 - globo.height / 2
		: lado === "top" ? ancla.top - hueco - globo.height : ancla.top + ancla.height + hueco;
	const cabe = horizontal
		? top >= margen && top + globo.height <= ventana.height - margen
		: left >= margen && left + globo.width <= ventana.width - margen;
	const dentro = (v: number, largo: number, total: number) => Math.min(Math.max(v, margen), Math.max(margen, total - margen - largo));
	return {
		cabe,
		left: horizontal ? dentro(left, globo.width, ventana.width) : left,
		top: horizontal ? top : dentro(top, globo.height, ventana.height),
	};
}

export function colocar(ancla: Caja, globo: { width: number; height: number }, ventana: { width: number; height: number }, preferido: Lado = "bottom", hueco = 14, margen = 12): Colocacion {
	const orden: Lado[] = [preferido, OPUESTO[preferido], "bottom", "top", "right", "left"].filter((l, i, a) => a.indexOf(l) === i) as Lado[];
	for (const lado of orden) {
		const c = candidato(lado, ancla, globo, ventana, hueco, margen);
		if (!c.cabe) continue;
		const horizontal = lado === "top" || lado === "bottom";
		const centro = horizontal ? ancla.left + ancla.width / 2 - c.left : ancla.top + ancla.height / 2 - c.top;
		const largo = horizontal ? globo.width : globo.height;
		return { left: c.left, top: c.top, lado, flecha: Math.min(Math.max(centro, ARISTA), largo - ARISTA), esquina: false };
	}
	return { left: Math.max(margen, ventana.width - margen - globo.width), top: Math.max(margen, ventana.height - margen - globo.height), lado: "top", flecha: 0, esquina: true };
}
