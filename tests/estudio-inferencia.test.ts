/** La inferencia de Estudio (src/server/estudio-inferencia.ts) contra el cliente externo simulado: solo se falsea
 *  `fetch`, como en producción pasa por el catálogo, las claves y los motores del núcleo. */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, afterEach, test } from "node:test";
import { normalizeContext, type AssistantMessage, type AssistantMessageEvent } from "@earendil-works/pi-ai";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "lh-estudio-inferencia-"));
process.env.LH_DATA_DIR = path.join(root, "data");
process.env.LH_AUTH_FILE = path.join(root, "auth.json");
process.env.OPENAI_API_KEY = "sk-test-fixture-key-0000000000000000";
const originalFetch = globalThis.fetch;
after(() => { globalThis.fetch = originalFetch; fs.rmSync(root, { recursive: true, force: true }); });

const { crearInferenciaEstudio } = await import("../src/server/estudio-inferencia.ts");
const { markUnadmittedUsage } = await import("../src/agent/subscription-request-cycle.ts");

const spec = { provider: "openai", id: "gpt-4o-mini" } as const;
const usage = () => ({ input: 5, output: 2, cacheRead: 0, cacheWrite: 0, totalTokens: 7, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } });

type Llamada = { url: string; headers: Record<string, string>; body: string; signal?: AbortSignal };
let llamadas: Llamada[] = [];
let modo: "ok" | "fallo" | "colgado" = "ok";

function sse(texto: string): string {
	const eventos = [
		{ type: "response.created", response: { id: "resp_1", status: "in_progress" } },
		{ type: "response.output_item.added", output_index: 0, item: { type: "message", id: "msg_1", role: "assistant", status: "in_progress", content: [] } },
		{ type: "response.content_part.added", item_id: "msg_1", output_index: 0, content_index: 0, part: { type: "output_text", text: "", annotations: [] } },
		{ type: "response.output_text.delta", item_id: "msg_1", output_index: 0, content_index: 0, delta: texto },
		{ type: "response.output_text.done", item_id: "msg_1", output_index: 0, content_index: 0, text: texto },
		{ type: "response.content_part.done", item_id: "msg_1", output_index: 0, content_index: 0, part: { type: "output_text", text: texto, annotations: [] } },
		{ type: "response.output_item.done", output_index: 0, item: { type: "message", id: "msg_1", role: "assistant", status: "completed", content: [{ type: "output_text", text: texto, annotations: [] }] } },
		{ type: "response.completed", response: { id: "resp_1", status: "completed", usage: { input_tokens: 5, output_tokens: 2, total_tokens: 7, input_tokens_details: { cached_tokens: 0 } } } },
	];
	return eventos.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
}

globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
	const headers = Object.fromEntries(new Headers(init?.headers).entries());
	llamadas.push({ url: String(url), headers, body: String(init?.body ?? ""), signal: init?.signal ?? undefined });
	if (modo === "fallo") throw new Error("Network down");
	if (modo === "colgado") {
		return await new Promise<Response>((_resolve, reject) => {
			init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
		});
	}
	return new Response(sse("Respuesta"), { status: 200, headers: { "content-type": "text/event-stream" } });
}) as typeof fetch;

const carpetas: string[] = [];
function nueva() {
	const control = new AbortController();
	const dataDirectory = fs.mkdtempSync(path.join(root, "uso-"));
	carpetas.push(dataDirectory);
	return { control, dataDirectory, ...crearInferenciaEstudio({ signal: control.signal, dataDirectory }) };
}
const peticion = (purpose: "user" | "background" = "background", extra: Record<string, unknown> = {}) => ({
	model: spec, purpose, context: { systemPrompt: "Instrucciones de Estudio", messages: [{ role: "user" as const, content: "Tarea explícita", timestamp: 1 }] }, ...extra,
});
const filas = (dir: string) => {
	const file = path.join(dir, "usage.jsonl");
	return fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n").map(l => JSON.parse(l)) : [];
};
const recoger = async (events: AsyncIterable<AssistantMessageEvent>) => { const todos: AssistantMessageEvent[] = []; for await (const e of events) todos.push(e); return todos; };
const textoDe = (m: AssistantMessage) => m.content.filter(b => b.type === "text").map(b => (b as { text: string }).text).join("");

afterEach(() => { llamadas = []; modo = "ok"; });

test("complete usa el motor del núcleo y apunta el gasto por modelo y finalidad, sin el contenido de la petición", async () => {
	const f = nueva();
	const final = await f.inference.complete(peticion("background"));
	assert.equal(final.stopReason, "stop");
	assert.equal(textoDe(final), "Respuesta");
	assert.equal(llamadas.length, 1);
	assert.match(llamadas[0]!.body, /Tarea expl/);
	await f.inference.complete(peticion("user"));
	const rows = filas(f.dataDirectory);
	assert.deepEqual(rows.map(r => r.purpose), ["background", "user"]);
	assert.deepEqual(rows[0].model, spec);
	assert.deepEqual({ ...rows[0].usage, cost: undefined }, { ...usage(), cost: undefined });
	assert.ok(rows[0].usage.cost.total > 0, "el coste sale del catálogo del modelo");
	const crudo = fs.readFileSync(path.join(f.dataDirectory, "usage.jsonl"), "utf8");
	assert.ok(!crudo.includes("Tarea expl") && !crudo.includes("Instrucciones de Estudio") && !crudo.includes("sk-test"), "el registro no guarda contenido ni credenciales");
	assert.deepEqual(fs.readdirSync(f.dataDirectory), ["usage.jsonl"]);
});

