/**
 * Plantilla del componente `Widget` (ADR 0010) del catálogo `nucleo`: un visual en línea (SVG o fragmento HTML) que el
 * tutor escribe y la app pinta en un iframe aislado. Solo resuelta: la herramienta responde al instante y la superficie
 * no tiene acciones de respuesta. El código viaja tal cual en la superficie; la vista lo aísla (sandbox sin mismo
 * origen y CSP propia), así que nunca toca la app ni sus datos.
 */

import { NUCLEO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";

/** Tamaño máximo del código de un widget (caracteres). Un widget en línea es pequeño; lo grande es un `demo`. */
export const MAX_CODIGO_WIDGET = 60_000;

/** Lo que `widget` guarda en su `details`. */
export interface DetallesDeWidget {
	title: string;
	code: string;
}

/** ¿Son los `details` de un widget, legibles? */
export function esDetallesDeWidget(value: unknown): value is DetallesDeWidget {
	const v = value as Partial<DetallesDeWidget> | null | undefined;
	return typeof v?.title === "string" && typeof v.code === "string" && v.code.length > 0 && v.code.length <= MAX_CODIGO_WIDGET;
}

/** Superficie resuelta de un widget. */
export function widgetResuelto(toolCallId: string, d: DetallesDeWidget): A2uiCreateSurface {
	return {
		version: "1.0",
		createSurface: {
			surfaceId: toolCallId,
			catalogId: NUCLEO_CATALOG_ID,
			components: [{ id: "root", component: "Widget", titulo: d.title, codigo: d.code }],
		},
	};
}
