/**
 * Plantilla del componente `Pregunta` del catálogo `nucleo`, en sus modos
 * comprobar (`quiz`) y sondear (`probe`, que comparte esquema y calificación con
 * `quiz`; ADR 0008, decisión de cierre 3). Pura y determinista, sin React ni zod: la usan el servidor (la
 * superficie resuelta del resultado de la respuesta y la calificación de la
 * acción) y el cliente (la superficie pendiente, derivada de los argumentos de
 * la llamada, porque el resultado de plantear una pregunta nunca se guarda en
 * la transcripción; ADR 0008).
 */

import {
	CONFIDENCE_STOPS,
	buildAnswer,
	normalizeOptions,
	normalizeQuizType,
	resolveCorrect,
	seededRandom,
	shuffleOptions,
	type QuestionAnswerData,
	type QuestionData,
} from "../question-core.ts";
import { parseAskInput, parseQuizInput } from "../tool-parts.ts";
import { A2uiActionError, NUCLEO_CATALOG_ID, type A2uiActionMessage, type A2uiCreateSurface, type DetallesA2ui } from "./protocolo.ts";

/** Las herramientas que se pintan como `Pregunta`. `quiz` y `probe` comparten esquema y calificación (con respuesta
 *  correcta); `ask_user_question` no califica: pide una decisión o una preferencia. */
export type HerramientaDePregunta = "quiz" | "probe" | "ask_user_question";

/** El modo de `Pregunta` de cada herramienta: `quiz` comprueba con revelado; `probe` sondea sin revelar nada;
 *  `ask_user_question` pregunta a quien estudia, sin respuesta correcta ni veredicto. */
export function modoDe(herramienta: HerramientaDePregunta): "comprobar" | "sondear" | "preguntar" {
	return herramienta === "probe" ? "sondear" : herramienta === "ask_user_question" ? "preguntar" : "comprobar";
}

/** ¿Lleva la escala de confianza? Solo las que tienen respuesta correcta: la confianza declarada es la probabilidad de
 *  haber acertado. */
export function llevaConfianza(herramienta: HerramientaDePregunta): boolean {
	return herramienta !== "ask_user_question";
}

/** Tope del campo de razonamiento y de la respuesta libre. */
export const MAX_TEXTO_PREGUNTA = 4_000;

/** El nombre de la acción de `Pregunta` que abre turno con el tutor. */
export const PREGUNTA_RESPONDER = "responder";

/** QuestionData canónica de un `quiz`: el mismo barajado sembrado por el id de la llamada que el dock, para que la
 *  calificación del servidor y lo que ve el cliente coincidan. `undefined` si la llamada no se puede calificar. */
export function quizQuestionData(toolCallId: string, rawInput: unknown): QuestionData | undefined {
	const input = parseQuizInput(rawInput);
	if (!input) return undefined;
	try {
		const options = shuffleOptions(normalizeOptions(input.options), seededRandom(toolCallId));
		const resolved = resolveCorrect(input.correctAnswer, options);
		if (resolved.error) return undefined;
		return {
			id: toolCallId,
			kind: "quiz",
			questionType: normalizeQuizType((rawInput as { type?: unknown }).type),
			question: input.question,
			context: input.details,
			mode: input.multiSelect ? "multi-select" : "single-select",
			options,
			correctIndices: resolved.indices,
			explanation: input.explanation,
			createdAt: new Date().toISOString(),
		};
	} catch {
		return undefined; // valores de opción duplicados: no se puede calificar
	}
}

/** QuestionData canónica de un `ask_user_question`: sin barajar, con las descripciones de las opciones, y sin
 *  opciones es de texto libre. `undefined` si la llamada no es válida. */
export function askQuestionData(toolCallId: string, rawInput: unknown): QuestionData | undefined {
	const input = parseAskInput(rawInput);
	if (!input) return undefined;
	const options = normalizeOptions(input.options);
	return {
		id: toolCallId,
		kind: "ask",
		question: input.question,
		context: input.details,
		mode: options.length === 0 ? "text" : input.multiSelect ? "multi-select" : "single-select",
		options,
		createdAt: new Date().toISOString(),
	};
}

function questionDataDe(herramienta: HerramientaDePregunta, toolCallId: string, rawInput: unknown): QuestionData | undefined {
	return herramienta === "ask_user_question" ? askQuestionData(toolCallId, rawInput) : quizQuestionData(toolCallId, rawInput);
}

