/**
 * El cableado real del chat con Estudio: el manejador (`handleChatRequest`) obtiene la instancia de Estudio y se la
 * da al agente por `AgentBuildOptions.estudio`. El test entra por el manejador con el modelo falso del SDK y una
 * fábrica que solo reenvía lo que el manejador le da (no recibe la instancia a mano): el agente construido debe llevar
 * las herramientas de Estudio.
 */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, it } from "node:test";
import { createFauxCore, fauxAssistantMessage, fauxText } from "@earendil-works/pi-ai";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "lh-estudio-chat-handler-"));
process.env.LH_DATA_DIR = path.join(root, "data");
process.env.LH_AUTH_FILE = path.join(root, "auth.json");
process.env.OPENROUTER_API_KEY ??= "test-key-presence-gate";
after(() => { fs.rmSync(root, { recursive: true, force: true }); });

const { createTeacherAgent } = await import("../src/agent/teacher-agent.ts");
const { handleChatRequest } = await import("../src/server/chat-handler.ts");
const { chatStore } = await import("../src/store/chats.ts");
const { runningTurn } = await import("../src/server/turn-runs.ts");

it("el tutor recibe las herramientas de Estudio por el manejador real del chat", async () => {
	const seen: string[][] = [];
	const faux = createFauxCore({});
	faux.setResponses([() => fauxAssistantMessage([fauxText("Hola.")])]);
	const engine = { model: faux.getModel(), streamFn: faux.streamSimple };
	const chat = chatStore.createChat("Estudio por el chat");
	chatStore.saveSettings(chat.id, { model: { provider: "openrouter", id: "z-ai/glm-5.3-flash" } });
	// La fábrica del manejador solo reenvía sus opciones: la instancia de Estudio llega por `opts.estudio`.
	const factory = (opts: Parameters<typeof createTeacherAgent>[1] & object) => {
		const agent = createTeacherAgent(undefined, { engine, messages: opts.messages, chatId: opts.chatId, estudio: opts.estudio });
		seen.push(agent.state.tools.map((tool) => tool.name));
		return agent;
	};
	const request = new Request("http://test/api/chat", {
		method: "POST", headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ chatId: chat.id, input: { type: "text", text: "hola" } }),
	});
	const ack = await handleChatRequest(request, factory);
	assert.equal(ack.status, 200, await ack.clone().text());
	const handle = runningTurn(chat.id);
	if (handle) await new Response(handle.subscribe()).text();
	assert.equal(seen.length, 1, "el manejador construyó un agente");
		for (const name of ["estudio_estado", "estudio_proponer_plan", "estudio_cerrar_bloque"]) assert.ok(seen[0]!.includes(name), name);
});

it("antes del mensaje de quien estudia escribe la práctica de la unidad, solo si cambió", async () => {
	const { estudio } = await import("../src/server/estudio.ts");
	const { migrarDatosDeEstudio } = await import("../src/server/migrar-datos-estudio.ts");
	const { openStudyStore } = await import("../src/estudio/study/store.ts");
	const { answerHash } = await import("../src/estudio/practice/schema.ts");
	const { PATHS } = await import("../config.ts");
	const { newStudyContextMessage } = await import("../src/core/native-messages.ts");
	const call = async <T>(name: string, input?: unknown) => await estudio().operaciones[name]!(input) as T;
	const unidad = await call<{ id: string }>("crear-unidad", { title: "Leyes de Newton", capability: "Resolver problemas de dinámica", criterion: "Sin mirar el libro" });
	const chat = chatStore.createChat("Práctica en el historial");
	chatStore.saveSettings(chat.id, { model: { provider: "openrouter", id: "z-ai/glm-5.3-flash" } });
	const contexto = await call<{ content: string; details: Parameters<typeof newStudyContextMessage>[1] }>("contexto-conversacion", { chatId: chat.id, tipo: "unidad", unitId: unidad.id });
	chatStore.saveMessages(chat.id, [newStudyContextMessage(contexto.content, contexto.details)]);

	const faux = createFauxCore({});
	faux.setResponses([() => fauxAssistantMessage([fauxText("Uno.")]), () => fauxAssistantMessage([fauxText("Dos.")]), () => fauxAssistantMessage([fauxText("Tres.")])]);
	const engine = { model: faux.getModel(), streamFn: faux.streamSimple };
	const factory = (opts: Parameters<typeof createTeacherAgent>[1] & object) => createTeacherAgent(undefined, { engine, messages: opts.messages, chatId: opts.chatId, estudio: opts.estudio });
	const enviar = async (text: string) => {
		const ack = await handleChatRequest(new Request("http://test/api/chat", {
			method: "POST", headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ chatId: chat.id, input: { type: "text", text } }),
		}), factory);
		assert.equal(ack.status, 200, await ack.clone().text());
		const handle = runningTurn(chat.id);
		if (handle) await new Response(handle.subscribe()).text();
	};
	const tipos = () => chatStore.getChat(chat.id)!.messages.map((m) => m.role === "custom" ? m.customType : m.role);

	// Sin Intentos calificados no hay marcador.
	await enviar("hola");
	assert.deepEqual(tipos(), ["study-context", "user", "assistant"]);

	// Una calificación nueva: el marcador entra justo antes del mensaje, con la práctica de ahora.
	const store = openStudyStore(path.join(migrarDatosDeEstudio(PATHS.data), "study"));
	const frozenAt = new Date(Date.now() + 60_000).toISOString();
	store.saveTask({ id: "t-1", revision: 1, unitId: unidad.id, kind: "libre", prompt: "Explica", cues: ["1", "2", "3", "4", "5"], reference: "r", rubric: ["r"], createdAt: frozenAt, model: { provider: "p", id: "m" } }, null);
	store.saveAttempt({
		id: "a-1", revision: 1, unitId: unidad.id, taskId: "t-1", taskKind: "libre", openedAt: frozenAt, confidence: 50,
		cueLevel: 0, cueLevelAtFreeze: 0, answer: "a", answerHash: answerHash("a"), frozenAt,
		status: "graded", contextLabel: "libre", judgments: [],
		grades: [{ fidelity: 3, use: null, failureType: null, gradedAt: frozenAt, correction: false }],
	}, null);
	await enviar("guárdame");
	assert.deepEqual(tipos(), ["study-context", "user", "assistant", "unit-practice", "user", "assistant"]);
	const marcador = chatStore.getChat(chat.id)!.messages[3] as { content: string };
	assert.match(marcador.content, /^\[Study context\] — the practice of this conversation's unit «Leyes de Newton», as the application records it now: graded attempts: 1 \(last \d{4}-\d{2}-\d{2}, fidelity 3\/3\)/);

	// Sin cambios no se repite.
	await enviar("¿y ahora?");
	assert.equal(tipos().filter((t) => t === "unit-practice").length, 1);
});

