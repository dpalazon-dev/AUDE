/**
 * Plantilla del componente `Imagen` del catálogo `nucleo` (ADR 0008, ticket 21): una imagen del alumno que el tutor enseña
 * (`show_image`). Solo resuelta: la herramienta responde al instante. La superficie lleva la referencia (`snapshotId`), nunca
 * los bytes, y no tiene acciones de respuesta.
 */

import { NUCLEO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";

/** La instantánea mínima que `show_image` guarda en su `details`. */
export interface DetallesDeImagen {
	path: string;
	caption?: string;
	mimeType: "image/png" | "image/jpeg";
	snapshotId: string;
	width: number;
	height: number;
}

/** ¿Son los `details` de una imagen mostrada, legibles? */
export function esDetallesDeImagen(value: unknown): value is DetallesDeImagen {
	const v = value as Partial<DetallesDeImagen> | null | undefined;
	return (
		typeof v?.snapshotId === "string" &&
		/^[a-f0-9]{64}$/.test(v.snapshotId) &&
		(v.mimeType === "image/png" || v.mimeType === "image/jpeg") &&
		typeof v.path === "string" &&
		typeof v.width === "number" &&
		typeof v.height === "number"
	);
}

/** Superficie resuelta de una imagen mostrada. Sirve al servidor (en el `details` del resultado) y al adaptador de las antiguas. */
export function imagenResuelta(toolCallId: string, d: DetallesDeImagen): A2uiCreateSurface {
	return {
		version: "1.0",
		createSurface: {
			surfaceId: toolCallId,
			catalogId: NUCLEO_CATALOG_ID,
			components: [
				{
					id: "root",
					component: "Imagen",
					snapshotId: d.snapshotId,
					ruta: d.path,
					mimeType: d.mimeType,
					ancho: d.width,
					alto: d.height,
					...(d.caption ? { leyenda: d.caption } : {}),
				},
			],
		},
	};
}

/** Adaptador de lectura de una imagen guardada antes de A2UI (sin `details.a2ui`); `undefined` si no se puede leer. */
export function imagenResueltaAntigua(toolCallId: string, saved: unknown): A2uiCreateSurface | undefined {
	return esDetallesDeImagen(saved) ? imagenResuelta(toolCallId, saved) : undefined;
}
