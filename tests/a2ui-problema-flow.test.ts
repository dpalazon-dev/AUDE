/**
 * `problem` como superficie A2UI (`Problema`, ticket 20), de punta a punta con el modelo falso guionizado y el manejador
 * del chat real (como a2ui-explicacion-flow.test.ts):
 *
 *   el tutor plantea el problema → la pendiente se deriva de los argumentos y del problema activo (sin la solución)
 *   → cada `a2ui-action` `intentar` se despacha al problema activo y entra como el marcador de siempre (`practice-thinking`)
 *   → `conclude` guarda en su `details` la resuelta con los intentos (surfaceId = la llamada `problem`)
 *   → recargar, o un descarte, leen la misma resuelta; el modelo no ve nunca superficies ni `userMessage`.
 */

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { createFauxCore, fauxAssistantMessage, fauxText, fauxToolCall, type FauxResponseStep, type ImageContent } from "@earendil-works/pi-ai";
import { createPracticeAgent } from "../src/agent/teacher-agent.ts";
import { handleChatRequest } from "../src/server/chat-handler.ts";
import { runningTurn } from "../src/server/turn-runs.ts";
import { chatStore } from "../src/store/chats.ts";
import { projectView } from "../src/core/view.ts";
import { activeProblemOccurrenceOf, activeProblemOf, type LhMessage } from "../src/core/native-messages.ts";
import { problemaPendiente, resolucionesDeProblemas, vistaDeProblema } from "../src/core/a2ui/problema.ts";
import { surfaceOfDetails, type A2uiActionMessage } from "../src/core/a2ui/protocolo.ts";
import type { PiEngine } from "../src/agent/models.ts";
import { PATHS } from "../config.ts";

process.env.OPENROUTER_API_KEY ??= "test-key-presence-gate";

const POSE = {
	statement: "Demuestra que todo grupo de orden primo es cíclico.",
	mode: "recall",
	modelSolution: "SOLUCION-SECRETA: sea |G| = p; cualquier x ≠ e genera un subgrupo de orden p.",
} as const;
const CONCLUDE = { outcome: "solved", verdict: "El argumento del orden del subgrupo es correcto.", rung: null, missClass: null, retest: false } as const;
const { createCanvas } = await import("@napi-rs/canvas");
/** Un PNG real: el servidor lo admite y normaliza como el dibujo de «Dibujar». */
const DIBUJO: ImageContent = { type: "image", mimeType: "image/png", data: createCanvas(8, 8).toBuffer("image/png").toString("base64") };

type ModelContext = { messages: Array<Record<string, any>> };

/** Plantea; el segundo turno da una pista; el tercero concluye. */
function scripted(): { engine: PiEngine; seen: ModelContext[] } {
	const seen: ModelContext[] = [];
	const faux = createFauxCore({});
	const guarda = (context: unknown) => seen.push(structuredClone(context) as ModelContext);
	const steps: FauxResponseStep[] = [
		(context) => { guarda(context); return fauxAssistantMessage([fauxToolCall("problem", POSE, { id: "call-p1" })], { stopReason: "toolUse" }); },
		(context) => { guarda(context); return fauxAssistantMessage([fauxText("Pista: mira el orden del subgrupo.")]); },
		(context) => { guarda(context); return fauxAssistantMessage([fauxToolCall("conclude", CONCLUDE, { id: "call-c1" })], { stopReason: "toolUse" }); },
		(context) => { guarda(context); return fauxAssistantMessage([fauxText("Bien resuelto.")]); },
	];
	faux.setResponses(steps);
	return { engine: { model: faux.getModel(), streamFn: faux.streamSimple }, seen };
}

const factory = (engine: PiEngine): Parameters<typeof handleChatRequest>[1] => (opts) => createPracticeAgent({ chatId: opts.chatId!, chatStore }, { engine, messages: opts.messages });

