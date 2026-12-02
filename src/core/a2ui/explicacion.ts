/**
 * Plantilla del componente `Explicacion` del catálogo `nucleo` (ADR 0008, decisión de cierre 4): `explain` (la
 * comprobación de la fase de enseñar) y `recall` (el recuerdo libre del sondeo) piden escribir con las propias palabras.
 * Pura y determinista, sin React ni zod, como la de `Pregunta`: la usan el servidor (la superficie resuelta y la
 * acción) y el cliente (la pendiente, derivada de los argumentos de la llamada).
 *
 * El cliente nunca califica un texto libre: la valoración es la siguiente respuesta del tutor. Lo que se enseña al
 * enviar es la respuesta que el tutor comprometió antes de plantear la pregunta (`correctAnswer`), que nunca viaja en
 * la superficie pendiente.
 */

import { buildAnswer, normalizeQuizType, type QuestionAnswerData, type QuestionData } from "../question-core.ts";
import { parseExplainInput } from "../tool-parts.ts";
import { A2uiActionError, NUCLEO_CATALOG_ID, type A2uiActionMessage, type A2uiCreateSurface, type DetallesA2ui } from "./protocolo.ts";
import { MAX_TEXTO_PREGUNTA, razonamientosDe } from "./pregunta.ts";

/** Las herramientas que se pintan como `Explicacion`. */
export type HerramientaDeExplicacion = "explain" | "recall";

/** El nombre de la acción de `Explicacion` que abre turno con el tutor. */
export const EXPLICACION_RESPONDER = "responder";

export function etiquetaDeExplicacion(herramienta: HerramientaDeExplicacion): string {
	return herramienta === "recall" ? "Recuerdo" : "Explicación";
}

/** QuestionData canónica de un `explain`/`recall`: texto libre, con la respuesta comprometida. `undefined` si la llamada
 *  no se puede pintar (falta la pregunta o el compromiso). */
export function explainQuestionData(toolCallId: string, rawInput: unknown): QuestionData | undefined {
	const input = parseExplainInput(rawInput);
	if (!input) return undefined;
	return {
		id: toolCallId,
		kind: "explain",
		questionType: normalizeQuizType((rawInput as { type?: unknown }).type),
		question: input.question,
		context: input.details,
		mode: "text",
		options: [],
		committedAnswer: input.correctAnswer,
		createdAt: new Date().toISOString(),
	};
}

function contenido(herramienta: HerramientaDeExplicacion, qd: QuestionData) {
	return {
		id: "root",
		component: "Explicacion",
		etiqueta: etiquetaDeExplicacion(herramienta),
		enunciado: qd.question,
		...(qd.context ? { detalles: qd.context } : {}),
	};
}

/** Superficie PENDIENTE: el contenido y la acción `responder`. La respuesta comprometida nunca viaja en ella. */
export function explicacionPendiente(herramienta: HerramientaDeExplicacion, toolCallId: string, rawInput: unknown): A2uiCreateSurface | undefined {
	const qd = explainQuestionData(toolCallId, rawInput);
	if (!qd) return undefined;
	return {
		version: "1.0",
		createSurface: {
			surfaceId: toolCallId,
			catalogId: NUCLEO_CATALOG_ID,
			components: [
				{
					...contenido(herramienta, qd),
					estado: "pendiente",
					texto: { "@path": "/texto" },
					razonamiento: { "@path": "/razonamiento" },
					legible: { "@path": "/legible" },
					responder: {
						event: {
							name: EXPLICACION_RESPONDER,
							userMessage: { "@path": "/legible" },
							context: { texto: { "@path": "/texto" }, razonamiento: { "@path": "/razonamiento" } },
						},
					},
				},
			],
			dataModel: { texto: "", razonamiento: "", legible: "" },
		},
	};
}

/** Superficie de una explicación que quedó sin responder: resuelta y neutra. No enseña la respuesta comprometida, que
 *  quien estudia nunca llegó a ver. */
