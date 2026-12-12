/**
 * Los pasajes anotados de una página del lector (ticket 04 de «marcas propias»), sin pantalla: de qué nota de fuente se leen,
 * dónde está cada cita en el texto de la página y cómo se pinta. Un pasaje se reencuentra por su cita con `rawRangeFor`, igual
 * que el margen del cuaderno: si la cita sale más de una vez en la página o ya no sale, no se resalta y no se adivina.
 */
import { rawRangeFor } from "@/components/selection-text";
import { segmentos } from "./margen";
import { estadoDeNota, type Nota } from "./pagina";
import { paginaDeLocalizador } from "./estado-nota";
import { lineasDeLocalizador, type RangoDeLineas } from "./documentos";
import type { Cuaderno, EstadoNota, Simbolo } from "./cuadernos";

/** Los símbolos que el lector ofrece al anotar, con lo que dicen al pasar el ratón. */
export const SIMBOLOS_DEL_LECTOR = [
	{ simbolo: "?", etiqueta: "Duda" },
	{ simbolo: "⚠", etiqueta: "Cautela" },
	{ simbolo: "X", etiqueta: "Error detectado" },
	{ simbolo: "★", etiqueta: "Importante" },
] as const satisfies readonly { simbolo: Simbolo; etiqueta: string }[];

/** Una nota con cita de la nota de fuente de esta lectura: lo que el lector necesita para resaltarla y para enseñarla. */
export interface PasajeAnotado {
	notebookId: string;
	blockId: string;
	cita: string;
	simbolo: Simbolo | null;
	texto: string;
	/** Solo las notas `?` y `⚠` tienen estado. */
	estado: EstadoNota | null;
	resolucion: string | null;
	/** Las líneas que cubre, si el documento se lee por líneas («l. 12–18»); un pasaje de un PDF no lo lleva. */
	rango?: RangoDeLineas;
}

/**
 * La nota de fuente donde `notePassage` deja los pasajes de esta lectura: la de la unidad si se abrió desde una, o la de la
 * biblioteca (sin unidad); si hay varias, la que se tocó la última. Es la misma regla que el servidor.
 */
export function notaDeFuente(cuadernos: readonly Cuaderno[], documentId: string, unidadId: string | null): Cuaderno | null {
	return cuadernos
		.filter(c => c.kind === "fuente" && c.documentId === documentId && c.unitId === unidadId)
		.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
}

/**
 * Las notas con cita de esa nota de fuente que caen en esta página. Una nota cuyo localizador dice otra página no cuenta
 * (la cita podría repetirse por casualidad aquí); si el localizador no dice página, se prueba igualmente.
 */
export function pasajesDePagina(cuaderno: Cuaderno | null, pagina: number): PasajeAnotado[] {
	if (!cuaderno) return [];
	return cuaderno.blocks.flatMap((b): PasajeAnotado[] => {
		if (b.kind !== "nota" || !b.quote.trim()) return [];
		const suya = paginaDeLocalizador(b.locator);
		if (suya !== null && suya !== pagina) return [];
		return [{
			notebookId: cuaderno.id, blockId: b.id, cita: b.quote.trim(), simbolo: b.symbol, texto: b.text,
			estado: estadoDeNota(b as Nota), resolucion: b.resolucion ?? null,
		}];
	});
}

/**
 * Las notas con cita de esa nota de fuente que dicen sus líneas («l. 12–18») en el localizador: los pasajes de un texto, un Markdown
 * o un programa. Una nota sin cita o cuyo localizador no son líneas no cuenta; el orden es el de la nota de fuente.
 */
export function pasajesDeLineas(cuaderno: Cuaderno | null): PasajeAnotado[] {
	if (!cuaderno) return [];
	return cuaderno.blocks.flatMap((b): PasajeAnotado[] => {
		if (b.kind !== "nota" || !b.quote.trim()) return [];
		const rango = lineasDeLocalizador(b.locator);
		if (!rango) return [];
		return [{
			notebookId: cuaderno.id, blockId: b.id, cita: b.quote.trim(), simbolo: b.symbol, texto: b.text,
			estado: estadoDeNota(b as Nota), resolucion: b.resolucion ?? null, rango,
		}];
	});
}

/** La nota que manda en una línea y si esa es la primera línea donde manda (donde se pone su símbolo). */
export interface LineaAnotada { pasaje: PasajeAnotado; primera: boolean }

