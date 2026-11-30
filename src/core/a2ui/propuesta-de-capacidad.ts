/**
 * Plantilla de `PropuestaDeCapacidad` del catálogo `estudio` (ADR 0008, ticket 23): la capacidad y el criterio que el tutor
 * sugiere para una unidad. Pura y determinista, como las del plan; mismo contrato (spec, decisión de cierre 5): el
 * resultado de la herramienta lleva solo el id de la unidad y Estudio genera la superficie al leer la sugerencia de la unidad,
 * con el estado que tenga (pendiente, aceptada o descartada). `surfaceId` = `PropuestaDeCapacidad:<id de la unidad>`.
 *
 * - PENDIENTE: contenido, `ocupado`/`error` en el modelo de datos y las funciones locales (sin turno) de aceptar, descartar
 *   y abrir la unidad.
 * - RESUELTA: solo el contenido y el estado.
 */

import { ESTUDIO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";
import { surfaceIdDeRegistro } from "./propuestas-del-plan.ts";

export interface DatosDePropuestaDeCapacidad {
	/** El id de la unidad. */
	id: string;
	/** La revisión de la unidad que se leyó: las acciones la envían para no decidir sobre algo que ya cambió. */
	revision: number;
	unidad: string;
	capacidad: string;
	criterio: string;
	estado: "pendiente" | "aceptada" | "descartada";
}

const funcion = (nombre: string, args: Record<string, unknown>) => ({ functionCall: { "@call": nombre, args } });

export function propuestaDeCapacidad(d: DatosDePropuestaDeCapacidad): A2uiCreateSurface {
	const contenido = { id: "root", component: "PropuestaDeCapacidad", estado: d.estado, unidad: d.unidad, capacidad: d.capacidad, criterio: d.criterio };
	return {
		version: "1.0",
		createSurface: {
			surfaceId: surfaceIdDeRegistro("PropuestaDeCapacidad", d.id),
			catalogId: ESTUDIO_CATALOG_ID,
			components: [
				d.estado === "pendiente"
					? {
							...contenido,
							ocupado: { "@path": "/ocupado" },
							error: { "@path": "/error" },
							abrir: funcion("abrirUnidad", { id: d.id }),
							aceptar: funcion("aceptarCapacidad", { id: d.id, revision: d.revision }),
							descartar: funcion("descartarCapacidad", { id: d.id, revision: d.revision }),
						}
					: contenido,
			],
			...(d.estado === "pendiente" ? { dataModel: { ocupado: false, error: "" } } : {}),
		},
	};
}
