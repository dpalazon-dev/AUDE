/**
 * Plantilla de `OfertaDelMargen` del catálogo `estudio` (ADR 0008, ticket 24): lo que el tutor ofrece junto a un comentario
 * del margen de Cuadernos (una pregunta de recuperación, un hecho para la base o una conexión). Pura y determinista.
 *
 * La superficie nace SIN turno: la verdad es la propuesta del comentario, que guarda su estado, y la superficie es su
 * proyección (spec, decisión de cierre 5). El ancla es el comentario. `surfaceId` = `OfertaDelMargen:<id>` con
 * `id` = `<cuaderno>:<comentario>:<propuesta>`, estable entre lecturas. Es el camino de cualquier emisor sin turno (el
 * tutor proactivo del margen y el que venga): guardar la propuesta en el comentario, avisar por `/api/events` y que quien
 * la muestra la relea; nada de esto pasa por el chat ni por un plugin.
 *
 * - PENDIENTE: contenido, `ocupado`/`error` en el modelo de datos y las funciones locales (sin turno) de aceptar, descartar
 *   y, en una conexión, abrir el destino. Si ya no aplica (`caducada`), solo se puede descartar.
 * - RESUELTA: solo el contenido y el estado.
 */

import { ESTUDIO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";
import { surfaceIdDeRegistro } from "./propuestas-del-plan.ts";

interface Base {
	cuadernoId: string;
	comentarioId: string;
	propuestaId: string;
	estado: "pendiente" | "aceptada" | "descartada";
	/** Solo pendiente: por qué ya no se puede aceptar; entonces solo admite descartarse. */
	caducada?: string | null;
}

export type DatosDeOfertaDelMargen = Base & (
	| { tipo: "recuperacion"; pregunta: string; respuesta: string }
	| { tipo: "hecho"; afirmacion: string; cita: string; pagina: number }
	| { tipo: "conexion"; titulo: string; motivo: string; destino: "unidad" | "cuaderno"; ruta: string }
);

/** El id del registro de una oferta: el cuaderno, el comentario (su ancla) y la propuesta. */
export const idDeOferta = (d: Pick<Base, "cuadernoId" | "comentarioId" | "propuestaId">) => `${d.cuadernoId}:${d.comentarioId}:${d.propuestaId}`;

/** Lo contrario: null si no tiene esa forma. */
export function partesDeOferta(id: string): { cuadernoId: string; comentarioId: string; propuestaId: string } | null {
	const m = /^([A-Za-z0-9_-]+):([A-Za-z0-9_-]+):([A-Za-z0-9_-]+)$/.exec(id);
	return m ? { cuadernoId: m[1]!, comentarioId: m[2]!, propuestaId: m[3]! } : null;
}

const funcion = (nombre: string, args: Record<string, unknown>) => ({ functionCall: { "@call": nombre, args } });

export function ofertaDelMargen(d: DatosDeOfertaDelMargen): A2uiCreateSurface {
	const caducada = d.estado === "pendiente" && d.caducada ? d.caducada : undefined;
	const contenido = {
		id: "root",
		component: "OfertaDelMargen",
		estado: d.estado,
		tipo: d.tipo,
		...(d.tipo === "recuperacion" ? { pregunta: d.pregunta, respuesta: d.respuesta } : {}),
		...(d.tipo === "hecho" ? { afirmacion: d.afirmacion, cita: d.cita, pagina: d.pagina } : {}),
		...(d.tipo === "conexion" ? { titulo: d.titulo, motivo: d.motivo, destino: d.destino, ruta: d.ruta } : {}),
		...(caducada ? { caducada } : {}),
	};
	const ids = { cuadernoId: d.cuadernoId, comentarioId: d.comentarioId, propuestaId: d.propuestaId };
	return {
		version: "1.0",
		createSurface: {
			surfaceId: surfaceIdDeRegistro("OfertaDelMargen", idDeOferta(d)),
			catalogId: ESTUDIO_CATALOG_ID,
			components: [
				d.estado === "pendiente"
					? {
							...contenido,
							ocupado: { "@path": "/ocupado" },
							error: { "@path": "/error" },
							// Una conexión no se acepta, se abre; una oferta caducada solo admite descartarse.
							...(d.tipo === "conexion" ? { abrir: funcion("abrirDestino", { ruta: d.ruta }) } : {}),
							...(d.tipo !== "conexion" && !caducada ? { aceptar: funcion("aceptarOferta", ids) } : {}),
							descartar: funcion("descartarOferta", ids),
						}
					: contenido,
			],
			...(d.estado === "pendiente" ? { dataModel: { ocupado: false, error: "" } } : {}),
		},
	};
}
