/**
 * `explain` y `recall` como superficies A2UI (`Explicacion`, ticket 19), de punta a punta con el modelo falso guionizado
 * y el manejador del chat real (como a2ui-quiz-flow.test.ts):
 *
 *   el tutor plantea la explicación → la pendiente se deriva de los argumentos (sin la respuesta comprometida)
 *   → `a2ui-action` se despacha a la herramienta dueña, que valida y guarda sin calificar
 *   → el `details` lleva la superficie resuelta (con la respuesta comprometida) y la acción tal cual
 *   → el modelo recibe el resultado estructurado del servidor, nunca `userMessage`.
 */

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { createFauxCore, fauxAssistantMessage, fauxText, fauxToolCall, type FauxResponseStep } from "@earendil-works/pi-ai";
import { createProberAgent, createTeacherAgent } from "../src/agent/teacher-agent.ts";
import { teachExplainToolFor } from "../src/agent/tools.ts";
import { handleChatRequest } from "../src/server/chat-handler.ts";
import { runningTurn } from "../src/server/turn-runs.ts";
import { chatStore } from "../src/store/chats.ts";
import { projectView } from "../src/core/view.ts";
import { danglingQuestionOf } from "../src/core/native-messages.ts";
import { idsDePreguntasAbiertas, superficieDeParte, vistaDePregunta } from "../src/core/a2ui/propietarios.ts";
import { surfaceOfDetails, type A2uiActionMessage } from "../src/core/a2ui/protocolo.ts";
import type { PiEngine } from "../src/agent/models.ts";
import { PATHS } from "../config.ts";

process.env.OPENROUTER_API_KEY ??= "test-key-presence-gate";

const EXPLAIN_INPUT = {
	type: "check",
	nodeId: "planet-order",
	question: "Explica por qué Mercurio es el planeta más cercano al Sol.",
	correctAnswer: "Orbita a **0,39 UA**: es el más interior.",
	details: "Con tus palabras, sin fórmulas.",
};
const RECALL_INPUT = { question: "¿Qué recuerdas de las órbitas?", correctAnswer: "Son elipses (leyes de Kepler)." };

type ModelContext = { messages: Array<Record<string, any>> };

function scripted(input: Record<string, unknown>, tool: string): { engine: PiEngine; seen: ModelContext[] } {
	const seen: ModelContext[] = [];
	const faux = createFauxCore({});
	const steps: FauxResponseStep[] = [
		(context) => {
			seen.push(structuredClone(context) as ModelContext);
			return fauxAssistantMessage([fauxToolCall(tool, input as never, { id: "call-1" })], { stopReason: "toolUse" });
		},
		(context) => {
			seen.push(structuredClone(context) as ModelContext);
			return fauxAssistantMessage([fauxText("Anotado.")]);
		},
	];
	faux.setResponses(steps);
	return { engine: { model: faux.getModel(), streamFn: faux.streamSimple }, seen };
}

/** `explain` lo plantea el tutor; `recall`, el sondeador. */
function factory(engine: PiEngine, tool: "explain" | "recall"): Parameters<typeof handleChatRequest>[1] {
	return (opts) =>
		tool === "recall"
			? createProberAgent({ chatId: opts.chatId } as never, { chatId: opts.chatId, engine, messages: opts.messages, toolToggles: { explain: true } })
			: createTeacherAgent(undefined, { engine, messages: opts.messages, tools: { explain: teachExplainToolFor({ chatId: opts.chatId!, chatStore }) } });
}

