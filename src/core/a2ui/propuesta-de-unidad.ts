/**
 * Plantilla de `PropuestaDeUnidad` del catálogo `estudio`: la unidad que el tutor propone para la lección de una conversación
 * (título, capacidad y criterio) y el plan al que se añadiría. Pura y determinista, con el mismo contrato que
 * `PropuestaDeCapacidad`: el resultado de la herramienta lleva solo el id de la unidad y Estudio genera la superficie al leer la
 * unidad, con el estado que tenga (pendiente, aceptada o descartada). `surfaceId` = `PropuestaDeUnidad:<id de la unidad>`.
 *
 * - PENDIENTE: contenido, `ocupado`/`error` en el modelo de datos y las funciones locales (sin turno) de aceptar, descartar
 *   y abrir la unidad.
 * - RESUELTA: solo el contenido y el estado.
 */

import { ESTUDIO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";
import { surfaceIdDeRegistro } from "./propuestas-del-plan.ts";

export interface DatosDePropuestaDeUnidad {
	/** El id de la unidad. */
	id: string;
	/** La revisión de la unidad que se leyó: las acciones la envían para no decidir sobre algo que ya cambió. */
	revision: number;
	unidad: string;
	capacidad: string;
	criterio: string;
	/** El objetivo del plan al que se añadirá como tema; ausente si la unidad queda sin plan. */
	plan?: string;
	/** El título del tema del plan al que se enlazará (o al que se enlazó) la unidad; ausente si se añade un tema nuevo. */
	tema?: string;
	estado: "pendiente" | "aceptada" | "descartada";
}

const funcion = (nombre: string, args: Record<string, unknown>) => ({ functionCall: { "@call": nombre, args } });

export function propuestaDeUnidad(d: DatosDePropuestaDeUnidad): A2uiCreateSurface {
	const contenido = { id: "root", component: "PropuestaDeUnidad", estado: d.estado, unidad: d.unidad, capacidad: d.capacidad, criterio: d.criterio, ...(d.plan ? { plan: d.plan } : {}), ...(d.plan && d.tema ? { tema: d.tema } : {}) };
	return {
		version: "1.0",
		createSurface: {
			surfaceId: surfaceIdDeRegistro("PropuestaDeUnidad", d.id),
			catalogId: ESTUDIO_CATALOG_ID,
			components: [
				d.estado === "pendiente"
					? {
							...contenido,
							ocupado: { "@path": "/ocupado" },
							error: { "@path": "/error" },
							abrir: funcion("abrirUnidad", { id: d.id }),
							aceptar: funcion("aceptarUnidad", { id: d.id, revision: d.revision }),
							descartar: funcion("descartarUnidad", { id: d.id, revision: d.revision }),
						}
					: contenido,
			],
			...(d.estado === "pendiente" ? { dataModel: { ocupado: false, error: "" } } : {}),
		},
	};
}
