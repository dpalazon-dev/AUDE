/**
 * Plantilla de `BorradorDeConocimiento` del catálogo `estudio` (ADR 0008, ticket 23): un hecho, una pregunta o una síntesis
 * para la base de conocimiento que espera la confirmación de quien estudia. Pura y determinista; proyección del borrador (spec,
 * decisión de cierre 5): el resultado de la herramienta lleva solo el id del borrador. `surfaceId` =
 * `BorradorDeConocimiento:<id del borrador>`.
 *
 * - PENDIENTE: contenido, `ocupado`/`error` en el modelo de datos y las funciones locales (sin turno) de confirmar y descartar.
 * - RESUELTA: solo el contenido y el estado.
 */

import { ESTUDIO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";
import { surfaceIdDeRegistro } from "./propuestas-del-plan.ts";

export interface DatosDeBorradorDeConocimiento {
	/** El id del borrador. */
	id: string;
	tipo: "hecho" | "pregunta" | "sintesis";
	estado: "pendiente" | "confirmado" | "descartado";
	/** Quién lo redactó: de un borrador del tutor se avisa, porque el texto y la cita no son de quien estudia. */
	origen?: "estudiante" | "tutor";
	/** El resumen del borrador: lo que se confirma o descarta. */
	resumen: string;
	/** Solo si dice algo más que el resumen (una pregunta o una síntesis, con su texto). */
	formulacion?: string;
	/**
	 * Solo un hecho: la cita literal de la fuente y, si se conoce, su página o, en un texto, sus líneas («l. 12–18»). `convertida`:
	 * la cita se verificó contra una conversión a texto del original (Word, hoja, HTML), no contra el original.
	 */
	cita?: { texto: string; pagina?: number; lineas?: string; convertida?: true };
	/**
	 * Solo un borrador pendiente: las entidades que reutiliza por nombre o alias y que nacieron en otro Espacio, con el nombre de
	 * ese Espacio. Es un aviso, no una puerta: Confirmar las reutiliza igual.
	 */
	homonimos?: { entidad: string; espacio: string }[];
}

const funcion = (nombre: string, args: Record<string, unknown>) => ({ functionCall: { "@call": nombre, args } });

export function borradorDeConocimiento(d: DatosDeBorradorDeConocimiento): A2uiCreateSurface {
	const contenido = {
		id: "root",
		component: "BorradorDeConocimiento",
		estado: d.estado,
		tipo: d.tipo,
		...(d.origen ? { origen: d.origen } : {}),
		resumen: d.resumen,
		...(d.formulacion && d.formulacion !== d.resumen ? { formulacion: d.formulacion } : {}),
		...(d.cita ? {
			cita: {
				texto: d.cita.texto,
				...(d.cita.pagina ? { pagina: d.cita.pagina } : {}),
				...(d.cita.lineas ? { lineas: d.cita.lineas } : {}),
				...(d.cita.convertida ? { convertida: true } : {}),
			},
		} : {}),
	};
	const homonimos = d.estado === "pendiente" && d.homonimos?.length ? { homonimos: d.homonimos } : {};
	return {
		version: "1.0",
		createSurface: {
			surfaceId: surfaceIdDeRegistro("BorradorDeConocimiento", d.id),
			catalogId: ESTUDIO_CATALOG_ID,
			components: [
				d.estado === "pendiente"
					? {
							...contenido,
							...homonimos,
							ocupado: { "@path": "/ocupado" },
							error: { "@path": "/error" },
							confirmar: funcion("confirmarBorrador", { id: d.id }),
							descartar: funcion("descartarBorrador", { id: d.id }),
						}
					: contenido,
			],
			...(d.estado === "pendiente" ? { dataModel: { ocupado: false, error: "" } } : {}),
		},
	};
}
