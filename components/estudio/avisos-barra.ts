/**
 * Lo que la barra lateral decide con lo que lee (poda del 16-dic-2026, «Mínima interfaz»): qué conversaciones son
 * «Recientes», si hay algo «Pendiente» y qué avisos llevan Inicio y las entradas de «Más». Solo funciones puras;
 * las lecturas y el marcado, en `barra-lateral.tsx`.
 */
import { fechaDeSesion, type ConversacionLista } from "./conversaciones";
import type { MetaConversacion } from "./estado-conversaciones";
import type { LecturaInicio, LecturaPlanes } from "./tipos";

/** Cuántas conversaciones enseña «Recientes» antes de «Ver más». */
export const MAXIMO_RECIENTES = 6;

export interface FilaReciente {
	id: string;
	titulo: string;
	/** El tutor espera su respuesta: la única señal de la fila. */
	espera: boolean;
}

/** Las últimas conversaciones del espacio, de la más reciente a la más antigua, sin las archivadas. `hayMas`: hay otras
 * tras el tope y se ofrece «Ver más». */
export function recientes(
	conversaciones: readonly ConversacionLista[] | null,
	meta: (id: string) => MetaConversacion,
	maximo = MAXIMO_RECIENTES,
): { filas: FilaReciente[]; hayMas: boolean } {
	const todas = (conversaciones ?? [])
		.filter(c => !meta(c.id).archivada)
		.sort((a, b) => new Date(fechaDeSesion(b)).getTime() - new Date(fechaDeSesion(a)).getTime());
	return {
		filas: todas.slice(0, maximo).map(c => ({ id: c.id, titulo: c.title.trim() || "Sin título", espera: meta(c.id).estado === "te-espera" })),
		hayMas: todas.length > maximo,
	};
}

/** «Pendiente» funde «Por decidir» (propuestas del tutor) y las Recomendaciones vigentes: se enseña mientras haya algo y
 * avisa con las decisiones por tomar más las recomendaciones que aún no se han visto. */
export function pendiente({ porDecidir, recomendaciones }: {
	porDecidir: number;
	recomendaciones: readonly { mostradaEn: string | null }[] | null;
}): { visible: boolean; avisos: number } {
	const vigentes = recomendaciones ?? [];
	return { visible: porDecidir + vigentes.length > 0, avisos: porDecidir + vigentes.filter(r => r.mostradaEn === null).length };
}

/** Los repasos que el regulador fijó para hoy o antes; los intentos a medias no cuentan. */
export const repasosDeHoy = (inicio: LecturaInicio | null): number => inicio?.repasos.filter(r => r.fecha !== null).length ?? 0;

/** Progreso tiene contenido en cuanto algún plan tiene elementos con los que medir. */
export const conProgreso = (planes: LecturaPlanes | null): boolean => planes?.planes.some(p => p.total > 0) ?? false;
