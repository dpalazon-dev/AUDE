/**
 * Adaptador de lectura de las explicaciones antiguas (ADR 0008, ticket 19): el resultado de una respuesta de `explain` o
 * `recall` guardada antes de A2UI (sin `details.a2ui`) se lee como la superficie resuelta de `Explicacion`. Nunca se
 * reescribe la transcripción: el texto de quien estudia y su razonamiento son los registrados, y la respuesta comprometida
 * es la del registro o, si falta, la de la llamada (como en la tarjeta de siempre).
 */

import { answerForPresentation } from "../answer-presentation.ts";
import type { QuestionAnswerData } from "../question-core.ts";
import { NUCLEO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";
import { etiquetaDeExplicacion, resultadoDeExplicacion, type HerramientaDeExplicacion } from "./explicacion.ts";

/** La instantánea mínima para poder leerla: sin esto, la tarjeta de siempre. */
function esRespuestaLegible(raw: unknown): raw is QuestionAnswerData {
	if (typeof raw !== "object" || raw === null) return false;
	const a = raw as Partial<QuestionAnswerData>;
	return a.kind === "explain" && typeof a.questionText === "string" && typeof a.text === "string" && a.text.trim() !== "";
}

/** La superficie resuelta de una respuesta antigua de `explain`/`recall`. `undefined` (y entonces se pinta la tarjeta de
 *  siempre) si la respuesta es un descarte o no se puede leer. */
export function explicacionResueltaAntigua(herramienta: HerramientaDeExplicacion, toolCallId: string, input: unknown, saved: unknown): A2uiCreateSurface | undefined {
	try {
		if (!esRespuestaLegible(saved) || saved.dismissed) return undefined;
		const answer = answerForPresentation(saved, input);
		return {
			version: "1.0",
			createSurface: {
				surfaceId: toolCallId,
				catalogId: NUCLEO_CATALOG_ID,
				components: [
					{
						id: "root",
						component: "Explicacion",
						etiqueta: etiquetaDeExplicacion(herramienta),
						enunciado: answer.questionText,
						...(contextoDe(input) ? { detalles: contextoDe(input) } : {}),
						estado: "resuelta",
						resultado: resultadoDeExplicacion(herramienta, answer, answer.committed),
					},
				],
				dataModel: {},
			},
		};
	} catch {
		return undefined;
	}
}

function contextoDe(input: unknown): string | undefined {
	const details = (input as { details?: unknown } | null)?.details;
	return typeof details === "string" && details !== "" ? details : undefined;
}