test("el catálogo es una copia: modificarla no cambia el siguiente y no escribe nada", async () => {
	const f = nueva();
	const catalogo = await f.inference.catalog();
	assert.ok(catalogo.models.some(m => m.provider === spec.provider && m.id === spec.id));
	catalogo.models.length = 0;
	assert.ok((await f.inference.catalog()).models.length > 0);
	assert.deepEqual(fs.readdirSync(f.dataDirectory), []);
	assert.equal(llamadas.length, 0);
});

test("un fallo de transporte no se reintenta ni cambia de finalidad: un solo intento", async () => {
	modo = "fallo";
	const f = nueva();
	const final = await f.inference.complete(peticion("background"));
	assert.equal(final.stopReason, "error");
	assert.equal(llamadas.length, 1, "sin segundo intento ni reintento como petición de usuario");
});

test("cancelar la llamada, o la activación, corta la espera y no apunta gasto", async () => {
	for (const quien of ["llamada", "activacion"] as const) {
		modo = "colgado";
		const f = nueva();
		const llamante = new AbortController();
		const hecho = f.inference.complete(peticion("background", { signal: llamante.signal }));
		for (let i = 0; i < 200 && llamadas.length === 0; i++) await new Promise(r => setTimeout(r, 10));
		assert.equal(llamadas.length, 1, "la petición llegó al cliente externo");
		if (quien === "llamada") llamante.abort(); else f.control.abort();
		const final = await hecho;
		assert.equal(final.stopReason, "aborted");
		assert.equal(llamadas[0]!.signal?.aborted, true, "la señal llega hasta el transporte");
		assert.deepEqual(filas(f.dataDirectory), []);
		if (quien === "activacion") {
			await assert.rejects(f.inference.catalog(), /cancelled or disabled/);
			await assert.rejects(f.engineFor(spec, "user"), /cancelled or disabled/);
			await assert.rejects(f.inference.complete(peticion()), /cancelled or disabled/);
		}
		llamadas = [];
	}
});

test("cada modelo es explícito y está disponible; la finalidad y el nivel de razonamiento se validan", async () => {
	const f = nueva();
	await assert.rejects(f.inference.complete({ ...peticion(), model: undefined as never }), /explicit model/);
	await assert.rejects(f.engineFor({ provider: "", id: "" }, "user"), /explicit model/);
	await assert.rejects(f.engineFor({ provider: "no-existe", id: "x" }, "user"), /Unknown model provider/);
	await assert.rejects(f.engineFor({ provider: spec.provider, id: "modelo-que-no-existe" }, "background"), /Selected model unavailable/);
	await assert.rejects(f.engineFor(spec, "automatic" as never), /purpose/);
	await assert.rejects(f.engineFor({ ...spec, thinkingLevel: "adivinar" as never }, "user"), /thinkingLevel/);
	assert.equal(llamadas.length, 0);
	assert.deepEqual(filas(f.dataDirectory), []);
});

test("cerrar el flujo antes de tiempo aborta el transporte y no apunta gasto parcial", async () => {
	modo = "colgado";
	const f = nueva();
	const eventos = f.inference.stream(peticion());
	const siguiente = eventos[Symbol.asyncIterator]().next();
	for (let i = 0; i < 200 && llamadas.length === 0; i++) await new Promise(r => setTimeout(r, 10));
	f.control.abort();
	const primero = await siguiente;
	assert.ok(primero.done || (primero.value as AssistantMessageEvent).type === "error");
	assert.equal(llamadas[0]!.signal?.aborted, true);
	assert.deepEqual(filas(f.dataDirectory), []);
});

test("el motor devuelto no reenvía credenciales ni ganchos del agente al transporte", async () => {
	const f = nueva();
	const motor = await f.engineFor(spec, "user");
	const privadas = { apiKey: "secret-not-forwarded", headers: { Authorization: "Bearer secret-not-forwarded" }, sessionId: "sesion-ajena", onPayload: () => { throw new Error("no debe invocarse"); }, maxTokens: 64 };
	const eventos = await recoger(motor.streamFn(motor.model, normalizeContext({ messages: [{ role: "user", content: "hola", timestamp: 1 }] }), privadas as never));
	assert.equal(eventos.at(-1)?.type, "done");
	assert.equal(llamadas.length, 1);
	assert.ok(!JSON.stringify(llamadas[0]!.headers).includes("secret-not-forwarded"));
	assert.ok(!llamadas[0]!.body.includes("sesion-ajena"));
	assert.deepEqual(filas(f.dataDirectory), [], "el gasto de un motor lo apunta quien lo usa, con onUsage");
});

test("onUsage apunta el gasto admitido y descarta el no admitido o posterior a la cancelación", () => {
	const f = nueva();
	f.onUsage(spec, usage(), "user");
	const sinAdmitir = usage();
	markUnadmittedUsage(sinAdmitir);
	f.onUsage(spec, sinAdmitir, "user");
	assert.deepEqual(filas(f.dataDirectory).map(r => [r.purpose, r.usage.totalTokens]), [["user", 7]]);
	f.control.abort();
	f.onUsage(spec, usage(), "user");
	assert.equal(filas(f.dataDirectory).length, 1);
});
