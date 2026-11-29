/**
 * Las herramientas dueñas de superficie (ADR 0008): cada herramienta tipada que
 * se pinta como superficie A2UI se registra aquí con su plantilla pendiente (la
 * deriva el cliente de los argumentos de la llamada) y con la resolución de sus
 * acciones (la ejecuta el servidor, que valida y califica).
 *
 * Para registrar una herramienta nueva: añadir una entrada a `PROPIETARIOS`.
 */

import { danglingQuestionOf, type LhMessage } from "../native-messages.ts";
import type { QuestionAnswerData } from "../question-core.ts";
import { A2uiActionError, surfaceOfDetails, type A2uiActionMessage, type A2uiCreateSurface, type DetallesA2ui } from "./protocolo.ts";
import { preguntaPendiente, resolverPreguntaDesdeAccion } from "./pregunta.ts";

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

/** Por nombre de herramienta. `quiz` (comprobar) y `probe` (sondear) comparten esquema y calificación; `ask_user_question` (preguntar) no califica. */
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
};

/** La superficie pendiente de una llamada, si su herramienta es dueña de superficie y la llamada se puede pintar. */
export function superficiePendienteDe(tool: string, toolCallId: string, input: unknown): A2uiCreateSurface | undefined {
	return Object.hasOwn(PROPIETARIOS, tool) ? PROPIETARIOS[tool]!.pendiente(toolCallId, input) : undefined;
}

/** ¿La pregunta pendiente se responde en el hilo, como superficie? No si su herramienta no es dueña, si la llamada no
 *  se puede pintar o si el cliente ya vio fallar su superficie (`rotas`, por `surfaceId`): entonces se responde en el
 *  dock de siempre. Mientras el dock exista, es lo que evita una pregunta invisible e irrespondible. */
export function pendienteSeRespondeEnElHilo(
	pending: { tool: string; toolCallId: string; input: unknown } | null,
	rotas: ReadonlySet<string>,
): boolean {
	return pending !== null && !rotas.has(pending.toolCallId) && superficiePendienteDe(pending.tool, pending.toolCallId, pending.input) !== undefined;
}

/** Despacha un `a2ui-action` a la herramienta dueña de su superficie (`surfaceId` = id de la llamada pendiente) y
 *  devuelve la entrada `answer` que continúa como cualquier respuesta: el servidor ya la ha validado y calificado.
 *  Contra el registro guardado: sin pregunta pendiente con ese id, o sin dueña, es un error y no se escribe nada. */
export function despacharAccionA2ui(messages: readonly LhMessage[], action: A2uiActionMessage) {
	const pending = danglingQuestionOf(messages as LhMessage[]);
	if (!pending || pending.toolCallId !== action.surfaceId) throw new A2uiActionError("a2ui-action no apunta a ninguna superficie pendiente");
	if (!Object.hasOwn(PROPIETARIOS, pending.tool)) throw new A2uiActionError(`ninguna herramienta dueña para ${pending.tool}`);
	const answer = PROPIETARIOS[pending.tool]!.resolver(pending.toolCallId, pending.input, action);
	return { type: "answer" as const, toolCallId: pending.toolCallId, answer };
}

/** El selector de versión: de las dos versiones posibles de la superficie de una llamada gana la última. La resuelta
 *  viaja en el `details` del resultado de la respuesta (`output-available`); si no la hay, la pendiente se deriva de
 *  los argumentos de la llamada (`input-available`), con la misma plantilla que usa el servidor. Una respuesta sin
 *  superficie (conversaciones anteriores, descartes) no es de A2UI: devuelve `undefined`. */
export function superficieDeParte(part: { type: string; toolCallId: string; state?: string; input?: unknown; output?: unknown }): A2uiCreateSurface | undefined {
	if (part.state === "output-available") return surfaceOfDetails(part.output);
	if (part.state === "input-available") return superficiePendienteDe(part.type.slice("tool-".length), part.toolCallId, part.input);
	return undefined;
}