export function explicacionSinRespuesta(herramienta: HerramientaDeExplicacion, toolCallId: string, rawInput: unknown): A2uiCreateSurface | undefined {
	const qd = explainQuestionData(toolCallId, rawInput);
	if (!qd) return undefined;
	return {
		version: "1.0",
		createSurface: {
			surfaceId: toolCallId,
			catalogId: NUCLEO_CATALOG_ID,
			components: [{ ...contenido(herramienta, qd), estado: "resuelta", resultado: { texto: "", sinRespuesta: true } }],
			dataModel: {},
		},
	};
}

/** Lo que lleva la resuelta: el texto de quien estudia, la respuesta comprometida del tutor y su razonamiento mientras leía. */
export function resultadoDeExplicacion(herramienta: HerramientaDeExplicacion, answer: QuestionAnswerData, comprometida: string | undefined) {
	return {
		texto: answer.text ?? "",
		// `recall` es el recuerdo libre del sondeo (decisión de cierre 3): no revela la solución. El tutor sí la tiene.
		...(comprometida && herramienta === "explain" ? { comprometida } : {}),
		...razonamientosDe(answer),
	};
}

/** Superficie RESUELTA: mismo `surfaceId`, con el resultado en línea. */
export function explicacionResuelta(herramienta: HerramientaDeExplicacion, toolCallId: string, rawInput: unknown, answer: QuestionAnswerData): A2uiCreateSurface | undefined {
	const qd = explainQuestionData(toolCallId, rawInput);
	if (!qd) return undefined;
	return {
		version: "1.0",
		createSurface: {
			surfaceId: toolCallId,
			catalogId: NUCLEO_CATALOG_ID,
			components: [{ ...contenido(herramienta, qd), estado: "resuelta", resultado: resultadoDeExplicacion(herramienta, answer, answer.committed ?? qd.committedAnswer) }],
			dataModel: {},
		},
	};
}

function textoDe(raw: unknown, campo: string): string {
	if (raw === undefined || raw === null || raw === "") return "";
	if (typeof raw !== "string") throw new A2uiActionError(`${campo} no es texto`);
	const texto = raw.trim();
	if (texto.length > MAX_TEXTO_PREGUNTA) throw new A2uiActionError(`${campo} demasiado largo`);
	return texto;
}

/** La acción `responder` → el registro de respuesta (la misma `buildAnswer` del dock: sin calificar, con la respuesta
 *  comprometida), con la superficie resuelta y la acción tal cual. Rechaza sin escribir nada una acción desconocida o
 *  una explicación vacía. El razonamiento (el de «Razonar» mientras se lee) viaja por su canal, `readingThinking`. */
export function resolverExplicacionDesdeAccion(herramienta: HerramientaDeExplicacion, toolCallId: string, rawInput: unknown, action: A2uiActionMessage): QuestionAnswerData & DetallesA2ui {
	if (action.name !== EXPLICACION_RESPONDER) throw new A2uiActionError(`acción desconocida: ${action.name}`);
	if (action.sourceComponentId !== "root") throw new A2uiActionError("componente de origen desconocido");
	const qd = explainQuestionData(toolCallId, rawInput);
	if (!qd) throw new A2uiActionError("la pregunta no se puede pintar");
	const texto = textoDe(action.context.texto, "texto");
	if (texto === "") throw new A2uiActionError("respuesta vacía");
	const razonamiento = textoDe(action.context.razonamiento, "razonamiento");
	const answer = buildAnswer(qd, { dontKnow: false, text: texto, ...(razonamiento ? { readingThinking: razonamiento } : {}) }, herramienta);
	const a2ui = explicacionResuelta(herramienta, toolCallId, rawInput, answer);
	if (!a2ui) throw new A2uiActionError("la pregunta no se puede pintar");
	return { ...answer, a2ui, a2uiAction: action };
}
