/**
 * CONVERSACIONES CON CONTEXTO (HarnessAcademico, ADR 0003, ticket 03): una
 * conversación abierta desde una unidad, un pasaje o un intento nace con
 * un mensaje de contexto ANTES del primer mensaje de quien estudia, como el
 * contexto del grafo (tests/graph-context.test.ts). El contexto viaja en
 * la CREACIÓN como ids; Estudio compone el texto y registra la
 * conversación en su espacio y con su unidad.
 *
 * La ruta POST /api/chats se ejercita bajo un LH_DATA_DIR aislado. Estudio
 * es la composición real del servidor (`estudio()`) con el almacén de
 * conversaciones del núcleo: así se comprueba de punta a punta que la
 * conversación queda en el espacio y en la unidad.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, describe, it } from "node:test";

// ── la frontera, ANTES de cualquier import que lea la configuración ─────────
const TMP_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "lh-study-context-"));
process.env.LH_DATA_DIR = TMP_DATA;

const { newStudyContextMessage, toLlmMessages } = await import("../src/core/native-messages.ts");
import type { LhMessage } from "../src/core/native-messages.ts";
const { projectView } = await import("../src/core/view.ts");
const { chatStore } = await import("../src/store/chats.ts");
const { estudio: crearInstancia } = await import("../src/server/estudio.ts");

const instancia = crearInstancia();
const { POST } = await import("../app/api/chats/route.ts");
const { initialPromptOwed } = await import("../components/chat.tsx");
const { StudyContextCard } = await import("../components/estudio/contexto-card.tsx");
const React = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");

after(async () => {
	fs.rmSync(TMP_DATA, { recursive: true, force: true });
});

const estudio = async <T>(operation: string, input?: unknown) => (await instancia.operaciones[operation]!(input)) as T;
const crear = (body: unknown) => POST(new Request("http://test/api/chats", {
	method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
}));
const marcador = (id: string) => {
	const record = chatStore.getChat(id)!;
	assert.equal(record.messages.length, 1, "el contexto es message[0], solo hasta el primer turno");
	return record.messages[0] as unknown as { role: string; customType: string; content: string; details: { tipo: string; titulo: string; unidadId: string | null } };
};

let espacio: { id: string };
let unidad: { id: string };
before(async () => {
	espacio = await estudio("crear-espacio", { name: "Teoría de grafos" });
	unidad = await estudio("crear-unidad", { title: "Caminos mínimos", capability: "Calcular caminos mínimos con Dijkstra", criterion: "Sin mirar" });
	const { answerHash } = await import("../src/estudio/practice/schema.ts");
	const store = (await import("../src/estudio/study/store.ts")).openStudyStore(path.join(TMP_DATA, "estudio", "study"));
	store.saveDocument({
		id: "doc-1", revision: 1, title: "Introduction to Algorithms", path: "C:/clrs.pdf", status: "listo", error: null,
		startedAt: "2026-11-01T10:00:00.000Z", finishedAt: "2026-11-01T10:01:00.000Z", original: { sha256: "a".repeat(64), bytes: 10 },
		doclingSha256: null, estructuraSha256: "b".repeat(64), paginas: 1000, contraste: null, revisar: [], areaId: espacio.id,
	}, null);
	store.saveTask({ id: "t1", revision: 1, unitId: unidad.id, kind: "libre", prompt: "Explica Dijkstra", cues: ["1", "2", "3", "4", "5"], reference: "Relaja en orden de distancia", rubric: ["Orden"], createdAt: "2026-11-10T10:00:00.000Z", model: { provider: "p", id: "m" } }, null);
	store.saveAttempt({
		id: "a1", revision: 1, unitId: unidad.id, taskId: "t1", taskKind: "libre", openedAt: "2026-11-10T10:00:00.000Z", confidence: 70,
		cueLevel: 0, cueLevelAtFreeze: 0, answer: "Explora todos los vecinos", answerHash: answerHash("Explora todos los vecinos"), frozenAt: "2026-11-10T10:05:00.000Z", status: "frozen", contextLabel: "libre",
		judgments: [{ fidelity: 1, failureType: "estructural", rationale: "Falta la cola de prioridad.", judgedAt: "2026-11-10T10:06:00.000Z", model: { provider: "p", id: "m" } }], grades: [],
	}, null);
});

// ── el marcador puro ────────────────────────────────────────────────────────

describe("newStudyContextMessage", () => {
	const m = newStudyContextMessage("[Study context] — unidad", { tipo: "unidad", titulo: "Caminos mínimos", lineas: ["Capacidad: x"], unidadId: "u1" });

	it("lleva el texto del plugin para el modelo y los detalles para la tarjeta", () => {
		assert.equal(m.customType, "study-context");
		assert.equal(m.content, "[Study context] — unidad");
		assert.deepEqual(m.details, { tipo: "unidad", titulo: "Caminos mínimos", lineas: ["Capacidad: x"], unidadId: "u1" });
	});

	it("toLlmMessages lo aplana a un mensaje de usuario", () => {
		const wire = toLlmMessages([m as unknown as LhMessage] as never);
		assert.equal(wire.length, 1);
		assert.equal(wire[0]!.role, "user");
		assert.ok(String((wire[0]!.content as { text?: string }[])[0]!.text).includes("[Study context]"));
	});

	it("projectView: una parte de datos del lado del usuario, nunca una burbuja de texto", () => {
		const view = projectView([m as unknown as LhMessage] as never);
		assert.equal(view.length, 1);
		assert.equal(view[0]!.role, "user");
		const part = view[0]!.parts[0] as { type: string; data: unknown };
		assert.equal(part.type, "data-study-context");
		assert.deepEqual(part.data, m.details);
	});

	it("la tarjeta del chat dice qué contexto lleva, plegada", () => {
		const html = renderToStaticMarkup(React.createElement(StudyContextCard, { data: m.details as never }));
		assert.match(html, /Contexto · Unidad/);
		assert.match(html, /Caminos mínimos/);
		assert.match(html, /aria-expanded="false"/);
		assert.doesNotMatch(html, /Capacidad: x/, "las líneas solo al desplegar");
	});

	it("un registro con solo el contexto aún debe el primer mensaje", () => {
		assert.equal(initialPromptOwed([m as never], "¿por dónde empiezo?"), true);
	});
});

// ── la ruta (el contexto viaja en la creación) ──────────────────────────────

describe("POST /api/chats: studyContext se convierte en message[0]", () => {
	it("unidad: capacidad, criterio y etapa; la conversación queda en el espacio y en la página de la unidad", async () => {
		const res = await crear({ title: "Caminos mínimos", studyContext: { tipo: "unidad", unitId: unidad.id } });
		assert.equal(res.status, 200);
		const { id } = (await res.json()) as { id: string };
		const m = marcador(id);
		assert.equal(m.role, "custom");
		assert.equal(m.customType, "study-context");
		assert.match(m.content, /from the unit «Caminos mínimos»[\s\S]*What he wants to be able to do: Calcular caminos mínimos con Dijkstra[\s\S]*How he will know he can: Sin mirar[\s\S]*Stage: /);
		assert.deepEqual([m.details.tipo, m.details.unidadId], ["unidad", unidad.id]);

		const lista = await estudio<{ id: string; areaId: string | null; links: { id: string }[] }[]>("conversaciones");
		const enLista = lista.find((c) => c.id === id);
		assert.equal(enLista?.areaId, espacio.id);
		assert.ok(enLista?.links.some((l) => l.id === unidad.id));
		const lectura = await estudio<{ conversaciones: { id: string }[] }>("unidad", { id: unidad.id });
		assert.ok(lectura.conversaciones.some((c) => c.id === id));
	});

	it("pasaje: documento, página y cita, vinculada a la unidad desde la que se lee", async () => {
		const res = await crear({ title: "CLRS, p. 658", studyContext: { tipo: "pasaje", documentId: "doc-1", page: 658, quote: "Dijkstra's algorithm maintains a set S", unitId: unidad.id } });
		const { id } = (await res.json()) as { id: string };
		const m = marcador(id);
		assert.equal(m.customType, "study-context");
		assert.match(m.content, /passage of «Introduction to Algorithms», page 658:\n> Dijkstra's algorithm maintains a set S/);
		assert.equal(m.details.unidadId, unidad.id);
		const lectura = await estudio<{ conversaciones: { id: string }[] }>("unidad", { id: unidad.id });
		assert.ok(lectura.conversaciones.some((c) => c.id === id));
	});

	it("intento: respuesta congelada y contraste, vinculada a su unidad", async () => {
		const res = await crear({ title: "Discutir intento", studyContext: { tipo: "intento", attemptId: "a1" } });
		const { id } = (await res.json()) as { id: string };
		const m = marcador(id);
		assert.match(m.content, /His answer, frozen before he saw the contrast:\n> Explora todos los vecinos\nReference:\n> Relaja en orden de distancia/);
		assert.match(m.content, /Model's contrast: fidelity 1\/3, failure estructural\. Falta la cola de prioridad\./);
		assert.equal(m.details.unidadId, unidad.id);
		const lectura = await estudio<{ conversaciones: { id: string }[] }>("unidad", { id: unidad.id });
		assert.ok(lectura.conversaciones.some((c) => c.id === id));
	});

	it("un contexto que Estudio rechaza no deja conversación huérfana", async () => {
		const antes = chatStore.listChats().length;
		const res = await crear({ title: "t", studyContext: { tipo: "unidad", unitId: "no-existe" } });
		assert.equal(res.status, 400);
		assert.match(((await res.json()) as { error: string }).error, /no existe/);
		assert.equal(chatStore.listChats().length, antes);
	});

	it("un studyContext malformado se rechaza antes de crear nada", async () => {
		const antes = chatStore.listChats().length;
		for (const studyContext of ["unidad", ["unidad"], null]) {
			const res = await crear({ title: "t", studyContext });
			assert.equal(res.status, 400);
		}
		assert.equal(chatStore.listChats().length, antes);
	});

	it("sin contexto, un registro vacío como siempre", async () => {
		const res = await crear({ title: "t" });
		const { id } = (await res.json()) as { id: string };
		assert.equal(chatStore.getChat(id)!.messages.length, 0);
	});
});

// ── marcas propias, ticket 05: intención y referencia a la nota ──────────────

describe("la tarjeta con intención", () => {
	const base = { tipo: "pasaje" as const, titulo: "Principia, p. 4", lineas: ["Todo cuerpo persevera"], unidadId: null };
	const pintar = (data: object) => renderToStaticMarkup(React.createElement(StudyContextCard, { data: data as never }));

	it("dice la intención en castellano, sin jerga, sin desplegar", () => {
		assert.match(pintar({ ...base, intencion: "entender" }), /Quieres entender este pasaje\./);
		assert.match(pintar({ ...base, intencion: "contrastar" }), /Quieres contrastar tu explicación con el pasaje\./);
		assert.match(pintar({ ...base, intencion: "contradiccion" }), /Quieres investigar si este pasaje se contradice con otro\./);
	});

	it("avisa de que falta el segundo pasaje con el color de aviso del tema, también plegada", () => {
		const html = pintar({ ...base, intencion: "contradiccion", aviso: "Falta el segundo pasaje de la contradicción. El tutor te ayudará a localizarlo, sin inventarlo." });
		assert.match(html, /role="note"[^>]*text-warning[^>]*>Falta el segundo pasaje de la contradicción/);
		assert.match(html, /aria-expanded="false"/);
	});

	it("sin intención ni aviso es la de siempre", () => {
		const html = pintar(base);
		assert.doesNotMatch(html, /study-context-intencion|study-context-aviso/);
	});
});

describe("POST /api/chats: la referencia a la nota queda en el contexto de la conversación", () => {
	it("intención y nota se guardan en el mensaje de contexto, sobreviven a releer el registro de disco y llegan a la vista", async () => {
		const { openStudyStore } = await import("../src/estudio/study/store.ts");
		const store = openStudyStore(path.join(TMP_DATA, "estudio", "study"));
		store.saveNotebook({
			id: "nb-1", revision: 1, title: "Notas de CLRS", kind: "fuente", unitId: null, documentId: "doc-1", createdAt: "2026-11-20T10:00:00.000Z", updatedAt: "2026-11-20T10:00:00.000Z", areaId: null,
			blocks: [{ id: "n1", kind: "nota", symbol: "?", text: "¿Y si hay aristas negativas?", locator: "p. 658", quote: "Dijkstra's algorithm maintains a set S" }],
		} as never, null);
		const res = await crear({ title: "t", studyContext: { tipo: "pasaje", documentId: "doc-1", page: 658, quote: "Dijkstra's algorithm maintains a set S", intencion: "contradiccion", nota: { notebookId: "nb-1", blockId: "n1" } } });
		assert.equal(res.status, 200);
		const { id } = (await res.json()) as { id: string };
		const m = marcador(id) as unknown as { content: string; details: Record<string, unknown> };
		assert.match(m.content, /His note on this passage, marked «\?» \(open\), says:\n> ¿Y si hay aristas negativas\?/);
		assert.deepEqual(m.details.nota, { notebookId: "nb-1", blockId: "n1" });
		assert.equal(m.details.intencion, "contradiccion");
		assert.match(String(m.details.aviso), /Falta el segundo pasaje/);
		// El registro se lee de disco en cada llamada: lo que ve el ticket 07 al abrir la conversación.
		const otraVez = chatStore.getChat(id)!.messages[0] as unknown as { details: Record<string, unknown> };
		assert.deepEqual(otraVez.details, m.details);
		const view = projectView(chatStore.getChat(id)!.messages as never);
		assert.deepEqual((view[0]!.parts[0] as { data: unknown }).data, m.details);
	});

	it("una nota que no existe no deja conversación huérfana", async () => {
		const antes = chatStore.listChats().length;
		const res = await crear({ title: "t", studyContext: { tipo: "pasaje", documentId: "doc-1", page: 1, quote: "x", intencion: "entender", nota: { notebookId: "nb-1", blockId: "no-existe" } } });
		assert.equal(res.status, 400);
		assert.match(((await res.json()) as { error: string }).error, /La nota no existe/);
		assert.equal(chatStore.listChats().length, antes);
	});
});
