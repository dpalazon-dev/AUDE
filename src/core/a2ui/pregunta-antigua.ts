/**
 * Adaptador de lectura de las preguntas antiguas (ADR 0008, ticket 18): el resultado de una respuesta guardada antes de
 * A2UI (sin `details.a2ui`) se lee como la superficie resuelta de `Pregunta`. Nunca se reescribe la transcripción y
 * nunca se recalcula nada: el orden de las opciones, lo elegido y la calificación son los que quedaron registrados
 * (`options` es la instantánea de lo que quien estudia vio, ya barajada); de la llamada solo vienen los textos que escribió el
 * modelo (enunciado, detalles, descripciones), como en la tarjeta de siempre.
 */

import { answerForPresentation } from "../answer-presentation.ts";
import type { QuestionAnswerData } from "../question-core.ts";
import { parseAskInput, parseQuizInput } from "../tool-parts.ts";
import { NUCLEO_CATALOG_ID, type A2uiCreateSurface } from "./protocolo.ts";
import { etiquetaDe, modoDe, razonamientosDe, type HerramientaDePregunta } from "./pregunta.ts";

const idDeOpcion = (index: number) => `opcion-${index}`;

/** La instantánea mínima para poder leerla: sin esto, la tarjeta de siempre. */
function esRespuestaLegible(raw: unknown): raw is QuestionAnswerData {
	if (typeof raw !== "object" || raw === null) return false;
	const a = raw as Partial<QuestionAnswerData>;
	return typeof a.questionText === "string" && Array.isArray(a.answers) && a.answers.every((x) => typeof x?.index === "number") && (a.options === undefined || Array.isArray(a.options));
}

/** La superficie resuelta de una respuesta antigua de `quiz`, `probe` o `ask_user_question`. `undefined` (y entonces
 *  se pinta la tarjeta de siempre) si la respuesta es un descarte, no encaja con la herramienta o no se puede leer. */
export function preguntaResueltaAntigua(herramienta: HerramientaDePregunta, toolCallId: string, input: unknown, saved: unknown): A2uiCreateSurface | undefined {
	try {
		if (!esRespuestaLegible(saved) || saved.dismissed) return undefined;
		if (saved.kind !== (herramienta === "ask_user_question" ? "ask" : "quiz")) return undefined;
		const answer = answerForPresentation(saved, input);
		const opciones = (answer.options ?? []).map((o) => ({ index: o.index, label: o.label }));
		const elegidas = answer.answers.map((a) => idDeOpcion(a.index));
		const otra = herramienta === "ask_user_question" ? answer.other : undefined;
		const texto = herramienta === "ask_user_question" ? answer.text : undefined;
		// Una elección que no se ve en las opciones guardadas no se inventa: mejor la tarjeta de siempre.
		const conocidas = new Set(opciones.map((o) => idDeOpcion(o.index)));
		if (conocidas.size !== opciones.length) return undefined; // índices repetidos: valores repetidos
		if (!elegidas.every((id) => conocidas.has(id))) return undefined;
		// Un quiz sin calificación registrada no se declara «Incorrecto»: la tarjeta de siempre.
		if (herramienta === "quiz" && !answer.dontKnow && typeof answer.correct !== "boolean") return undefined;
		if (!answer.dontKnow && elegidas.length === 0 && !otra && !texto) return undefined;

		const ask = herramienta === "ask_user_question" ? parseAskInput(input) : undefined;
		const quiz = herramienta === "ask_user_question" ? undefined : parseQuizInput(input);
		const detalles = ask?.details ?? quiz?.details;
		// Las descripciones de las opciones de ask vienen de la llamada, por posición, como en la tarjeta.
		const descripcion = new Map((ask?.options ?? []).map((o, i) => [i + 1, o.description]));
		const resultado =
			herramienta === "quiz"
				? {
						elegidas,
						correctas: (answer.correctIndices ?? []).filter((i) => conocidas.has(idDeOpcion(i))).map(idDeOpcion),
						correcta: answer.correct === true,
						noLoSe: answer.dontKnow,
						...(answer.explanation ? { explicacion: answer.explanation } : {}),
						...razonamientosDe(answer),
					}
				: {
						elegidas,
						noLoSe: answer.dontKnow,
						...razonamientosDe(answer),
						...(otra ? { otra } : {}),
						...(texto ? { texto } : {}),
					};
		return {
			version: "1.0",
			createSurface: {
				surfaceId: toolCallId,
				catalogId: NUCLEO_CATALOG_ID,
				components: [
					{
						id: "root",
						component: "Pregunta",
						modo: modoDe(herramienta),
						etiqueta: etiquetaDe(herramienta, answer.questionType),
						enunciado: answer.questionText,
						...(detalles ? { detalles } : {}),
						opciones: opciones.map((o) => ({
							label: o.label,
							value: idDeOpcion(o.index),
							...(descripcion.get(o.index) ? { descripcion: descripcion.get(o.index) } : {}),
						})),
						multiple: answer.answers.length > 1 || ask?.multiSelect === true || quiz?.multiSelect === true,
						estado: "resuelta",
						resultado,
					},
				],
				dataModel: {},
			},
		};
	} catch {
		return undefined;
	}
}
