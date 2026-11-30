/** Conversaciones guardadas cuando existía el sistema de plugins (ADR 0009): se leen solo para que no se
 *  dispare un turno al recargar ni se pierda la pausa de descarte. Las formas son las que guardaba el sistema. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { endsInDismissal, needsContinuation, type LhMessage } from "../src/core/native-messages.ts";

const usuario = (id: string, text: string) => ({ id, role: "user", content: text, timestamp: 1 }) as unknown as LhMessage;
function asistente(id: string, tool: string, callId: string, extra: Record<string, unknown> = {}) {
	return {
		id, role: "assistant", content: [{ type: "toolCall", id: callId, name: tool, arguments: { prompt: "x" } }],
		api: "openai-completions", provider: "faux", model: "faux", stopReason: "toolUse", timestamp: 2, ...extra,
	} as unknown as LhMessage;
}
const resultado = (id: string, tool: string, callId: string, details: unknown, isError = false) =>
	({ id, role: "toolResult", toolCallId: callId, toolName: tool, content: [{ type: "text", text: "ok" }], details, isError, timestamp: 3 }) as unknown as LhMessage;

const anotacion = { protocolVersion: 1, questionId: "q1", pluginId: "coding-questions", typeId: "code", label: "Code", contractVersion: 1, variant: "probe", input: { prompt: "x" } };
const ocurrencia = { messageId: "a1", contentIndex: 0, toolCallId: "c1", toolName: "coding_question" };
const pregunta = () => asistente("a1", "coding_question", "c1", { lhQuestions: { "0": anotacion } });

describe("registros guardados con plugins", () => {
	it("acabar en una pregunta de plugin descartada con Esc es una pausa: sin turno ni entregas", () => {
		const registro = [usuario("u1", "Pregúntame"), pregunta(), resultado("r1", "coding_question", "c1", {
			kind: "plugin-question-cancelled", occurrence: ocurrencia, reason: "dismissed", questionId: "q1",
		})];
		assert.equal(needsContinuation(registro), false);
		assert.equal(endsInDismissal(registro), true);
	});

	it("una pregunta de plugin incompatible cancelada tampoco despierta nada", () => {
		const registro = [usuario("u1", "Pregúntame"), pregunta(), resultado("r1", "coding_question", "c1", {
			kind: "plugin-question-cancelled", occurrence: ocurrencia, reason: "incompatible", questionId: "q1",
		})];
		assert.equal(needsContinuation(registro), false);
		assert.equal(endsInDismissal(registro), true);
	});

	it("el acuse de un problema de práctica de plugin no debe una reacción", () => {
		const registro = [usuario("u1", "Practiquemos"), asistente("a1", "coding_problem", "c1"), resultado("r1", "coding_problem", "c1", {
			pluginProblem: { protocolVersion: 1, problemId: "p1", pluginId: "coding-questions", typeId: "code", label: "Code", contractVersion: 1, input: { statement: "x" } },
		})];
		assert.equal(needsContinuation(registro), false);
		assert.equal(endsInDismissal(registro), false);
	});

	it("una pregunta de plugin sin responder (con su acuse) no dispara un turno al recargar", () => {
		const registro = [usuario("u1", "Pregúntame"), pregunta(), resultado("r1", "coding_question", "c1", { protocolVersion: 1, questionId: "q1" })];
		assert.equal(needsContinuation(registro), false);
	});

	it("una pregunta de plugin respondida sí debe su reacción, como antes", () => {
		const registro = [usuario("u1", "Pregúntame"), pregunta(), resultado("r1", "coding_question", "c1", {
			kind: "plugin-question", questionId: "q1", pluginId: "coding-questions", typeId: "code", contractVersion: 1, answer: "42", answeredAt: "2026-11-01T10:00:00.000Z",
		})];
		assert.equal(needsContinuation(registro), true);
		assert.equal(endsInDismissal(registro), false);
	});

	it("una herramienta nativa ordinaria con resultado sigue pidiendo continuación", () => {
		const registro = [usuario("u1", "Busca"), asistente("a1", "web_search", "c1"), resultado("r1", "web_search", "c1", undefined)];
		assert.equal(needsContinuation(registro), true);
	});
});
