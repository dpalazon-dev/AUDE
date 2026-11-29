/**
 * Adaptador de lectura de los steers antiguos (ADR 0008, ticket 21): un steer de resultado guardado antes de A2UI (sin
 * `details.a2ui`) se lee como la superficie resuelta de `Trabajo`, derivada de sus propios `details`. No reescribe nada.
 */

import { isSubagentFailure, type JobKind, type JobResult } from "../contracts/jobs.ts";
import { surfaceOfDetails, type A2uiCreateSurface } from "./protocolo.ts";
import { esHerramientaDeTrabajo, trabajoResuelta } from "./trabajo.ts";

/** La superficie resuelta de un steer de resultado: la guardada en su `details` o, si no la hay, la derivada de ellos.
 *  `undefined` si los `details` no son de un resultado legible. */
export function superficieDeSteer(details: unknown): A2uiCreateSurface | undefined {
	const d = details as { jobId?: unknown; kind?: unknown; toolCallId?: unknown; result?: unknown } | null | undefined;
	if (!d || typeof d.jobId !== "string" || typeof d.toolCallId !== "string" || typeof d.kind !== "string" || !esHerramientaDeTrabajo(d.kind)) return undefined;
	// Sin resultado (un aborto o un fallo de entrega) no hay nada que pintar: sigue como traza.
	if (typeof d.result !== "object" || d.result === null) return undefined;
	const guardada = surfaceOfDetails(d);
	if (guardada?.createSurface.surfaceId === d.toolCallId) return guardada;
	let fallo: boolean;
	try {
		fallo = isSubagentFailure(d.kind as JobKind, d.result as JobResult);
	} catch {
		fallo = true;
	}
	return trabajoResuelta({ id: d.jobId, kind: d.kind, toolCallId: d.toolCallId }, fallo);
}