it("antes del mensaje de quien estudia escribe lo que decidió sobre las propuestas del tutor, una sola vez y antes de la práctica", async () => {
	const { estudio } = await import("../src/server/estudio.ts");
	const { migrarDatosDeEstudio } = await import("../src/server/migrar-datos-estudio.ts");
	const { openStudyStore } = await import("../src/estudio/study/store.ts");
	const { answerHash } = await import("../src/estudio/practice/schema.ts");
	const { PATHS } = await import("../config.ts");
	const { newStudyContextMessage, newUserMessage } = await import("../src/core/native-messages.ts");
	const call = async <T>(name: string, input?: unknown) => await estudio().operaciones[name]!(input) as T;
	const store = openStudyStore(path.join(migrarDatosDeEstudio(PATHS.data), "study"));
	const unidad = await call<{ id: string }>("crear-unidad", { title: "Cinemática", capability: "Resolver problemas de cinemática", criterion: "Sin mirar el libro" });
	const propuesto = await call<{ id: string; revision: number }>("crear-plan", { goal: "Mecánica" });
	// El plan lo propuso el tutor en esta conversación: su resultado sigue diciendo que espera al estudiante.
	store.savePlan({ ...store.getPlan(propuesto.id)!, estado: "propuesto", origen: "tutor", revision: propuesto.revision + 1 }, propuesto.revision);

	const chat = chatStore.createChat("Decisiones en el historial");
	chatStore.saveSettings(chat.id, { model: { provider: "openrouter", id: "z-ai/glm-5.3-flash" } });
	const contexto = await call<{ content: string; details: Parameters<typeof newStudyContextMessage>[1] }>("contexto-conversacion", { chatId: chat.id, tipo: "unidad", unitId: unidad.id });
	const llamada = { id: "tc-plan", type: "toolCall", name: "estudio_proponer_plan", arguments: {} };
	chatStore.saveMessages(chat.id, [
		newStudyContextMessage(contexto.content, contexto.details),
		newUserMessage("propón un plan"),
		{ id: "a-plan", role: "assistant", content: [llamada], api: "x", provider: "x", model: "x", usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }, stopReason: "toolUse", timestamp: Date.now() },
		{ id: "r-plan", role: "toolResult", toolCallId: "tc-plan", toolName: "estudio_proponer_plan", content: [{ type: "text", text: "Proposed plan." }], details: { ok: true, planId: propuesto.id }, isError: false, timestamp: Date.now() },
		{ id: "a-fin", role: "assistant", content: [{ type: "text", text: "Te lo propongo." }], api: "x", provider: "x", model: "x", usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }, stopReason: "stop", timestamp: Date.now() },
	] as never);

	const faux = createFauxCore({});
	faux.setResponses([() => fauxAssistantMessage([fauxText("Uno.")]), () => fauxAssistantMessage([fauxText("Dos.")]), () => fauxAssistantMessage([fauxText("Tres.")])]);
	const engine = { model: faux.getModel(), streamFn: faux.streamSimple };
	const factory = (opts: Parameters<typeof createTeacherAgent>[1] & object) => createTeacherAgent(undefined, { engine, messages: opts.messages, chatId: opts.chatId, estudio: opts.estudio });
	const enviar = async (text: string) => {
		const ack = await handleChatRequest(new Request("http://test/api/chat", {
			method: "POST", headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ chatId: chat.id, input: { type: "text", text } }),
		}), factory);
		assert.equal(ack.status, 200, await ack.clone().text());
		const handle = runningTurn(chat.id);
		if (handle) await new Response(handle.subscribe()).text();
	};
	const tipos = () => chatStore.getChat(chat.id)!.messages.map((m) => m.role === "custom" ? m.customType : m.role);

	// Mientras el plan espera, no hay marcador.
	await enviar("hola");
	assert.equal(tipos().filter((t) => t === "card-decisions").length, 0);

	// Lo acepta y se califica un intento: los dos marcadores entran antes del mensaje, primero las decisiones.
	await call("aceptar-plan", { id: propuesto.id, expectedRevision: store.getPlan(propuesto.id)!.revision });
	const frozenAt = new Date(Date.now() + 60_000).toISOString();
	store.saveTask({ id: "t-2", revision: 1, unitId: unidad.id, kind: "libre", prompt: "Explica", cues: ["1", "2", "3", "4", "5"], reference: "r", rubric: ["r"], createdAt: frozenAt, model: { provider: "p", id: "m" } }, null);
	store.saveAttempt({
		id: "a-2", revision: 1, unitId: unidad.id, taskId: "t-2", taskKind: "libre", openedAt: frozenAt, confidence: 50,
		cueLevel: 0, cueLevelAtFreeze: 0, answer: "a", answerHash: answerHash("a"), frozenAt,
		status: "graded", contextLabel: "libre", judgments: [],
		grades: [{ fidelity: 3, use: null, failureType: null, gradedAt: frozenAt, correction: false }],
	}, null);
	await enviar("ya lo acepté");
	const mensajes = chatStore.getChat(chat.id)!.messages;
	const i = mensajes.findIndex((m) => m.role === "custom" && m.customType === "card-decisions");
	assert.deepEqual(tipos().slice(i, i + 3), ["card-decisions", "unit-practice", "user"]);
	assert.equal((mensajes[i] as { content: string }).content, "[Study context] — since your last turn he decided on proposals you made in this conversation: applied the proposed plan «Mecánica».");

	// Una sola vez.
	await enviar("¿y ahora?");
	assert.equal(tipos().filter((t) => t === "card-decisions").length, 1);
});