/**
 * Qué nota manda en cada línea anotada de un texto de `total` líneas (solo están las anotadas). Donde dos notas se pisan manda la
 * primera, la de más arriba en la nota de fuente; un rango que pasa del final se recorta.
 */
export function pasajeDeCadaLinea(pasajes: readonly PasajeAnotado[], total: number): Map<number, LineaAnotada> {
	const porLinea = new Map<number, LineaAnotada>();
	for (const p of pasajes) {
		if (!p.rango) continue;
		let conSimbolo = false;
		for (let n = Math.max(1, p.rango.inicio); n <= Math.min(total, p.rango.fin); n++) {
			if (porLinea.has(n)) continue;
			porLinea.set(n, { pasaje: p, primera: !conSimbolo });
			conSimbolo = true;
		}
	}
	return porLinea;
}

/** El fondo de una línea anotada: la tinta de su símbolo, o un fondo neutro (distinto del de un salto) si no tiene o no es de los del lector. */
export function clasesDeLinea(p: PasajeAnotado): string {
	return (p.simbolo && FONDO_DE_LINEA[p.simbolo]) || "bg-muted";
}

const FONDO_DE_LINEA: Partial<Record<Simbolo, string>> = {
	"?": "bg-warning/20", "⚠": "bg-warning/20", "X": "bg-error/20", "★": "bg-success/20",
};

/** Un trozo de un párrafo cubierto (o no) por la cita de un pasaje anotado. */
export interface Trozo { texto: string; pasaje: PasajeAnotado | null; primero: boolean }

/**
 * Cada párrafo partido en trozos según los pasajes cuya cita se reencuentra en el texto de la página (los párrafos unidos con
 * un salto doble, de modo que una cita que cruza párrafos también se encuentra). Donde dos citas se pisan manda la última.
 */
export function trocear(parrafos: readonly string[], pasajes: readonly PasajeAnotado[]): Trozo[][] {
	const inicios: number[] = [];
	let total = 0;
	for (const p of parrafos) { inicios.push(total); total += p.length + 2; }
	const pagina = parrafos.join("\n\n");
	const sitios = pasajes.flatMap(p => {
		const r = rawRangeFor(pagina, { text: p.cita, start: 0, end: p.cita.length, prefix: "", suffix: "" });
		return r ? [{ id: p.blockId, ...r }] : [];
	});
	const porId = new Map(pasajes.map(p => [p.blockId, p]));
	const visto = new Set<string>();
	return parrafos.map((p, i) => {
		const desde = inicios[i]!;
		const rangos = sitios.map(s => ({ id: s.id, start: s.start - desde, end: s.end - desde })).filter(r => r.end > 0 && r.start < p.length)
			.map(r => ({ ...r, start: Math.max(0, r.start), end: Math.min(p.length, r.end) }));
		return segmentos(p, rangos).filter(s => s.texto !== "").map((s): Trozo => {
			// Los ids van en el orden de las notas: el último que cubre un trozo es el más reciente.
			const id = s.ids.at(-1);
			const elegido = id ? porId.get(id)! : null;
			const primero = !!elegido && !visto.has(elegido.blockId);
			if (elegido) visto.add(elegido.blockId);
			return { texto: s.texto, pasaje: elegido, primero };
		});
	});
}

/** Una nota resuelta, o una sin símbolo, solo se subraya; las demás llevan fondo en la tinta de su símbolo. */
export const subrayada = (p: PasajeAnotado): boolean => p.simbolo === null || p.estado === "resuelta";

/** Las clases de un trozo: el fondo suave y el símbolo delante (con los colores del tema), o el subrayado punteado. */
export function clasesDePasaje(p: PasajeAnotado, primero: boolean): string {
	if (subrayada(p)) return "underline decoration-dotted decoration-muted-foreground underline-offset-4";
	const fondo = FONDO[p.simbolo!] ?? FONDO_POR_DEFECTO;
	return `rounded-sm ${fondo}${primero ? " before:mr-1 before:align-super before:text-xs before:font-sans before:content-[attr(data-simbolo)]" : ""}`;
}

// Cada símbolo con su tinta del cuaderno (`tintaDe` de `pagina.ts`): dudas y cautelas en ámbar, errores en rojo, lo importante en verde.
const FONDO: Partial<Record<Simbolo, string>> = {
	"?": "bg-warning/20 before:text-warning", "⚠": "bg-warning/20 before:text-warning",
	"X": "bg-error/20 before:text-error", "★": "bg-success/20 before:text-success",
};
const FONDO_POR_DEFECTO = "bg-accent before:text-foreground";
