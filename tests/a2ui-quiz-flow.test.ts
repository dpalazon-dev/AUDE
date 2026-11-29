/**
 * `quiz` como superficie A2UI, de punta a punta (ADR 0008, ticket 16), con el modelo falso guionizado y el
 * manejador del chat real (como chat-flow.test.ts):
 *
 *   el tutor plantea el quiz → el turno termina, la transcripción guarda la llamada y ninguna superficie
 *   → `a2ui-action` se despacha a la herramienta dueña, que valida y califica
 *   → el `details` del resultado lleva la superficie resuelta (mismo `surfaceId`) y la acción tal cual
 *   → el modelo recibe el resultado estructurado del servidor, nunca `userMessage`.
 */

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { createFauxCore, fauxAssistantMessage, fauxText, fauxToolCall, type FauxResponseStep } from "@earendil-works/pi-ai";
import { createProberAgent, createTeacherAgent } from "../src/agent/teacher-agent.ts";
import { handleChatRequest } from "../src/server/chat-handler.ts";
import { runningTurn } from "../src/server/turn-runs.ts";
import { chatStore } from "../src/store/chats.ts";
import { projectView } from "../src/core/view.ts";
import { buildAnswer } from "../src/core/question-core.ts";
import { quizQuestionData } from "../src/core/a2ui/pregunta.ts";
import { danglingQuestionOf } from "../src/core/native-messages.ts";
import { superficieDeParte } from "../src/core/a2ui/propietarios.ts";
import { surfaceOfDetails, type A2uiActionMessage } from "../src/core/a2ui/protocolo.ts";
import type { PiEngine } from "../src/agent/models.ts";
import { PATHS } from "../config.ts";

process.env.OPENROUTER_API_KEY ??= "test-key-presence-gate";

const QUIZ_INPUT = {
	question: "Which planet is closest to the sun?",
	options: [{ label: "Venus" }, { label: "Mercury" }, { label: "Mars" }],
	correctAnswer: "Mercury",
	explanation: "Mercury is the innermost planet.",
	type: "check",
	nodeId: "planet-order",
};

const MULTI_INPUT = {
	question: "Which of these are rocky planets?",
	options: [{ label: "Mercury" }, { label: "Jupiter" }, { label: "Mars" }],
	correctAnswer: ["Mercury", "Mars"],
	explanation: "Mercury and Mars are rocky.",
	type: "check",
	nodeId: "planet-order",
	multiSelect: true,
};

type ModelContext = { messages: Array<Record<string, any>> };

/** Turno 1: el quiz. Turno 2: reacciona. Cada paso registra el contexto crudo que vio el modelo. */
function scripted(input: Record<string, unknown>, tool = "quiz"): { engine: PiEngine; seen: ModelContext[] } {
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

/** El agente del turno: el tutor, o el sondeador (la herramienta `probe` solo existe en él). */
function factory(engine: PiEngine, sondeador: boolean | "recuerdo" = false): Parameters<typeof handleChatRequest>[1] {
	return (opts) => sondeador
		? createProberAgent({ chatId: opts.chatId } as never, { chatId: opts.chatId, engine, messages: opts.messages, ...(sondeador === "recuerdo" ? { toolToggles: { explain: true } } : {}) })
		: createTeacherAgent(undefined, { engine, messages: opts.messages });
}

function post(chatId: string, input: unknown): Request {
	return new Request("http://test/api/chat", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ chatId, input }),
	});
}

async function drainTurn(req: Request, engine: PiEngine, sondeador: boolean | "recuerdo" = false): Promise<string> {
	const cloned = req.clone();
	const ack = await handleChatRequest(req, factory(engine, sondeador));
	assert.equal(ack.status, 200, `expected the 200 ack: ${ack.status}`);
	const { chatId } = (await cloned.json()) as { chatId: string };
	const handle = runningTurn(chatId);
	return handle ? new Response(handle.subscribe()).text() : "";
}