/** La etiqueta de la línea de `Pregunta`: la del tipo de pregunta, no la del veredicto. */
export function etiquetaDe(herramienta: HerramientaDePregunta, questionType?: string): string {
	return herramienta === "probe" ? "Sondeo" : herramienta === "ask_user_question" ? "Pregunta" : questionType === "predict" ? "Predicción" : "Comprobación";
}

function contenido(herramienta: HerramientaDePregunta, qd: QuestionData) {
	return {
		id: "root",
		component: "Pregunta",
		modo: modoDe(herramienta),
		etiqueta: etiquetaDe(herramienta, qd.questionType),
		enunciado: qd.question,
		...(qd.context ? { detalles: qd.context } : {}),
		opciones: qd.options.map((o) => ({
			label: o.label,
			value: o.value,
			// Las descripciones solo en ask: en quiz delatan la correcta (decisión del dueño, 2026-09-26).
			...(herramienta === "ask_user_question" && o.description ? { descripcion: o.description } : {}),
		})),
		multiple: qd.mode === "multi-select",
	};
}

/** Superficie PENDIENTE: el contenido y la acción `responder`. La solución (respuesta correcta, explicación) nunca
 *  viaja en ella. */
export function preguntaPendiente(herramienta: HerramientaDePregunta, toolCallId: string, rawInput: unknown): A2uiCreateSurface | undefined {
	const qd = questionDataDe(herramienta, toolCallId, rawInput);
	if (!qd) return undefined;
	const conConfianza = llevaConfianza(herramienta);
	return {
		version: "1.0",
		createSurface: {
			surfaceId: toolCallId,
			catalogId: NUCLEO_CATALOG_ID,
			components: [
				{
					...contenido(herramienta, qd),
					estado: "pendiente",
					seleccion: { "@path": "/seleccion" },
					noLoSe: { "@path": "/noLoSe" },
					legible: { "@path": "/legible" },
					confianza: { "@path": "/confianza" },
					razonamiento: { "@path": "/razonamiento" },
					otra: { "@path": "/otra" },
					responder: {
						event: {
							name: PREGUNTA_RESPONDER,
							userMessage: { "@path": "/legible" },
							context: {
								seleccion: { "@path": "/seleccion" },
								noLoSe: { "@path": "/noLoSe" },
								razonamiento: { "@path": "/razonamiento" },
								// En ask: el texto de «Otra…», o la respuesta entera si no hay opciones.
								...(conConfianza ? { confianza: { "@path": "/confianza" } } : { otra: { "@path": "/otra" } }),
							},
						},
					},
				},
			],
			// `confianza` -1 = sin elegir: la escala no tiene valor por defecto.
			dataModel: { seleccion: [], noLoSe: false, legible: "", confianza: -1, razonamiento: "", otra: "" },
		},
	};
}

/** Lo que quien estudia razonó, de una respuesta registrada: sobre la pregunta (`thinking`, antes `note`) y mientras leía. */
export function razonamientosDe(answer: QuestionAnswerData) {
	const razonamiento = (answer.thinking ?? answer.note)?.trim();
	const lectura = answer.readingThinking?.trim();
	return { ...(razonamiento ? { razonamiento } : {}), ...(lectura ? { lectura } : {}) };
}

/** Superficie de una pregunta que quedó sin responder (la conversación siguió y el servidor ya no la da por
 *  pendiente): resuelta y neutra, sin veredicto ni solución. `undefined` si la llamada no se puede pintar. */
export function preguntaSinRespuesta(herramienta: HerramientaDePregunta, toolCallId: string, rawInput: unknown): A2uiCreateSurface | undefined {
	const qd = questionDataDe(herramienta, toolCallId, rawInput);
	if (!qd) return undefined;
	return {
		version: "1.0",
		createSurface: {
			surfaceId: toolCallId,
			catalogId: NUCLEO_CATALOG_ID,
			components: [{ ...contenido(herramienta, qd), estado: "resuelta", resultado: { elegidas: [], noLoSe: false, sinRespuesta: true } }],
			dataModel: {},
		},
	};
}

/** Superficie RESUELTA: mismo `surfaceId`, con el resultado calificado por el servidor en línea. En sondeo lleva solo
 *  lo que quien estudia eligió: ni veredicto, ni respuestas correctas, ni explicación (el tutor sí recibe el veredicto, por el
 *  `content` del resultado y el registro de la respuesta). En ask, lo elegido y el texto libre, sin veredicto. */
