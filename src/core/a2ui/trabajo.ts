/**
 * Plantillas del componente `Trabajo` del catálogo `nucleo` (ADR 0008, ticket 21): un trabajo largo en segundo plano
 * (`research`, `pdf`, `demo`, `visual`). Puras y deterministas, sin React ni zod. El `surfaceId` es el `toolCallId` de la
 * llamada que lanza el trabajo, aunque la resuelta viaje en otro mensaje (el steer que entrega el resultado).
 *
 * - PENDIENTE: la deriva el cliente de los argumentos de la llamada y se pinta en el sitio de la llamada. No lleva estado
 *   vivo: el estado (en curso, actividad, tiempo, rechazo, terminado) lo lee la vista de `JobsContext` por `llamada`.
 * - RESUELTA: la genera el servidor al construir el steer, en su `details`, y se pinta en el sitio del steer. Lleva solo la
 *   referencia (`jobId`, `tipo`) y si falló; NUNCA el HTML, el SVG ni el informe: la vista los lee del `details.result` del
 *   mismo mensaje (iframe aislado, SVG saneado, como siempre).
 */

import { NUCLEO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";

export type TipoDeTrabajo = "research" | "pdf" | "demo" | "visual";

/** Las herramientas que lanzan un trabajo, por nombre. */
export const HERRAMIENTAS_DE_TRABAJO: readonly TipoDeTrabajo[] = ["research", "pdf", "demo", "visual"];

export const esHerramientaDeTrabajo = (tool: string): tool is TipoDeTrabajo => (HERRAMIENTAS_DE_TRABAJO as readonly string[]).includes(tool);

/** Superficie PENDIENTE del trabajo lanzado por la llamada `toolCallId`. */
export function trabajoPendiente(tipo: TipoDeTrabajo, toolCallId: string): A2uiCreateSurface {
	return {
		version: "1.0",
		createSurface: {
			surfaceId: toolCallId,
			catalogId: NUCLEO_CATALOG_ID,
			components: [{ id: "root", component: "Trabajo", estado: "pendiente", tipo, llamada: toolCallId }],
		},
	};
}

/** Superficie RESUELTA: mismo `surfaceId` (la llamada), solo la referencia al resultado. */
export function trabajoResuelta(job: { id: string; kind: TipoDeTrabajo; toolCallId: string }, fallo: boolean): A2uiCreateSurface {
	return {
		version: "1.0",
		createSurface: {
			surfaceId: job.toolCallId,
			catalogId: NUCLEO_CATALOG_ID,
			components: [{ id: "root", component: "Trabajo", estado: "resuelta", tipo: job.kind, jobId: job.id, fallo }],
		},
	};
}
