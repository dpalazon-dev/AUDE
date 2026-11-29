/**
 * Las herramientas dueñas de superficie (ADR 0008): cada herramienta tipada que
 * se pinta como superficie A2UI se registra aquí con su plantilla pendiente (la
 * deriva el cliente de los argumentos de la llamada) y con la resolución de sus
 * acciones (la ejecuta el servidor, que valida y califica).
 *
 * Para registrar una herramienta nueva: añadir una entrada a `PROPIETARIOS`.
 */

import { activeProblemOf, danglingQuestionOf, unansweredQuestionsOf, type LhMessage } from "../native-messages.ts";
import type { ImageContent } from "@earendil-works/pi-ai";
import type { ToolCallOccurrence } from "../answer-images.ts";
import type { QuestionAnswerData } from "../question-core.ts";
import { A2uiActionError, surfaceOfDetails, type A2uiActionMessage, type A2uiCreateSurface, type DetallesA2ui } from "./protocolo.ts";
import { preguntaPendiente, preguntaSinRespuesta, resolverPreguntaDesdeAccion, type HerramientaDePregunta } from "./pregunta.ts";
import { preguntaResueltaAntigua } from "./pregunta-antigua.ts";
import { explicacionPendiente, explicacionSinRespuesta, resolverExplicacionDesdeAccion, type HerramientaDeExplicacion } from "./explicacion.ts";
import { explicacionResueltaAntigua } from "./explicacion-antigua.ts";
import { resolverIntentoDesdeAccion } from "./problema.ts";

/** `details` del resultado de una respuesta que se pintó como superficie: el registro de respuesta de siempre
 *  (con `text` y `other` para las respuestas de texto libre de `ask_user_question`) más la superficie resuelta y la
 *  acción. No depende de ninguna plantilla: cada herramienta dueña produce el suyo. */
export type DetallesDeRespuesta = QuestionAnswerData & DetallesA2ui;

export interface PropietarioDeSuperficie {
	/** La superficie pendiente que sale de los argumentos de la llamada; `undefined` si no se puede pintar. */
	pendiente(toolCallId: string, input: unknown): A2uiCreateSurface | undefined;
	/** Valida y califica la acción: el registro de respuesta, con la superficie resuelta. Lanza `A2uiActionError`. */
	resolver(toolCallId: string, input: unknown, action: A2uiActionMessage): DetallesDeRespuesta;
}

/** Por nombre de herramienta. `quiz` (comprobar) y `probe` (sondear) comparten esquema y calificación; `ask_user_question` (preguntar) no califica;
 *  `explain` y `recall` piden escribir (`Explicacion`) y tampoco se califican en el cliente. */
export const PROPIETARIOS: Readonly<Record<string, PropietarioDeSuperficie>> = {
	quiz: {
		pendiente: (id, input) => preguntaPendiente("quiz", id, input),
		resolver: (id, input, action) => resolverPreguntaDesdeAccion("quiz", id, input, action),
	},
	probe: {
		pendiente: (id, input) => preguntaPendiente("probe", id, input),
		resolver: (id, input, action) => resolverPreguntaDesdeAccion("probe", id, input, action),
	},
	ask_user_question: {
		pendiente: (id, input) => preguntaPendiente("ask_user_question", id, input),
		resolver: (id, input, action) => resolverPreguntaDesdeAccion("ask_user_question", id, input, action),
	},
	explain: {
		pendiente: (id, input) => explicacionPendiente("explain", id, input),
		resolver: (id, input, action) => resolverExplicacionDesdeAccion("explain", id, input, action),
	},
	recall: {
		pendiente: (id, input) => explicacionPendiente("recall", id, input),
		resolver: (id, input, action) => resolverExplicacionDesdeAccion("recall", id, input, action),
	},
};

const esExplicacion = (tool: string): tool is HerramientaDeExplicacion => tool === "explain" || tool === "recall";

/** La superficie pendiente de una llamada, si su herramienta es dueña de superficie y la llamada se puede pintar. */
export function superficiePendienteDe(tool: string, toolCallId: string, input: unknown): A2uiCreateSurface | undefined {
	return Object.hasOwn(PROPIETARIOS, tool) ? PROPIETARIOS[tool]!.pendiente(toolCallId, input) : undefined;
}

/** ¿Es una herramienta cuya pregunta se pinta como superficie en el hilo? Sus preguntas no pasan por el dock. */
export function esHerramientaDeSuperficie(tool: string): boolean {
	return Object.hasOwn(PROPIETARIOS, tool);
}

/** Lo que el cliente añade a un `a2ui-action` fuera del mensaje `action` (que no puede llevar imágenes): los dibujos del intento
 *  de un `Problema` y la ocurrencia exacta del problema que vio, para que el servidor rechace un intento obsoleto. */
export interface AdjuntosDeAccion {
	images?: ImageContent[];
	occurrence?: ToolCallOccurrence;
}

/** Despacha un `a2ui-action` a la herramienta dueña de su superficie y devuelve la entrada que continúa como cualquier otra: el
 *  servidor ya la ha validado y calificado. Contra el registro guardado, sin superficie de ese id es un error y no se escribe nada.
 *  - Un `Problema` (`surfaceId` = la llamada `problem` del problema activo) entrega un intento: la entrada `thinking`.
 *  - Una pregunta (`surfaceId` = la llamada pendiente) se responde: la entrada `answer`; no admite imágenes. */