const post = (chatId: string, input: unknown) =>
	new Request("http://test/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId, input }) });

async function turno(req: Request, engine: PiEngine): Promise<Response> {
	const cloned = req.clone();
	const res = await handleChatRequest(req, factory(engine));
	if (res.status !== 200) return res;
	const { chatId } = (await cloned.json()) as { chatId: string };
	const handle = runningTurn(chatId);
	if (handle) await new Response(handle.subscribe()).text();
	return res;
}
async function ok(req: Request, engine: PiEngine) {
	const res = await turno(req, engine);
	assert.equal(res.status, 200, await res.clone().text());
}

const created: string[] = [];
function nuevaPractica(title: string) {
	const chat = chatStore.createChat(title, "practice");
	chatStore.saveSettings(chat.id, { model: { provider: "openrouter", id: "z-ai/glm-5.3-flash" } });
	created.push(chat.id);
	return chat;
}
after(() => {
	for (const id of created) {
		try { fs.unlinkSync(path.join(PATHS.chats, `${id}.json`)); } catch { /* ya no está */ }
	}
});

function intentar(surfaceId: string, texto: unknown, userMessage = "Intento: «x»"): A2uiActionMessage {
	return { name: "intentar", surfaceId, sourceComponentId: "root", timestamp: "2026-11-29T10:00:00.000Z", context: { texto }, userMessage };
}
const registro = (chatId: string) => chatStore.getChat(chatId)!.messages;
const marcadores = (chatId: string) => registro(chatId).filter((m) => (m as { customType?: string }).customType === "practice-thinking");

describe("problem como superficie A2UI", () => {
	it("plantear: la pendiente sale de los argumentos y del problema activo, sin la solución", async () => {
		const { engine } = scripted();
		const chat = nuevaPractica("a2ui: problema plantear");
		await ok(post(chat.id, { type: "text", text: "practiquemos" }), engine);
		const activo = activeProblemOf(registro(chat.id));
		assert.equal(activo?.toolCallId, "call-p1");
		assert.equal(JSON.stringify(registro(chat.id)).includes("createSurface"), false, "la pendiente no se guarda");

		const pendiente = problemaPendiente(activo!.toolCallId, activo!.input);
		const raiz = pendiente.createSurface.components[0] as Record<string, any>;
		assert.equal(pendiente.createSurface.surfaceId, "call-p1");
		assert.equal(raiz.component, "Problema");
		assert.equal(raiz.estado, "pendiente");
		assert.equal(raiz.enunciado, POSE.statement);
		assert.equal(JSON.stringify(pendiente).includes("SOLUCION-SECRETA"), false);
		assert.deepEqual(raiz.intentar.event.context, { texto: { "@path": "/intento" } });
		assert.equal(raiz.intentar.event.name, "intentar");

		// En el hilo: activo → nada en el sitio de la llamada (el campo vive al final).
		assert.deepEqual(vistaDeProblema("call-p1", "call-p1", resolucionesDeProblemas(registro(chat.id))), { tipo: "activa" });
	});

	it("intentar: entra como el marcador de siempre, recortado, y el problema sigue activo; el modelo lee el intento", async () => {
		const { engine, seen } = scripted();
		const chat = nuevaPractica("a2ui: problema intentar");
		await ok(post(chat.id, { type: "text", text: "go" }), engine);
		await ok(post(chat.id, { type: "a2ui-action", action: intentar("call-p1", "  |G|=p, tomo x≠e  ", "LINEA-DEL-CLIENTE-NO-LA-LEE-EL-MODELO") }), engine);

		const [marcador] = marcadores(chat.id) as Array<LhMessage & { details: Record<string, unknown> }>;
		assert.deepEqual(marcador!.details, { problemCallId: "call-p1", text: "|G|=p, tomo x≠e" });
		assert.equal(activeProblemOf(registro(chat.id))?.toolCallId, "call-p1", "un intento no concluye");
		assert.match(JSON.stringify(seen[1]!.messages), /Your thinking:\\n\|G\|=p, tomo x≠e/);
		const visto = JSON.stringify(seen[1]!.messages.map((m) => m.content));
		assert.equal(visto.includes("LINEA-DEL-CLIENTE"), false);
		assert.equal(visto.includes("createSurface"), false);
	});

	it("intentar con un dibujo: las imágenes viajan con la ocurrencia exacta del problema y quedan en el marcador", async () => {
		const { engine } = scripted();
		const chat = nuevaPractica("a2ui: problema dibujo");
		await ok(post(chat.id, { type: "text", text: "go" }), engine);
		const occurrence = activeProblemOccurrenceOf(registro(chat.id))!;
		await ok(post(chat.id, { type: "a2ui-action", action: intentar("call-p1", ""), images: [DIBUJO], occurrence }), engine);
		const [marcador] = marcadores(chat.id) as Array<LhMessage & { details: Record<string, any> }>;
		assert.equal(marcador!.details.text, "");
		assert.equal(marcador!.details.images.length, 1);
		assert.equal(marcador!.details.images[0].mimeType, "image/png");
	});

	it("rechaza sin escribir nada: vacío, texto no válido, desmesurado, acción u origen desconocidos, otra superficie, imágenes sin ocurrencia u obsoletas", async () => {
		const { engine } = scripted();
		const chat = nuevaPractica("a2ui: problema rechazos");
		await ok(post(chat.id, { type: "text", text: "go" }), engine);
		const occurrence = activeProblemOccurrenceOf(registro(chat.id))!;
		const antes = JSON.stringify(registro(chat.id));
		const malas: Array<Record<string, unknown>> = [
			{ action: intentar("call-p1", "   ") },
			{ action: intentar("call-p1", undefined) },
			{ action: intentar("call-p1", 42) },
			{ action: intentar("call-p1", "x".repeat(4001)) },
			{ action: intentar("call-p1", "  " + "x".repeat(4001) + "  ") },
			{ action: { ...intentar("call-p1", "ok"), name: "otra" } },
			{ action: { ...intentar("call-p1", "ok"), sourceComponentId: "otro" } },
			{ action: intentar("otra-llamada", "ok") },
			{ action: intentar("call-p1", "ok"), images: [DIBUJO] },
			{ action: intentar("call-p1", "ok"), images: [DIBUJO], occurrence: { ...occurrence, messageId: "otro-mensaje" } },
			{ action: intentar("call-p1", "ok"), images: [{ ...DIBUJO, mimeType: "image/svg+xml" }], occurrence },
			{ action: intentar("call-p1", "ok"), occurrence: { ...occurrence, toolCallId: "otra" } },
		];
		for (const input of malas) {
			const res = await turno(post(chat.id, { type: "a2ui-action", ...input }), engine);
			assert.equal(res.status, 400, JSON.stringify(input).slice(0, 120));
		}
		assert.equal(JSON.stringify(registro(chat.id)), antes, "nada se escribe");
		assert.equal(activeProblemOf(registro(chat.id))?.toolCallId, "call-p1");
	});

	it("sin problema activo, un intento es un 400 y no se escribe nada", async () => {
		const { engine } = scripted();
		const chat = nuevaPractica("a2ui: problema sin activo");
		const res = await turno(post(chat.id, { type: "a2ui-action", action: intentar("call-p1", "hola") }), engine);
		assert.equal(res.status, 400);
		assert.equal(registro(chat.id).length, 0);
	});

	it("concluir: el details del resultado lleva la resuelta con los intentos, y recargar la lee igual", async () => {
		const { engine, seen } = scripted();
		const chat = nuevaPractica("a2ui: problema concluir");
		await ok(post(chat.id, { type: "text", text: "go" }), engine);
		const occurrence = activeProblemOccurrenceOf(registro(chat.id))!;
		await ok(post(chat.id, { type: "a2ui-action", action: intentar("call-p1", "primer intento") }), engine);
		await ok(post(chat.id, { type: "a2ui-action", action: intentar("call-p1", "segundo"), images: [DIBUJO], occurrence }), engine);

		assert.equal(activeProblemOf(registro(chat.id)), null, "concluido");
		const resultado = registro(chat.id).find((m) => m.role === "toolResult" && (m as { toolName: string }).toolName === "conclude") as Record<string, any>;
		const resuelta = surfaceOfDetails(resultado.details)!;
		assert.equal(resuelta.createSurface.surfaceId, "call-p1", "el surfaceId es el de la llamada problem");
		const raiz = resuelta.createSurface.components[0] as Record<string, any>;
		assert.equal(raiz.component, "Problema");
		assert.equal(raiz.estado, "resuelta");
		assert.equal(raiz.enunciado, POSE.statement);
		assert.deepEqual(raiz.resultado, { resultado: "solved", intentos: [{ texto: "primer intento" }, { texto: "segundo", imagenes: 1 }] });
		assert.equal(JSON.stringify(resuelta).includes("SOLUCION-SECRETA"), false, "la solución no viaja en la superficie");
		assert.equal(JSON.stringify(resuelta).includes("argumento del orden"), false, "ni el veredicto");

		// El modelo solo lee el contenido del resultado, nunca la superficie.
		assert.equal(JSON.stringify(seen[3]!.messages.map((m) => m.content)).includes("createSurface"), false);

		// Recargar: la resuelta sale de lo guardado, en el sitio de la llamada; los intentos sueltos ya están dentro.
		const resoluciones = resolucionesDeProblemas(registro(chat.id));
		assert.deepEqual(resoluciones.get("call-p1"), resuelta);
		assert.equal(vistaDeProblema("call-p1", null, resoluciones).tipo, "resuelta");

		// La traza de `conclude` sigue siendo cromo: su parte lleva la solución y el veredicto como siempre.
		const parte = projectView(registro(chat.id)).flatMap((m) => m.parts).find((p) => p.type === "tool-conclude") as Record<string, any>;
		assert.equal(parte.reveal, POSE.modelSolution);
		assert.equal(parte.input.verdict, CONCLUDE.verdict);
	});

	it("descartar el problema: la resuelta es «descartado» y conserva los intentos, sin escribir nada", async () => {
		const { engine } = scripted();
		const chat = nuevaPractica("a2ui: problema descartar");
		await ok(post(chat.id, { type: "text", text: "go" }), engine);
		await ok(post(chat.id, { type: "a2ui-action", action: intentar("call-p1", "algo") }), engine);
		const dismissRoute = await import("../app/api/chats/[id]/dismiss/route.ts");
		const res = await dismissRoute.POST(
			new Request("http://test/api/chats/x/dismiss", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ input: { type: "dismiss-problem", problemCallId: "call-p1" } }) }),
			{ params: Promise.resolve({ id: chat.id }) },
		);
		assert.ok(res.status < 300, `dismiss ${res.status}`);
		const resuelta = resolucionesDeProblemas(registro(chat.id)).get("call-p1")!;
		const raiz = resuelta.createSurface.components[0] as Record<string, any>;
		assert.deepEqual(raiz.resultado, { resultado: "dismissed", intentos: [{ texto: "algo" }] });
	});
});