function post(chatId: string, input: unknown): Request {
	return new Request("http://test/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId, input }) });
}

async function drainTurn(req: Request, engine: PiEngine, tool: "explain" | "recall"): Promise<void> {
	const cloned = req.clone();
	const ack = await handleChatRequest(req, factory(engine, tool));
	assert.equal(ack.status, 200, `expected the 200 ack: ${ack.status}`);
	const { chatId } = (await cloned.json()) as { chatId: string };
	const handle = runningTurn(chatId);
	if (handle) await new Response(handle.subscribe()).text();
}

const created: string[] = [];
function newChat(title: string) {
	const chat = chatStore.createChat(title);
	chatStore.saveSettings(chat.id, { model: { provider: "openrouter", id: "z-ai/glm-5.3-flash" } });
	chatStore.saveTree(chat.id, { nodes: [{ id: "planet-order", title: "Planet order" }], edges: [], version: 1 });
	created.push(chat.id);
	return chat;
}
after(() => {
	for (const id of created) {
		try {
			fs.unlinkSync(path.join(PATHS.chats, `${id}.json`));
		} catch {
			/* ya no está */
		}
	}
});

function responder(surfaceId: string, context: Record<string, unknown>, userMessage = "Respondo: «x»"): A2uiActionMessage {
	return { name: "responder", surfaceId, sourceComponentId: "root", timestamp: "2026-11-29T10:00:00.000Z", context, userMessage };
}

function parteDe(chatId: string, tool: string) {
	const view = projectView(chatStore.getChat(chatId)!.messages);
	return view.flatMap((m) => m.parts).find((p) => p.type === `tool-${tool}`) as { type: string; toolCallId: string; state?: string; input?: unknown; output?: unknown };
}
const resultadoDe = (chatId: string) => chatStore.getChat(chatId)!.messages.find((m) => m.role === "toolResult") as Record<string, any>;

for (const [tool, input, etiqueta, secreto] of [
	["explain", EXPLAIN_INPUT, "Explicación", "0,39 UA"],
	["recall", RECALL_INPUT, "Recuerdo", "Kepler"],
] as const) {
	describe(`${tool} como superficie A2UI`, () => {
		it("plantear: la pendiente sale de los argumentos y no lleva la respuesta comprometida", async () => {
			const { engine } = scripted(input, tool);
			const chat = newChat(`a2ui: ${tool} plantear`);
			await drainTurn(post(chat.id, { type: "text", text: "go" }), engine, tool);
			const saved = chatStore.getChat(chat.id)!;
			assert.equal(danglingQuestionOf(saved.messages)?.toolCallId, "call-1");
			assert.equal(JSON.stringify(saved.messages).includes("createSurface"), false, "la pendiente no se guarda");

			const pendiente = superficieDeParte(parteDe(chat.id, tool))!;
			const raiz = pendiente.createSurface.components[0] as Record<string, any>;
			assert.equal(raiz.component, "Explicacion");
			assert.equal(raiz.estado, "pendiente");
			assert.equal(raiz.etiqueta, etiqueta);
			assert.equal(raiz.enunciado, input.question);
			assert.equal(JSON.stringify(pendiente).includes(secreto), false);
			assert.deepEqual(raiz.responder.event.context, { texto: { "@path": "/texto" }, razonamiento: { "@path": "/razonamiento" } });
			assert.equal(JSON.stringify(pendiente).includes("confianza"), false, "una explicación no lleva confianza");
		});

		it("responder: se guarda sin calificar, con la comprometida en la resuelta, y el modelo recibe lo escrito", async () => {
			const { engine, seen } = scripted(input, tool);
			const chat = newChat(`a2ui: ${tool} responder`);
			await drainTurn(post(chat.id, { type: "text", text: "go" }), engine, tool);
			const action = responder("call-1", { texto: "  Porque orbita cerca.  ", razonamiento: "pensaba en el Sol" }, "LINEA-DEL-CLIENTE-NO-LA-LEE-EL-MODELO");
			await drainTurn(post(chat.id, { type: "a2ui-action", action }), engine, tool);

			const saved = chatStore.getChat(chat.id)!;
			const result = resultadoDe(chat.id);
			assert.equal(result.toolName, tool);
			const details = result.details as Record<string, any>;
			assert.equal(details.kind, "explain");
			assert.equal(details.tool, tool);
			assert.equal(details.text, "Porque orbita cerca.");
			assert.equal(details.readingThinking, "pensaba en el Sol");
			assert.equal(details.correct, undefined, "el cliente no califica un texto libre");
			assert.equal(details.confidence, undefined);
			assert.equal(details.committed, input.correctAnswer);
			assert.deepEqual(details.a2uiAction, action);

			const resuelta = surfaceOfDetails(details)!;
			assert.equal(resuelta.createSurface.surfaceId, "call-1");
			const raiz = resuelta.createSurface.components[0] as Record<string, any>;
			assert.equal(raiz.component, "Explicacion");
			assert.equal(raiz.estado, "resuelta");
			// `recall` es recuerdo libre del sondeo: la superficie no revela la solución (el registro y el tutor, sí).
			assert.deepEqual(raiz.resultado, { texto: "Porque orbita cerca.", ...(tool === "explain" ? { comprometida: input.correctAnswer } : {}), lectura: "pensaba en el Sol" });
			assert.equal(JSON.stringify(resuelta).includes(secreto), tool === "explain");

			// El modelo recibe el resultado estructurado del servidor; nunca userMessage ni superficies.
			const sent = JSON.stringify(seen[1]!.messages.find((m) => m.role === "toolResult")!.content);
			assert.match(sent, /Porque orbita cerca/);
			assert.match(sent, /thinkingWhileReading/);
			assert.equal(sent.includes("correct"), false, "sin veredicto");
			const modelFacing = JSON.stringify(seen[1]!.messages.map((m) => m.content));
			assert.equal(modelFacing.includes("LINEA-DEL-CLIENTE"), false);
			assert.equal(modelFacing.includes("createSurface"), false);
			assert.equal(danglingQuestionOf(saved.messages), null);
		});

		it("tras recargar: la respondida sale resuelta (última versión de su surfaceId)", async () => {
			const { engine } = scripted(input, tool);
			const chat = newChat(`a2ui: ${tool} recargar`);
			await drainTurn(post(chat.id, { type: "text", text: "go" }), engine, tool);
			await drainTurn(post(chat.id, { type: "a2ui-action", action: responder("call-1", { texto: "mi texto" }) }), engine, tool);
			const parte = parteDe(chat.id, tool);
			assert.equal(parte.state, "output-available");
			const raiz = superficieDeParte(parte)!.createSurface.components[0] as Record<string, any>;
			assert.equal(raiz.estado, "resuelta");
			assert.equal(raiz.resultado.texto, "mi texto");
			assert.equal(raiz.resultado.lectura, undefined);
			assert.equal(vistaDePregunta(parte, null, idsDePreguntasAbiertas(chatStore.getChat(chat.id)!.messages)).tipo, "superficie");
		});

		it("rechaza sin escribir nada: vacía, no texto, desmesurada, acción u origen desconocidos", async () => {
			const { engine } = scripted(input, tool);
			const chat = newChat(`a2ui: ${tool} rechazos`);
			await drainTurn(post(chat.id, { type: "text", text: "go" }), engine, tool);
			const antes = JSON.stringify(chatStore.getChat(chat.id)!.messages);
			const malas: A2uiActionMessage[] = [
				responder("call-1", { texto: "   " }),
				responder("call-1", {}),
				responder("call-1", { texto: 42 }),
				responder("call-1", { texto: "x".repeat(4001) }),
				responder("call-1", { texto: "  " + "x".repeat(4001) + "  " }),
				responder("call-1", { texto: "ok", razonamiento: "y".repeat(4001) }),
				responder("call-1", { texto: "ok", razonamiento: ["no"] }),
				{ ...responder("call-1", { texto: "ok" }), name: "otra" },
				{ ...responder("call-1", { texto: "ok" }), sourceComponentId: "otro" },
				responder("otra-llamada", { texto: "ok" }),
			];
			for (const action of malas) {
				const res = await handleChatRequest(post(chat.id, { type: "a2ui-action", action }), factory(engine, tool));
				assert.equal(res.status, 400, JSON.stringify(action.context).slice(0, 60));
				await res.text();
			}
			assert.equal(JSON.stringify(chatStore.getChat(chat.id)!.messages), antes);
		});

		it("un segundo envío tras responder se rechaza: sin doble resultado", async () => {
			const { engine } = scripted(input, tool);
			const chat = newChat(`a2ui: ${tool} doble`);
			await drainTurn(post(chat.id, { type: "text", text: "go" }), engine, tool);
			await drainTurn(post(chat.id, { type: "a2ui-action", action: responder("call-1", { texto: "una vez" }) }), engine, tool);
			const res = await handleChatRequest(post(chat.id, { type: "a2ui-action", action: responder("call-1", { texto: "otra" }) }), factory(engine, tool));
			assert.equal(res.status, 400);
			await res.text();
			assert.equal(chatStore.getChat(chat.id)!.messages.filter((m) => m.role === "toolResult").length, 1);
		});
	});
}

describe("explain: el descarte sigue siendo el de siempre", () => {
	it("un descarte guardado no tiene superficie: sale con la tarjeta", () => {
		const parte = {
			type: "tool-explain",
			toolCallId: "call-1",
			state: "output-available",
			input: EXPLAIN_INPUT,
			output: { kind: "explain", questionText: EXPLAIN_INPUT.question, dontKnow: false, answers: [], dismissed: true, answeredAt: "2026-11-29T10:00:00.000Z" },
		};
		assert.equal(superficieDeParte(parte), undefined);
		assert.deepEqual(vistaDePregunta(parte, null, new Set()), { tipo: "tarjeta" });
	});
});