export function despacharAccionA2ui(messages: readonly LhMessage[], action: A2uiActionMessage, adjuntos: AdjuntosDeAccion = {}) {
	const problema = activeProblemOf(messages as LhMessage[]);
	if (problema && problema.toolCallId === action.surfaceId) {
		const text = resolverIntentoDesdeAccion(action, adjuntos.images);
		return {
			type: "thinking" as const,
			problemCallId: problema.toolCallId,
			text,
			...(adjuntos.images?.length ? { images: adjuntos.images } : {}),
			...(adjuntos.occurrence ? { occurrence: adjuntos.occurrence } : {}),
		};
	}
	const pending = danglingQuestionOf(messages as LhMessage[]);
	if (!pending || pending.toolCallId !== action.surfaceId) throw new A2uiActionError("a2ui-action no apunta a ninguna superficie pendiente");
	if (!Object.hasOwn(PROPIETARIOS, pending.tool)) throw new A2uiActionError(`ninguna herramienta dueña para ${pending.tool}`);
	if (adjuntos.images?.length) throw new A2uiActionError("esta superficie no admite imágenes");
	const answer = PROPIETARIOS[pending.tool]!.resolver(pending.toolCallId, pending.input, action);
	return { type: "answer" as const, toolCallId: pending.toolCallId, answer };
}

/** El selector de versión: de las dos versiones posibles de la superficie de una llamada gana la última. La resuelta
 *  viaja en el `details` del resultado de la respuesta (`output-available`); si no la hay, la pendiente se deriva de
 *  los argumentos de la llamada (`input-available`), con la misma plantilla que usa el servidor. Una respuesta guardada
 *  antes de A2UI (sin superficie) se lee por el adaptador de las antiguas; un descarte o una respuesta ilegible no
 *  tienen superficie: `undefined`. */
export function superficieDeParte(part: { type: string; toolCallId: string; state?: string; input?: unknown; output?: unknown }): A2uiCreateSurface | undefined {
	const tool = part.type.slice("tool-".length);
	if (part.state === "output-available") {
		const recibida = surfaceOfDetails(part.output);
		if (recibida) return recibida;
		if (esExplicacion(tool)) return explicacionResueltaAntigua(tool, part.toolCallId, part.input, part.output);
		return esHerramientaDeSuperficie(tool) ? preguntaResueltaAntigua(tool as HerramientaDePregunta, part.toolCallId, part.input, part.output) : undefined;
	}
	if (part.state === "input-available") return superficiePendienteDe(tool, part.toolCallId, part.input);
	return undefined;
}

/** Cómo se pinta en el hilo una parte de pregunta (`tool-quiz`, `tool-probe`, ...), dado el id de la pregunta que el
 *  servidor da por pendiente (`pendingQuestionOf`: la única que espera respuesta). Las demás sin resultado son
 *  preguntas que quedaron sin responder: salen resueltas como «sin respuesta», nunca respondibles.
 *  - `superficie`: se pinta la superficie; `respaldo` dice si, al fallar, cae al respaldo mínimo (la pendiente).
 *  - `respaldo`: una de superficie sin superficie válida: enunciado en texto plano (y descartar solo si es la pendiente).
 *  - `tarjeta`: respondida sin superficie (descartes, respuestas ilegibles): la tarjeta de siempre.
 *  - `nada`: lo demás. */
export type VistaDePregunta =
	| { tipo: "superficie"; mensaje: A2uiCreateSurface; respaldo: boolean }
	| { tipo: "respaldo"; descartable: boolean }
	| { tipo: "tarjeta" }
	| { tipo: "nada" };

/** Los ids de las preguntas que el servidor aún trata como suyas: las llamadas sin resultado del último mensaje del
 *  tutor (`questionCallsOf`, la misma lógica con la que decide si una pregunta sigue pendiente). Una llamada sin
 *  resultado fuera de ese mensaje quedó sin responder. */
export function idsDePreguntasAbiertas(messages: readonly LhMessage[]): ReadonlySet<string> {
	return new Set(unansweredQuestionsOf(messages).map((c) => c.toolCallId));
}

export function vistaDePregunta(
	part: { type: string; toolCallId: string; state?: string; input?: unknown; output?: unknown },
	pendienteId: string | null,
	abiertas: ReadonlySet<string>,
): VistaDePregunta {
	const tool = part.type.slice("tool-".length);
	const propia = esHerramientaDeSuperficie(tool);
	const sinResultado = part.state === "input-available";
	const esPendiente = propia && sinResultado && pendienteId === part.toolCallId;
	const sinRespuesta = propia && sinResultado && !abiertas.has(part.toolCallId);
	const mensaje = sinRespuesta
		? esExplicacion(tool)
			? explicacionSinRespuesta(tool, part.toolCallId, part.input)
			: preguntaSinRespuesta(tool as HerramientaDePregunta, part.toolCallId, part.input)
		: superficieDeParte(part);
	if (mensaje) return { tipo: "superficie", mensaje, respaldo: esPendiente };
	if (propia && sinResultado) return { tipo: "respaldo", descartable: esPendiente };
	return part.state === "output-available" ? { tipo: "tarjeta" } : { tipo: "nada" };
}
