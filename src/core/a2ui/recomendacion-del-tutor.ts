/**
 * Plantilla de `RecomendacionDelTutor` del catálogo `estudio` (spec «Recomendaciones del tutor»): lo que el tutor dice cuando una
 * recomendación se hace vigente, como una tarjeta de su página. Pura y determinista.
 *
 * La superficie nace SIN turno: la verdad es el registro de la recomendación y la superficie es su proyección (spec,
 * decisión de cierre 5). `surfaceId` = `RecomendacionDelTutor:<id del registro>`.
 *
 * - VIGENTE: el contenido, `ocupado`/`error` en el modelo de datos y las funciones locales (sin turno): «Hablarlo» y «Descartar».
 *   La acción principal depende de lo que traiga: con una Propuesta, «Aplicar al plan» (`aplicarCambio`, la misma función que «Por decidir»)
 *   para un cambio de plan o «Aceptar la definición» (`aceptarCapacidad`, la misma de la sugerencia de la unidad) para la capacidad y el criterio;
 *   sin Propuesta pero con destino, «Empezar práctica» o «Ir a la unidad» (`abrirDestino`); si no hay ninguna, la principal es «Hablarlo».
 *   El título es el consejo y la línea de porqué va debajo; lo visto, lo recomendado y los pasos van plegados en «Por qué te lo digo».
 * - CERRADA (aceptada, descartada o caducada): solo el contenido y el estado; la vista no pinta nada.
 */

import { ESTUDIO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";
import { surfaceIdDeRegistro } from "./propuestas-del-plan.ts";

export const TIPOS_DE_RECOMENDACION = ["plan-en-riesgo", "priorizar-area", "tema-abandonado", "cambiar-enfoque", "preparar-hito", "planificar-tarea"] as const;
export type TipoDeRecomendacion = typeof TIPOS_DE_RECOMENDACION[number];

export interface DatosDeRecomendacionDelTutor {
	id: string;
	estado: "vigente" | "aceptada" | "descartada" | "caducada";
	/** La Propuesta que trae, pendiente y todavía sin decidir, con sus líneas legibles: el cambio de plan (su id es el del registro `PlanProposal`; las líneas, las de «Por decidir»)
	 *  o, con `capacidad`, la sugerencia de capacidad y criterio de una unidad (su id es el de la unidad y `revision`, la que se leyó). */
	propuesta?: { id: string; lineas: string[]; capacidad?: { revision: number } };
	titulo: string;
	tipo: TipoDeRecomendacion;
	/** El título de la tarjeta: el consejo, sin fechas ni recuentos. */
	consejo: string;
	/** Una sola línea de porqué, en tono de tutor. */
	porque: string;
	visto: string;
	recomendado: string;
	/** Los pasos que redactó el modelo (tres o cuatro, en «Planificar una tarea»): una lista numerada tras `recomendado`. */
	pasos?: string[];
	/** Adónde lleva «Empezar» (una ruta de la app); solo sin Propuesta. */
	empezar?: { ruta: string };
}

const funcion = (nombre: string, args: Record<string, unknown>) => ({ functionCall: { "@call": nombre, args } });

export function recomendacionDelTutor(d: DatosDeRecomendacionDelTutor): A2uiCreateSurface {
	const contenido = { id: "root", component: "RecomendacionDelTutor", estado: d.estado, titulo: d.titulo, tipo: d.tipo, consejo: d.consejo, porque: d.porque, visto: d.visto, recomendado: d.recomendado, ...(d.pasos?.length ? { pasos: d.pasos } : {}), ...(d.propuesta ? { propuesta: d.propuesta.lineas, ...(d.propuesta.capacidad ? { propuestaDe: "capacidad" } : {}) } : {}) };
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
							descartar: funcion("descartarRecomendacion", { id: d.id }),
							...(d.propuesta ? { aplicar: d.propuesta.capacidad ? funcion("aceptarCapacidad", { id: d.propuesta.id, revision: d.propuesta.capacidad.revision }) : funcion("aplicarCambio", { id: d.propuesta.id }) } : d.empezar ? { empezar: funcion("abrirDestino", { ruta: d.empezar.ruta }) } : {}),
						}
					: contenido,
			],
			...(vigente ? { dataModel: { ocupado: false, error: "" } } : {}),
		},
	};
}