it("una conversación que nace de «Empezar» con su primer mensaje ya enviado sigue en fase de charla, con la intención en el contexto y la regla del tiempo en el prompt", async () => {
	const { estudio } = await import("../src/server/estudio.ts");
	const { newStudyContextMessage } = await import("../src/core/native-messages.ts");
	const { agentForTurn } = await import("../src/server/chat-handler.ts");
	const call = async <T>(name: string, input?: unknown) => await estudio().operaciones[name]!(input) as T;
	const unidad = await call<{ id: string }>("crear-unidad", { title: "Error aleatorio y sistemático" });
	const chat = chatStore.createChat("Error aleatorio y sistemático");
	chatStore.saveSettings(chat.id, { model: { provider: "openrouter", id: "z-ai/glm-5.3-flash" } });
	// Lo que hace la apertura: el contexto de la unidad con la intención, y el primer mensaje enviado por la caja del chat.
	const contexto = await call<{ content: string; details: Parameters<typeof newStudyContextMessage>[1] }>("contexto-conversacion", { chatId: chat.id, tipo: "unidad", unitId: unidad.id, intencion: "aprender" });
	chatStore.saveMessages(chat.id, [newStudyContextMessage(contexto.content, contexto.details)]);

	const faux = createFauxCore({});
	faux.setResponses([() => fauxAssistantMessage([fauxText("¿Cuánto tiempo tienes?")])]);
	const engine = { model: faux.getModel(), streamFn: faux.streamSimple };
	const vistos: unknown[][] = [];
	const factory = (opts: Parameters<typeof createTeacherAgent>[1] & object) => {
		vistos.push([...(opts.messages ?? [])]);
		return createTeacherAgent(undefined, { engine, messages: opts.messages, chatId: opts.chatId, estudio: opts.estudio });
	};
	const ack = await handleChatRequest(new Request("http://test/api/chat", {
		method: "POST", headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ chatId: chat.id, input: { type: "text", text: "Quiero aprender «Error aleatorio y sistemático»." } }),
	}), factory);
	assert.equal(ack.status, 200, await ack.clone().text());
	const handle = runningTurn(chat.id);
	if (handle) await new Response(handle.subscribe()).text();

	const mensajes = chatStore.getChat(chat.id)!.messages;
	assert.deepEqual(mensajes.map((m) => m.role === "custom" ? m.customType : m.role), ["study-context", "user", "assistant"]);
	assert.match((mensajes[0] as { content: string }).content, /He opened it with «Empezar»: his intent is already known, to learn something new\./);
	assert.equal(agentForTurn(chatStore.getChat(chat.id)!.kind, mensajes), "chat", "sigue en charla: el sondeo no empieza hasta start_probe");
	const prompt = estudio().instruccionesPara({ agent: "chat", chatId: chat.id }).join("\n");
	assert.match(prompt, /Skip the question about what he wants to do[\s\S]*Ask only how much time he has/);
});
