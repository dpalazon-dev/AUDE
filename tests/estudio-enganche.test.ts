/**
 * Estudio enganchado al núcleo, sin ningún otro host: la composición real (`estudio()` de src/server/estudio.ts) bajo
 * un LH_DATA_DIR aislado, con el modelo falso guionizado del SDK y el almacén de conversaciones del núcleo.
 * Comprueba que el agente usa las herramientas e instrucciones de Estudio, que el núcleo le avisa de los turnos
 * terminados y de los borrados por su bus de eventos, y que las operaciones que llaman al modelo lo alcanzan.
 */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, test } from "node:test";
import { createFauxCore, fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "lh-estudio-enganche-"));
const data = path.join(root, "data");
process.env.LH_DATA_DIR = data;
process.env.LH_AUTH_FILE = path.join(root, "auth.json");
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => { throw new Error("Unexpected network in the Estudio hookup tests"); };
after(() => { globalThis.fetch = originalFetch; fs.rmSync(root, { recursive: true, force: true }); });

// Con la carpeta de datos ya redirigida: nada que lea las rutas de la aplicación se carga antes.
const { estudio } = await import("../src/server/estudio.ts");
const { createTeacherAgent, createProberAgent, createPracticeAgent } = await import("../src/agent/teacher-agent.ts");
const { chatStore } = await import("../src/store/chats.ts");
const { openStudyStore } = await import("../src/estudio/study/store.ts");

const instancia = estudio();
const operacion = async <T>(name: string, input?: unknown) => await instancia.operaciones[name]!(input) as T;
const faux = () => createFauxCore({});
const motor = (core: ReturnType<typeof faux>) => ({ model: core.getModel(), streamFn: core.streamSimple });

test("la instancia es única en el proceso", () => {
	assert.equal(estudio(), instancia);
});

test("el tutor y el sondeador reciben las herramientas y las instrucciones de Estudio; la práctica no", () => {
	const chat = chatStore.createChat("Herramientas");
	const teacher = createTeacherAgent(undefined, { chatId: chat.id, engine: motor(faux()), estudio: instancia });
	const prober = createProberAgent({ chatId: chat.id } as never, { chatId: chat.id, engine: motor(faux()), estudio: instancia });
	const practice = createPracticeAgent({ chatId: chat.id, chatStore: { getChat: () => null } } as never, { chatId: chat.id, engine: motor(faux()), estudio: instancia });
	for (const agent of [teacher, prober]) {
		const names = agent.state.tools.map(tool => tool.name);
		for (const name of ["estudio_estado", "estudio_proponer_plan", "estudio_cambiar_plan", "estudio_cerrar_bloque"]) assert.ok(names.includes(name), name);
		assert.ok(names.includes("quiz") || names.includes("ask_user_question"), "las herramientas del núcleo siguen");
		assert.match(agent.state.systemPrompt, /estudio_estado/);
	}
	assert.ok(!practice.state.tools.some(tool => tool.name.startsWith("estudio_")));
	assert.doesNotMatch(practice.state.systemPrompt, /estudio_estado/);
	assert.ok(!createTeacherAgent(undefined, { chatId: chat.id, engine: motor(faux()) }).state.tools.some(tool => tool.name.startsWith("estudio_")), "sin Estudio, el agente es el del núcleo");
});

test("un turno guionizado llama a una herramienta de Estudio y el plan queda en Estudio", async () => {
	const core = faux();
	core.setResponses([
		fauxAssistantMessage([fauxToolCall("estudio_proponer_plan", { goal: "Cálculo", elementos: [{ tipo: "tema", titulo: "Regla de la cadena" }] }, { id: "plan_call" })], { stopReason: "toolUse" }),
		fauxAssistantMessage("Te propongo un plan."),
	]);
	const chat = chatStore.createChat("Plan guionizado");
	const agent = createTeacherAgent(undefined, { chatId: chat.id, engine: motor(core), estudio: instancia });
	await agent.prompt("Hazme un plan de cálculo.");
	const resultado = agent.state.messages.find(m => m.role === "toolResult" && m.toolCallId === "plan_call");
	assert.ok(resultado?.role === "toolResult" && !resultado.isError, JSON.stringify(resultado));
	const estado = await operacion<{ plans: { goal: string; estado: string; elementos: { titulo: string }[] }[] }>("estado");
	assert.deepEqual(estado.plans.map(p => [p.goal, p.estado, p.elementos.map(e => e.titulo)]), [["Cálculo", "propuesto", ["Regla de la cadena"]]]);
});

