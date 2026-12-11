/**
 * Plantilla de `CierreDeBloque` del catálogo `estudio` (ADR 0008, ticket 23): la constancia de que quien estudia cerró un bloque de
 * trabajo en una unidad, con su línea de cambio (Δ) y sus dudas (?). La reconstrucción, el contraste y la reparación se quedan
 * en la conversación. Pura y determinista; proyección del hecho `cierre-bloque` de la unidad (spec, decisión de cierre 5).
 * `surfaceId` = `CierreDeBloque:<id de la unidad>:<posición del hecho>`.
 *
 * Solo tiene estado resuelto: no hay nada que decidir. Lleva dos funciones locales: `abrirUnidad`, para el enlace a la unidad, y,
 * solo con la unidad activa, `abrirDestino` hacia su pantalla de práctica («Practicar esta unidad»).
 */

import { ESTUDIO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";
import { surfaceIdDeRegistro } from "./propuestas-del-plan.ts";

export interface DatosDeCierreDeBloque {
	/** El id del cierre: `<id de la unidad>:<posición del hecho entre los de la unidad>`. */
	id: string;
	unitId: string;
	unidad: string;
	/** El día del cierre, AAAA-MM-DD. */
	fecha: string;
	delta?: string;
	dudas?: string;
	/** La ruta de la pantalla de práctica de la unidad, solo si la unidad está activa (archivada, no se ofrece practicarla). */
	rutaPracticar?: string;
}

export const cierreDeBloque = (d: DatosDeCierreDeBloque): A2uiCreateSurface => ({
	version: "1.0",
	createSurface: {
		surfaceId: surfaceIdDeRegistro("CierreDeBloque", d.id),
		catalogId: ESTUDIO_CATALOG_ID,
		components: [{
			id: "root",
			component: "CierreDeBloque",
			unidad: d.unidad,
			fecha: d.fecha,
			...(d.delta ? { delta: d.delta } : {}),
			...(d.dudas ? { dudas: d.dudas } : {}),
			abrir: { functionCall: { "@call": "abrirUnidad", args: { id: d.unitId } } },
			...(d.rutaPracticar ? { practicar: { functionCall: { "@call": "abrirDestino", args: { ruta: d.rutaPracticar } } } } : {}),
		}],
	},
});