export function preguntaResuelta(herramienta: HerramientaDePregunta, toolCallId: string, rawInput: unknown, answer: QuestionAnswerData): A2uiCreateSurface | undefined {
	const qd = questionDataDe(herramienta, toolCallId, rawInput);
	if (!qd) return undefined;
	const valueAt = (i: number) => qd.options[i - 1]?.value ?? "";
	const elegidas = answer.answers.map((a) => a.value);
	const resultado =
		herramienta === "quiz"
			? {
					elegidas,
					correctas: (answer.correctIndices ?? qd.correctIndices ?? []).map(valueAt),
					correcta: answer.correct === true,
					noLoSe: answer.dontKnow,
					...(answer.explanation ? { explicacion: answer.explanation } : {}),
					...razonamientosDe(answer),
				}
			: {
					elegidas,
					noLoSe: answer.dontKnow,
					...razonamientosDe(answer),
					...(herramienta === "ask_user_question" ? { ...(answer.other ? { otra: answer.other } : {}), ...(answer.text ? { texto: answer.text } : {}) } : {}),
				};
	return {
		version: "1.0",
		createSurface: {
			surfaceId: toolCallId,
			catalogId: NUCLEO_CATALOG_ID,
			components: [{ ...contenido(herramienta, qd), estado: "resuelta", resultado }],
			dataModel: {},
		},
	};
}

function textoDe(raw: unknown, campo: string): string {
	if (raw === undefined || raw === null || raw === "") return "";
	if (typeof raw !== "string") throw new A2uiActionError(`${campo} no es texto`);
	if (raw.length > MAX_TEXTO_PREGUNTA) throw new A2uiActionError(`${campo} demasiado largo`);
	return raw.trim();
}

/** La acción `responder` → el registro de respuesta calificado en el servidor (la misma `buildAnswer` del dock), con
 *  la superficie resuelta y la acción tal cual. Rechaza sin escribir nada una acción desconocida, una respuesta vacía,
 *  una opción desconocida o repetida, en selección única más de una, y en quiz/probe una confianza que no sea uno de
 *  los topes de la escala (obligatoria salvo «No lo sé»). */
export function resolverPreguntaDesdeAccion(herramienta: HerramientaDePregunta, toolCallId: string, rawInput: unknown, action: A2uiActionMessage): QuestionAnswerData & DetallesA2ui {
	if (action.name !== PREGUNTA_RESPONDER) throw new A2uiActionError(`acción desconocida: ${action.name}`);
	if (action.sourceComponentId !== "root") throw new A2uiActionError("componente de origen desconocido");
	const qd = questionDataDe(herramienta, toolCallId, rawInput);
	if (!qd) throw new A2uiActionError("la pregunta no se puede calificar");
	const ask = herramienta === "ask_user_question";
	const noLoSe = action.context.noLoSe === true;
	if (noLoSe && ask) throw new A2uiActionError("esta pregunta no admite «No lo sé»");
	const raw = action.context.seleccion;
	if (raw !== undefined && !(Array.isArray(raw) && raw.every((v) => typeof v === "string"))) throw new A2uiActionError("selección no válida");
	const values = (raw ?? []) as string[];
	const razonamiento = textoDe(action.context.razonamiento, "razonamiento");
	const libre = ask ? textoDe(action.context.otra, "respuesta") : "";
	let confidence: number | undefined;
	if (!noLoSe) {
		const known = new Set(qd.options.map((o) => o.value));
		if (values.some((v) => !known.has(v))) throw new A2uiActionError("opción desconocida");
		if (new Set(values).size !== values.length) throw new A2uiActionError("opción repetida");
		if (qd.mode === "text") {
			if (libre === "") throw new A2uiActionError("respuesta vacía");
			if (values.length > 0) throw new A2uiActionError("pregunta de texto libre con opciones");
		} else {
			const total = values.length + (libre === "" ? 0 : 1);
			if (total === 0) throw new A2uiActionError("respuesta vacía");
			if (qd.mode === "single-select" && total !== 1) throw new A2uiActionError("una sola opción");
		}
		if (!ask) {
			const c = action.context.confianza;
			if (typeof c !== "number" || !CONFIDENCE_STOPS.includes(c)) throw new A2uiActionError("falta la confianza");
			confidence = c;
		}
	}
	const answer = buildAnswer(
		qd,
		{
			dontKnow: noLoSe,
			values: noLoSe ? [] : values,
			...(ask && !noLoSe && libre !== "" ? (qd.mode === "text" ? { text: libre } : { other: libre }) : {}),
			...(razonamiento ? { thinking: razonamiento } : {}),
			...(confidence !== undefined ? { confidence } : {}),
		},
		herramienta,
	);
	const a2ui = preguntaResuelta(herramienta, toolCallId, rawInput, answer);
	if (!a2ui) throw new A2uiActionError("la pregunta no se puede calificar");
	return { ...answer, a2ui, a2uiAction: action };
}