test("el aviso de turno terminado del núcleo llega a Estudio: el volcado del sondeo se guarda", async () => {
	const { emit } = await import("../src/core/events.ts");
	const area = await operacion<{ id: string }>("crear-espacio", { name: "Grafos" });
	await operacion("activar-espacio", { areaId: area.id });
	const unidad = await operacion<{ id: string }>("crear-unidad", { title: "Caminos mínimos", capability: "Explicar Dijkstra" });
	const chat = chatStore.createChat("Sondeo");
	chatStore.saveMessages(chat.id, [
		{ id: "m0", role: "custom", customType: "study-context", content: "[Study context]", display: true, details: { tipo: "unidad", titulo: "Caminos mínimos", lineas: [], unidadId: unidad.id }, timestamp: 1 },
		// El paso de la charla al sondeo: lo que se pregunta antes no es el volcado.
		{ id: "ms", role: "assistant", content: [{ type: "toolCall", id: "sp", name: "start_probe", arguments: {} }], stopReason: "toolUse", timestamp: 2 },
		{ id: "mr", role: "toolResult", toolCallId: "sp", toolName: "start_probe", content: [], details: { ok: true }, isError: false, timestamp: 2 },
		{ id: "m1", role: "assistant", content: [{ type: "toolCall", id: "q1", name: "ask_user_question", arguments: {} }], stopReason: "toolUse", timestamp: 2 },
		{ id: "m2", role: "toolResult", toolCallId: "q1", toolName: "ask_user_question", content: [], details: { kind: "ask", questionText: "¿Qué sabes ya?", text: "Que relaja aristas." }, isError: false, timestamp: 3 },
	] as never);
	assert.equal((await operacion<{ volcado: unknown }>("unidad", { id: unidad.id })).volcado, null);
	emit("turn-settled", { chatId: chat.id });
	assert.equal((await operacion<{ volcado: { texto: string } | null }>("unidad", { id: unidad.id })).volcado?.texto, "Que relaja aristas.");
});

test("borrar una conversación en el núcleo la saca del registro de Estudio", async () => {
	const unidad = (await operacion<{ plans: unknown[]; units: { id: string }[] }>("estado")).units[0]!;
	const chat = chatStore.createChat("Para borrar");
	await operacion("contexto-conversacion", { chatId: chat.id, tipo: "unidad", unitId: unidad.id });
	const store = openStudyStore(path.join(data, "estudio", "study"));
	assert.equal(store.getConversation(chat.id)?.unitId, unidad.id);
	assert.ok(chatStore.deleteChat(chat.id));
	assert.equal(store.getConversation(chat.id), null);
});

test("las operaciones que llaman al modelo lo alcanzan por el núcleo: sin modelo fuerte configurado lo piden en Ajustes", async () => {
	const cuaderno = await operacion<{ id: string; revision: number }>("crear-cuaderno", { title: "Margen", kind: "libre" });
	await operacion("guardar-cuaderno", {
		id: cuaderno.id, expectedRevision: cuaderno.revision, title: "Margen", kind: "libre", unitId: null, documentId: null,
		blocks: [{ id: "n1", kind: "nota", symbol: null, text: "Un embedding es un vector denso aprendido.", locator: "", quote: "" }],
	});
	await assert.rejects(
		operacion("comentar-cuaderno", { id: cuaderno.id, kind: "pregunta", anchor: { blockId: "n1", text: "vector denso", start: 19, end: 31, prefix: "Un embedding es un ", suffix: " aprendido." } }),
		/Configura el modelo fuerte en Ajustes/,
	);
});
