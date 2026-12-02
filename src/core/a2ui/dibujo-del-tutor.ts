/**
 * Plantilla de `DibujoDelTutor` del catálogo `estudio` (ADR 0008, ticket 25): un diagrama Mermaid que el tutor dibujó a
 * petición del proyecto, en el margen de Cuadernos. Pura y determinista.
 *
 * Como `OfertaDelMargen`, nace SIN turno: la verdad es el dibujo guardado en el comentario y la superficie es su proyección.
 * El ancla es el comentario. `surfaceId` = `DibujoDelTutor:<id>` con `id` = `<cuaderno>:<comentario>:<dibujo>`. Un dibujo
 * no tiene estados: existe o se quitó (entonces ya no hay registro). Lleva el código Mermaid como propiedad (el cliente lo
 * sanea y lo pinta con el renderizador único de la app) y la función local de quitarlo, sin turno.
 */

import { ESTUDIO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";
import { surfaceIdDeRegistro } from "./propuestas-del-plan.ts";

export interface DatosDeDibujoDelTutor {
	cuadernoId: string;
	comentarioId: string;
	dibujoId: string;
	/** El código Mermaid, tal como se guardó. */
	codigo: string;
	/** Quién lo dibujó. */
	firma: string;
}

/** El id del registro de un dibujo: el cuaderno, el comentario (su ancla) y el dibujo. */
export const idDeDibujo = (d: Pick<DatosDeDibujoDelTutor, "cuadernoId" | "comentarioId" | "dibujoId">) => `${d.cuadernoId}:${d.comentarioId}:${d.dibujoId}`;

/** Lo contrario: null si no tiene esa forma. */
export function partesDeDibujo(id: string): { cuadernoId: string; comentarioId: string; dibujoId: string } | null {
	const m = /^([A-Za-z0-9_-]+):([A-Za-z0-9_-]+):([A-Za-z0-9_-]+)$/.exec(id);
	return m ? { cuadernoId: m[1]!, comentarioId: m[2]!, dibujoId: m[3]! } : null;
}

export function dibujoDelTutor(d: DatosDeDibujoDelTutor): A2uiCreateSurface {
	return {
		version: "1.0",
		createSurface: {
			surfaceId: surfaceIdDeRegistro("DibujoDelTutor", idDeDibujo(d)),
			catalogId: ESTUDIO_CATALOG_ID,
			components: [{
				id: "root",
				component: "DibujoDelTutor",
				codigo: d.codigo,
				firma: d.firma,
				ocupado: { "@path": "/ocupado" },
				error: { "@path": "/error" },
				quitar: { functionCall: { "@call": "quitarDibujo", args: { cuadernoId: d.cuadernoId, comentarioId: d.comentarioId, dibujoId: d.dibujoId } } },
			}],
			dataModel: { ocupado: false, error: "" },
		},
	};
}