function eventsOf(body: string): Array<Record<string, any>> {
	return body
		.split("\n")
		.filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
		.map((l) => JSON.parse(l.slice(6)));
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

/** La acción tal como la emite el renderer para `responder`. */
function responder(surfaceId: string, seleccion: string[], opts: { noLoSe?: boolean; userMessage?: string; confianza?: number; razonamiento?: string } = {}): A2uiActionMessage {
	return {
		name: "responder",
		surfaceId,
		sourceComponentId: "root",
		timestamp: "2026-11-28T10:00:00.000Z",
		context: {
			seleccion,
			noLoSe: opts.noLoSe === true,
			...(opts.noLoSe === true ? {} : { confianza: opts.confianza ?? 50 }),
			...(opts.razonamiento ? { razonamiento: opts.razonamiento } : {}),
		},
		userMessage: opts.userMessage ?? `Respondo: «${seleccion.join("», «")}»`,
	};
}

function viewPartOf(chatId: string, tool = "quiz") {
	const view = projectView(chatStore.getChat(chatId)!.messages);
	return view.flatMap((m) => m.parts).find((p) => p.type === `tool-${tool}`) as
		| { type: string; toolCallId: string; state?: string; input?: unknown; output?: unknown }
		| undefined;
}

/** El valor de la opción con esa etiqueta (los valores son las etiquetas cuando no se dan). */
const valor = (label: string) => label;

describe("quiz como superficie A2UI", () => {
	it("plantear: el turno termina, la transcripción no guarda superficie y el cable no gana eventos", async () => {
		const { engine } = scripted(QUIZ_INPUT);
		const chat = newChat("a2ui: plantear");
		const body = await drainTurn(post(chat.id, { type: "text", text: "teach me" }), engine);

		const saved = chatStore.getChat(chat.id)!;
		assert.equal(saved.messages.length, 2, "usuario + asistente: el resultado de plantear no se guarda");
		assert.equal(JSON.stringify(saved.messages).includes("createSurface"), false, "la transcripción no lleva ninguna superficie");

		// El cable es el nativo de Pi: ni un evento nuevo ni superficie alguna en el SSE.
		const events = eventsOf(body);
		assert.ok(events.length > 0);
		const allowed = new Set([
			"agent_start", "agent_end", "turn_start", "turn_end", "message_start", "message_update", "message_end",
			"tool_execution_start", "tool_execution_update", "tool_execution_end", "error", "turn-settled",
		]);
		for (const e of events) assert.ok(allowed.has(e.type), `evento fuera del cable nativo: ${e.type}`);
		assert.equal(body.includes("createSurface") || body.includes("a2ui"), false, "el SSE no transporta superficies");
		const end = events.find((e) => e.type === "tool_execution_end" && e.toolCallId === "call-1");
		assert.equal(end?.result?.details, null, "el resultado de plantear sigue siendo el placeholder nativo");

		// La pendiente la deriva el cliente de los argumentos de la llamada (parte `input-available`).
		const part = viewPartOf(chat.id)!;
		assert.equal(part.state, "input-available");
		const surface = superficieDeParte(part)!;
		assert.ok(surface, "la parte pendiente se pinta con la plantilla");
		assert.equal(surface.createSurface.surfaceId, "call-1", "surfaceId = toolCallId");
		const root = surface.createSurface.components[0] as Record<string, any>;
		assert.equal(root.estado, "pendiente");
		assert.equal(root.modo, "comprobar");
		assert.equal(root.etiqueta, "Comprobación");
		assert.equal(root.opciones.length, 3);
		// La solución nunca viaja en la pendiente.
		const text = JSON.stringify(surface);
		assert.equal(text.includes("innermost"), false, "la explicación no está en la pendiente");
		assert.equal("resultado" in root, false);
		assert.equal(danglingQuestionOf(saved.messages)?.toolCallId, "call-1");
	});

	it("responder: se despacha a la herramienta dueña, se califica en el servidor y el modelo recibe el resultado estructurado", async () => {
		const { engine, seen } = scripted(QUIZ_INPUT);
		const chat = newChat("a2ui: responder");
		await drainTurn(post(chat.id, { type: "text", text: "teach me" }), engine);

		const action = responder("call-1", [valor("Mercury")], { userMessage: "LINEA-DEL-CLIENTE-NO-LA-LEE-EL-MODELO" });
		await drainTurn(post(chat.id, { type: "a2ui-action", action }), engine);

		const saved = chatStore.getChat(chat.id)!;
		assert.equal(saved.messages.length, 4, "usuario, asistente, resultado de la respuesta, reacción");
		const result = saved.messages[2] as Record<string, any>;
		assert.equal(result.role, "toolResult");
		assert.equal(result.toolCallId, "call-1");
		assert.equal(result.toolName, "quiz");

		// details: el registro de siempre, calificado por el servidor, más la superficie resuelta y la acción tal cual.
		const details = result.details as Record<string, any>;
		assert.equal(details.kind, "quiz");
		assert.equal(details.tool, "quiz");
		assert.equal(details.correct, true);
		assert.deepEqual(details.a2uiAction, action, "la acción viaja tal cual");
		const resolved = surfaceOfDetails(details)!;
		assert.equal(resolved.createSurface.surfaceId, "call-1", "mismo surfaceId que la pendiente");
		const root = resolved.createSurface.components[0] as Record<string, any>;
		assert.equal(root.estado, "resuelta");
		assert.deepEqual(root.resultado, {
			elegidas: ["Mercury"],
			correctas: ["Mercury"],
			correcta: true,
			noLoSe: false,
			explicacion: "Mercury is the innermost planet.",
		});

		// El modelo lee el resultado estructurado (respuesta y veredicto), nunca la línea del cliente ni la superficie.
		const toolResult = seen[1]!.messages.find((m) => m.role === "toolResult")!;
		const sent = JSON.stringify(toolResult.content);
		assert.match(sent, /correct\\?":true/);
		assert.match(sent, /Mercury/);
		// Lo que llega al proveedor es el `content`; `details` es solo de UI.
		const modelFacing = JSON.stringify(seen[1]!.messages.map((m) => m.content));
		assert.equal(modelFacing.includes("LINEA-DEL-CLIENTE"), false, "el modelo nunca ve userMessage");
		assert.equal(modelFacing.includes("createSurface"), false, "el modelo nunca ve JSON de superficies");

		assert.equal(danglingQuestionOf(saved.messages), null);
	});

	it("tras recargar: la respondida sale resuelta (la última versión de su surfaceId) y la pendiente sigue pendiente", async () => {
		const { engine } = scripted(QUIZ_INPUT);
		const chat = newChat("a2ui: recargar");
		await drainTurn(post(chat.id, { type: "text", text: "teach me" }), engine);
		const pending = superficieDeParte(viewPartOf(chat.id)!)!;
		assert.equal((pending.createSurface.components[0] as Record<string, any>).estado, "pendiente");

		await drainTurn(post(chat.id, { type: "a2ui-action", action: responder("call-1", ["Venus"]) }), engine);
		const part = viewPartOf(chat.id)!;
		assert.equal(part.state, "output-available");
		const after = superficieDeParte(part)!;
		const root = after.createSurface.components[0] as Record<string, any>;
		assert.equal(root.estado, "resuelta", "gana la resuelta del resultado de la respuesta");
		assert.equal(after.createSurface.surfaceId, "call-1");
		assert.equal(root.resultado.correcta, false);
		assert.deepEqual(root.resultado.elegidas, ["Venus"]);
		assert.deepEqual(root.resultado.correctas, ["Mercury"]);
	});

	it("«No lo sé» y selección múltiple se califican en el servidor", async () => {
		const dk = scripted(QUIZ_INPUT);
		const chatA = newChat("a2ui: no lo sé");
		await drainTurn(post(chatA.id, { type: "text", text: "go" }), dk.engine);
		await drainTurn(post(chatA.id, { type: "a2ui-action", action: responder("call-1", [], { noLoSe: true, userMessage: "No lo sé" }) }), dk.engine);
		const dkRoot = superficieDeParte(viewPartOf(chatA.id)!)!.createSurface.components[0] as Record<string, any>;
		assert.equal(dkRoot.resultado.noLoSe, true);
		assert.equal(dkRoot.resultado.correcta, false);
		assert.deepEqual(dkRoot.resultado.elegidas, []);

		const multi = scripted(MULTI_INPUT);
		const chatB = newChat("a2ui: múltiple");
		await drainTurn(post(chatB.id, { type: "text", text: "go" }), multi.engine);
		await drainTurn(post(chatB.id, { type: "a2ui-action", action: responder("call-1", ["Mercury", "Mars"]) }), multi.engine);
		const mRoot = superficieDeParte(viewPartOf(chatB.id)!)!.createSurface.components[0] as Record<string, any>;
		assert.equal(mRoot.resultado.correcta, true);
		assert.deepEqual([...mRoot.resultado.elegidas].sort(), ["Mars", "Mercury"]);
	});

	it("rechaza sin escribir nada una opción desconocida, una respuesta vacía, una repetida y varias en selección única", async () => {
		const { engine } = scripted(QUIZ_INPUT);
		const chat = newChat("a2ui: rechazos");
		await drainTurn(post(chat.id, { type: "text", text: "go" }), engine);
		const before = JSON.stringify(chatStore.getChat(chat.id)!.messages);

		const rechazadas: Array<[string, A2uiActionMessage]> = [
			["opción desconocida", responder("call-1", ["Pluto"])],
			["respuesta vacía", responder("call-1", [])],
			["una sola opción", responder("call-1", ["Mercury", "Mars"])],
			["opción repetida", { ...responder("call-1", ["Mercury", "Mercury"]) }],
			["acción desconocida", { ...responder("call-1", ["Mercury"]), name: "borrar" }],
			["superficie pendiente", responder("call-otra", ["Mercury"])],
		];
		for (const [que, action] of rechazadas) {
			const res = await handleChatRequest(post(chat.id, { type: "a2ui-action", action }), factory(engine));
			assert.equal(res.status, 400, `${que}: 400`);
			await res.text();
		}
		assert.equal(JSON.stringify(chatStore.getChat(chat.id)!.messages), before, "no se escribió nada");
		assert.equal(danglingQuestionOf(chatStore.getChat(chat.id)!.messages)?.toolCallId, "call-1", "la pregunta sigue pendiente");
		assert.equal(runningTurn(chat.id), undefined, "ningún turno arrancó");
	});

	it("un mensaje action incompleto se rechaza al leerlo, y sin pregunta pendiente no hay a quién despachar", async () => {
		const { engine } = scripted(QUIZ_INPUT);
		const chat = newChat("a2ui: sin pendiente");
		const incompleto = await handleChatRequest(post(chat.id, { type: "a2ui-action", action: { name: "responder" } }), factory(engine));
		assert.equal(incompleto.status, 400);
		const sinPendiente = await handleChatRequest(post(chat.id, { type: "a2ui-action", action: responder("call-1", ["Mercury"]) }), factory(engine));
		assert.equal(sinPendiente.status, 400);
		const desconocida = await handleChatRequest(post("chat_inexistente", { type: "a2ui-action", action: responder("call-1", ["Mercury"]) }), factory(engine));
		assert.equal(desconocida.status, 404);
	});

	it("un segundo envío tras responder se rechaza: sin doble resultado", async () => {
		const { engine } = scripted(QUIZ_INPUT);
		const chat = newChat("a2ui: doble envío");
		await drainTurn(post(chat.id, { type: "text", text: "go" }), engine);
		await drainTurn(post(chat.id, { type: "a2ui-action", action: responder("call-1", ["Mercury"]) }), engine);
		const antes = JSON.stringify(chatStore.getChat(chat.id)!.messages);
		const res = await handleChatRequest(post(chat.id, { type: "a2ui-action", action: responder("call-1", ["Venus"]) }), factory(engine));
		assert.equal(res.status, 400);
		await res.text();
		assert.equal(JSON.stringify(chatStore.getChat(chat.id)!.messages), antes);
		const results = chatStore.getChat(chat.id)!.messages.filter((m) => m.role === "toolResult");
		assert.equal(results.length, 1, "un único resultado para la llamada");
	});

	it("una acción contra una pregunta pendiente sin dueña A2UI se rechaza y la pregunta sigue respondible por el camino antiguo", async () => {
		const explain = { question: "Explica por qué.", correctAnswer: "Porque sí." };
		const { engine } = scripted(explain, "recall");
		const chat = newChat("a2ui: sin dueña");
		await drainTurn(post(chat.id, { type: "text", text: "go" }), engine, "recuerdo");
		assert.equal(danglingQuestionOf(chatStore.getChat(chat.id)!.messages)?.tool, "recall");
		const antes = JSON.stringify(chatStore.getChat(chat.id)!.messages);
		const res = await handleChatRequest(post(chat.id, { type: "a2ui-action", action: responder("call-1", ["Teoría"]) }), factory(engine, "recuerdo"));
		assert.equal(res.status, 400);
		assert.match(await res.text(), /ninguna herramienta dueña/);
		assert.equal(JSON.stringify(chatStore.getChat(chat.id)!.messages), antes);
		const answer = { kind: "explain", tool: "recall", questionText: explain.question, dontKnow: false, answers: [], text: "Porque sí.", committed: explain.correctAnswer, answeredAt: new Date().toISOString() };
		await drainTurn(post(chat.id, { type: "answer", toolCallId: "call-1", answer }), engine, "recuerdo");
		assert.equal(danglingQuestionOf(chatStore.getChat(chat.id)!.messages), null);
	});

	it("dos quiz en paralelo: solo la primera es pendiente; al responderla, la segunda pasa a serlo", async () => {
		const faux = createFauxCore({});
		faux.setResponses([
			() => fauxAssistantMessage([fauxToolCall("quiz", QUIZ_INPUT as never, { id: "call-1" }), fauxToolCall("quiz", MULTI_INPUT as never, { id: "call-2" })], { stopReason: "toolUse" }),
			() => fauxAssistantMessage([fauxText("Anotado.")]),
		]);
		const engine: PiEngine = { model: faux.getModel(), streamFn: faux.streamSimple };
		const chat = newChat("a2ui: paralelas");
		await drainTurn(post(chat.id, { type: "text", text: "go" }), engine);
		assert.equal(danglingQuestionOf(chatStore.getChat(chat.id)!.messages)?.toolCallId, "call-1");

		const antes = JSON.stringify(chatStore.getChat(chat.id)!.messages);
		const hermana = await handleChatRequest(post(chat.id, { type: "a2ui-action", action: responder("call-2", ["Mercury"]) }), factory(engine));
		assert.equal(hermana.status, 400, "la hermana no activa se rechaza");
		await hermana.text();
		assert.equal(JSON.stringify(chatStore.getChat(chat.id)!.messages), antes);

		await drainTurn(post(chat.id, { type: "a2ui-action", action: responder("call-1", ["Mercury"]) }), engine);
		assert.equal(danglingQuestionOf(chatStore.getChat(chat.id)!.messages)?.toolCallId, "call-2", "la segunda es ahora la pendiente");
		await drainTurn(post(chat.id, { type: "a2ui-action", action: responder("call-2", ["Mercury", "Mars"]) }), engine);
		assert.equal(danglingQuestionOf(chatStore.getChat(chat.id)!.messages), null);
	});

	it("un answer nativo sobre un quiz sigue funcionando; sin superficie guardada, se lee por el adaptador de las antiguas", async () => {
		const { engine } = scripted(QUIZ_INPUT);
		const chat = newChat("a2ui: answer nativo");
		await drainTurn(post(chat.id, { type: "text", text: "go" }), engine);
		const answer = buildAnswer(quizQuestionData("call-1", QUIZ_INPUT)!, { values: ["Mercury"] }, "quiz");
		await drainTurn(post(chat.id, { type: "answer", toolCallId: "call-1", answer }), engine);
		const part = viewPartOf(chat.id)!;
		assert.equal(part.state, "output-available");
		assert.equal(surfaceOfDetails(part.output), undefined, "no se escribe ninguna superficie");
		const leida = superficieDeParte(part)!.createSurface.components[0] as Record<string, any>;
		assert.equal(leida.estado, "resuelta");
		assert.equal(leida.resultado.correcta, true);
		assert.equal((part.output as { correct?: boolean }).correct, true);
	});

	it("rechaza una acción de otro componente de origen o con un contexto desmesurado", async () => {
		const { engine } = scripted(QUIZ_INPUT);
		const chat = newChat("a2ui: origen y tamaño");
		await drainTurn(post(chat.id, { type: "text", text: "go" }), engine);
		const origen = await handleChatRequest(post(chat.id, { type: "a2ui-action", action: { ...responder("call-1", ["Mercury"]), sourceComponentId: "otro" } }), factory(engine));
		assert.equal(origen.status, 400);
		await origen.text();
		const grande = await handleChatRequest(post(chat.id, { type: "a2ui-action", action: { ...responder("call-1", ["Mercury"]), context: { seleccion: ["Mercury"], basura: "x".repeat(20_000) } } }), factory(engine));
		assert.equal(grande.status, 400);
		await grande.text();
		assert.equal(danglingQuestionOf(chatStore.getChat(chat.id)!.messages)?.toolCallId, "call-1");
	});

	// Sondear (`probe`): comparte esquema y calificación con `quiz`; las herramientas siguen separadas.
	it("probe: se plantea y responde por a2ui-action; la superficie resuelta no revela, el modelo recibe el veredicto", async () => {
		const PROBE_INPUT = {
			question: "Which planet is closest to the sun?",
			options: [{ label: "Venus" }, { label: "Mercury" }, { label: "Mars" }],
			correctAnswer: "Mercury",
			explanation: "Mercury is the innermost planet.",
		};
		const { engine, seen } = scripted(PROBE_INPUT, "probe");
		const chat = newChat("a2ui: probe");
		await drainTurn(post(chat.id, { type: "text", text: "probe me" }), engine, true);

		const pendiente = superficieDeParte(viewPartOf(chat.id, "probe")!)!;
		assert.ok(pendiente, "la pendiente de probe se pinta con la plantilla");
		const pRoot = pendiente.createSurface.components[0] as Record<string, any>;
		assert.equal(pRoot.modo, "sondear");
		assert.equal(pRoot.etiqueta, "Sondeo");
		assert.equal(JSON.stringify(pendiente).includes("innermost"), false, "la solución no viaja en la pendiente");

		const action = responder("call-1", ["Venus"], { userMessage: "LINEA-DEL-CLIENTE-NO-LA-LEE-EL-MODELO" });
		await drainTurn(post(chat.id, { type: "a2ui-action", action }), engine, true);

		const saved = chatStore.getChat(chat.id)!;
		const result = saved.messages.find((m) => m.role === "toolResult") as Record<string, any>;
		assert.equal(result.toolName, "probe");
		const details = result.details as Record<string, any>;
		assert.equal(details.tool, "probe");
		assert.equal(details.correct, false, "el servidor califica igual que quiz");
		assert.deepEqual(details.a2uiAction, action);

		// La superficie resuelta dice solo lo elegido: ni veredicto, ni correctas, ni explicación.
		const resolved = surfaceOfDetails(details)!;
		assert.equal(resolved.createSurface.surfaceId, "call-1");
		const rRoot = resolved.createSurface.components[0] as Record<string, any>;
		assert.equal(rRoot.modo, "sondear");
		assert.equal(rRoot.estado, "resuelta");
		assert.deepEqual(rRoot.resultado, { elegidas: ["Venus"], noLoSe: false });
		const crudo = JSON.stringify(resolved);
		assert.equal(crudo.includes("innermost"), false);
		assert.equal(crudo.includes("Mercury"), true, "la opción correcta es una opción más; lo que no viaja es que lo sea");
		assert.equal(crudo.includes("correct"), false, "ni correctas ni correcta");

		// El tutor sí recibe el veredicto (resultado estructurado del servidor); nunca userMessage ni superficies.
		const sent = JSON.stringify(seen[1]!.messages.find((m) => m.role === "toolResult")!.content);
		assert.match(sent, /correct\\*"?:false/);
		const modelFacing = JSON.stringify(seen[1]!.messages.map((m) => m.content));
		assert.equal(modelFacing.includes("LINEA-DEL-CLIENTE"), false);
		assert.equal(modelFacing.includes("createSurface"), false);
		assert.equal(danglingQuestionOf(saved.messages), null);
	});

	it("probe: «No lo sé» y una opción desconocida", async () => {
		const input = { question: "¿Cuál?", options: [{ label: "A" }, { label: "B" }], correctAnswer: "A", explanation: "porque" };
		const { engine } = scripted(input, "probe");
		const chat = newChat("a2ui: probe no lo sé");
		await drainTurn(post(chat.id, { type: "text", text: "go" }), engine, true);
		const antes = JSON.stringify(chatStore.getChat(chat.id)!.messages);
		const mala = await handleChatRequest(post(chat.id, { type: "a2ui-action", action: responder("call-1", ["Z"]) }), factory(engine, true));
		assert.equal(mala.status, 400);
		await mala.text();
		assert.equal(JSON.stringify(chatStore.getChat(chat.id)!.messages), antes);
		await drainTurn(post(chat.id, { type: "a2ui-action", action: responder("call-1", [], { noLoSe: true, userMessage: "No lo sé" }) }), engine, true);
		const root = superficieDeParte(viewPartOf(chat.id, "probe")!)!.createSurface.components[0] as Record<string, any>;
		assert.deepEqual(root.resultado, { elegidas: [], noLoSe: true });
	});

	// Confianza y razonamiento (quiz y probe): la confianza es obligatoria salvo «No lo sé», y sus valores son los topes.
	it("la confianza es obligatoria salvo «No lo sé», solo admite los topes de la escala y viaja con el razonamiento al registro", async () => {
		const { engine } = scripted(QUIZ_INPUT);
		const chat = newChat("a2ui: confianza");
		await drainTurn(post(chat.id, { type: "text", text: "go" }), engine);
		const antes = JSON.stringify(chatStore.getChat(chat.id)!.messages);
		for (const confianza of [undefined, -1, 55, "70", null]) {
			const accion = { ...responder("call-1", ["Mercury"]), context: { seleccion: ["Mercury"], noLoSe: false, ...(confianza === undefined ? {} : { confianza }) } };
			const res = await handleChatRequest(post(chat.id, { type: "a2ui-action", action: accion }), factory(engine));
			assert.equal(res.status, 400, `confianza ${String(confianza)}`);
			await res.text();
		}
		assert.equal(JSON.stringify(chatStore.getChat(chat.id)!.messages), antes, "nada se escribe");

		await drainTurn(post(chat.id, { type: "a2ui-action", action: responder("call-1", ["Venus"], { confianza: 90, razonamiento: "  me suena  " }) }), engine);
		const details = (chatStore.getChat(chat.id)!.messages.find((m) => m.role === "toolResult") as Record<string, any>).details;
		assert.equal(details.confidence, 90);
		assert.equal(details.thinking, "me suena");
	});

	it("«No lo sé» se envía sin confianza y no la lleva al registro", async () => {
		const { engine } = scripted(QUIZ_INPUT);
		const chat = newChat("a2ui: no lo sé sin confianza");
		await drainTurn(post(chat.id, { type: "text", text: "go" }), engine);
		const accion = { ...responder("call-1", [], { noLoSe: true, userMessage: "No lo sé" }), context: { seleccion: [], noLoSe: true, confianza: -1 } };
		await drainTurn(post(chat.id, { type: "a2ui-action", action: accion }), engine);
		const details = (chatStore.getChat(chat.id)!.messages.find((m) => m.role === "toolResult") as Record<string, any>).details;
		assert.equal(details.dontKnow, true);
		assert.equal(details.confidence, undefined);
	});

	// Preguntar (`ask_user_question`): sin respuesta correcta ni veredicto, sin confianza ni «No lo sé».
	describe("ask_user_question", () => {
		const ASK = { question: "¿Qué prefieres?", options: [{ label: "Teoría", description: "Con **demostraciones**" }, { label: "Práctica" }] };
		const askAction = (seleccion: string[], context: Record<string, unknown> = {}) => ({
			...responder("call-1", seleccion, { userMessage: "Respondo: «x»" }),
			context: { seleccion, noLoSe: false, ...context },
		});

		it("se plantea y se responde por a2ui-action; el modelo recibe lo elegido, sin veredicto", async () => {
			const { engine, seen } = scripted(ASK, "ask_user_question");
			const chat = newChat("a2ui: ask");
			await drainTurn(post(chat.id, { type: "text", text: "go" }), engine);
			const pendiente = superficieDeParte(viewPartOf(chat.id, "ask_user_question")!)!;
			const pRoot = pendiente.createSurface.components[0] as Record<string, any>;
			assert.equal(pRoot.modo, "preguntar");
			assert.equal(pRoot.etiqueta, "Pregunta");
			assert.equal(pRoot.opciones[0].descripcion, "Con **demostraciones**");
			assert.equal("confianza" in (pRoot.responder.event.context as object), false, "ask no lleva confianza");

			await drainTurn(post(chat.id, { type: "a2ui-action", action: askAction(["Teoría"], { razonamiento: "me gusta entender" }) }), engine);
			const saved = chatStore.getChat(chat.id)!;
			const result = saved.messages.find((m) => m.role === "toolResult") as Record<string, any>;
			assert.equal(result.toolName, "ask_user_question");
			assert.equal(result.details.kind, "ask");
			assert.equal(result.details.thinking, "me gusta entender");
			const resuelta = surfaceOfDetails(result.details)!.createSurface.components[0] as Record<string, any>;
			assert.deepEqual(resuelta.resultado, { elegidas: ["Teoría"], noLoSe: false, razonamiento: "me gusta entender" });
			const sent = JSON.stringify(seen[1]!.messages.find((m) => m.role === "toolResult")!.content);
			assert.match(sent, /Teor/);
			assert.doesNotMatch(sent, /correct/);
			assert.equal(danglingQuestionOf(saved.messages), null);
		});

		it("«Otra…» (con o sin opciones elegidas) y texto libre sin opciones", async () => {
			const a = scripted(ASK, "ask_user_question");
			const chatA = newChat("a2ui: ask otra");
			await drainTurn(post(chatA.id, { type: "text", text: "go" }), a.engine);
			await drainTurn(post(chatA.id, { type: "a2ui-action", action: askAction([], { otra: "  Mixto  " }) }), a.engine);
			const dA = (chatStore.getChat(chatA.id)!.messages.find((m) => m.role === "toolResult") as Record<string, any>).details;
			assert.equal(dA.other, "Mixto");
			assert.deepEqual(dA.answers, []);
			assert.deepEqual((surfaceOfDetails(dA)!.createSurface.components[0] as Record<string, any>).resultado, { elegidas: [], noLoSe: false, otra: "Mixto" });

			const b = scripted({ question: "¿Algo más?" }, "ask_user_question");
			const chatB = newChat("a2ui: ask libre");
			await drainTurn(post(chatB.id, { type: "text", text: "go" }), b.engine);
			await drainTurn(post(chatB.id, { type: "a2ui-action", action: askAction([], { otra: "Prefiero ejemplos" }) }), b.engine);
			const dB = (chatStore.getChat(chatB.id)!.messages.find((m) => m.role === "toolResult") as Record<string, any>).details;
			assert.equal(dB.text, "Prefiero ejemplos");
			assert.deepEqual((surfaceOfDetails(dB)!.createSurface.components[0] as Record<string, any>).resultado, { elegidas: [], noLoSe: false, texto: "Prefiero ejemplos" });
		});

		it("se rechaza sin escribir: «No lo sé», vacía, opción desconocida, dos en selección única, texto libre con opciones", async () => {
			const { engine } = scripted(ASK, "ask_user_question");
			const chat = newChat("a2ui: ask rechazos");
			await drainTurn(post(chat.id, { type: "text", text: "go" }), engine);
			const antes = JSON.stringify(chatStore.getChat(chat.id)!.messages);
			for (const accion of [
				askAction([], { noLoSe: true }),
				askAction([]),
				askAction(["Inexistente"]),
				askAction(["Teoría", "Práctica"]),
				askAction(["Teoría"], { otra: "y además" }),
				askAction(["Teoría"], { razonamiento: "x".repeat(5000) }),
				askAction(["Teoría"], { seleccion: ["Teoría", 3] }),
			]) {
				const res = await handleChatRequest(post(chat.id, { type: "a2ui-action", action: accion }), factory(engine));
				assert.equal(res.status, 400, JSON.stringify(accion.context).slice(0, 80));
				await res.text();
			}
			assert.equal(JSON.stringify(chatStore.getChat(chat.id)!.messages), antes);
		});

		it("selección múltiple con «Otra…»", async () => {
			const { engine } = scripted({ ...ASK, multiSelect: true }, "ask_user_question");
			const chat = newChat("a2ui: ask múltiple");
			await drainTurn(post(chat.id, { type: "text", text: "go" }), engine);
			await drainTurn(post(chat.id, { type: "a2ui-action", action: askAction(["Teoría", "Práctica"], { otra: "Otra más" }) }), engine);
			const d = (chatStore.getChat(chat.id)!.messages.find((m) => m.role === "toolResult") as Record<string, any>).details;
			assert.equal(d.answers.length, 2);
			assert.equal(d.other, "Otra más");
		});
	});
});
