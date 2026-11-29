/**
 * Plantilla de `RecomendacionDelTutor` del catálogo `estudio` (spec «Recomendaciones del tutor», ticket 18): lo que el
 * tutor dice cuando una recomendación se hace vigente. Pura y determinista.
 *
 * La superficie nace SIN turno: la verdad es el registro de la recomendación y la superficie es su proyección (spec,
 * decisión de cierre 5). `surfaceId` = `RecomendacionDelTutor:<id del registro>`.
 *
 * - VIGENTE: el contenido, `ocupado`/`error` en el modelo de datos y las tres funciones locales (sin turno): «Hablarlo»,
 *   «Más tarde» y «Descartar».
 * - CERRADA (aceptada, descartada o caducada): solo el contenido y el estado; la vista no pinta nada.
 */

import { ESTUDIO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";
import { surfaceIdDeRegistro } from "./propuestas-del-plan.ts";

export interface DatosDeRecomendacionDelTutor {
	id: string;
	estado: "vigente" | "aceptada" | "descartada" | "caducada";
	/** El id del objeto al que se ancla (el plan o la unidad). */
	ancla: string;
	/** Los ids de las filas destacadas, o vacío. */
	elementos: string[];
	titulo: string;
	visto: string;
	recomendado: string;
}

const funcion = (nombre: string, args: Record<string, unknown>) => ({ functionCall: { "@call": nombre, args } });

export function recomendacionDelTutor(d: DatosDeRecomendacionDelTutor): A2uiCreateSurface {
	const contenido = { id: "root", component: "RecomendacionDelTutor", estado: d.estado, ancla: d.ancla, elementos: d.elementos, titulo: d.titulo, visto: d.visto, recomendado: d.recomendado };
	const vigente = d.estado === "vigente";
	return {
		version: "1.0",
		createSurface: {
			surfaceId: surfaceIdDeRegistro("RecomendacionDelTutor", d.id),
			catalogId: ESTUDIO_CATALOG_ID,
			components: [
				vigente
					? {
							...contenido,
							ocupado: { "@path": "/ocupado" },
							error: { "@path": "/error" },
							hablar: funcion("hablarRecomendacion", { id: d.id, titulo: d.titulo }),
							masTarde: funcion("aplazarRecomendacion", { id: d.id }),
							descartar: funcion("descartarRecomendacion", { id: d.id }),
						}
					: contenido,
			],
			...(vigente ? { dataModel: { ocupado: false, error: "" } } : {}),
		},
	};
}
