/**
 * Las preguntas guardadas antes de A2UI (ticket 18), con la conversación real del dueño que ya es fixture
 * (`tests/fixtures/golden-data`, verbatim): se leen por la proyección de producción y salen resueltas con `Pregunta`
 * sin tocar el registro; los descartes siguen con la tarjeta; y una antigua sin responder se
 * pinta pendiente y se responde por `a2ui-action`.
 */

import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PreguntaVista, DetalleDePregunta } from "../components/a2ui/pregunta-vista.tsx";
import { Markdown } from "../components/a2ui/markdown.tsx";
import { crearProcesador } from "../components/a2ui/procesador.ts";
import { projectView } from "../src/core/view.ts";
import type { LhMessage } from "../src/core/native-messages.ts";
import { superficieDeParte, despacharAccionA2ui } from "../src/core/a2ui/propietarios.ts";
import { preguntaResueltaAntigua } from "../src/core/a2ui/pregunta-antigua.ts";
import { surfaceOfDetails } from "../src/core/a2ui/protocolo.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const chat = JSON.parse(fs.readFileSync(path.join(HERE, "fixtures", "golden-data", "chats", "chat_mv27rrra_feff23b6.json"), "utf8")) as { messages: LhMessage[] };
const antes = JSON.stringify(chat.messages);

type Parte = { type: string; toolCallId: string; state?: string; input?: unknown; output?: unknown };
const partesDe = (messages: LhMessage[]): Parte[] => projectView(messages).flatMap((m) => m.parts as Parte[]).filter((p) => p.type.startsWith("tool-"));
const partes = partesDe(chat.messages);
const respondida = (tool: string, pista: (output: Record<string, any>) => boolean) =>
	partes.find((p) => p.type === `tool-${tool}` && p.state === "output-available" && pista((p.output ?? {}) as Record<string, any>))!;
const raiz = (p: Parte) => superficieDeParte(p)!.createSurface.components[0] as Record<string, any>;

/** Las propiedades del componente raíz, como las recibe `PreguntaVista` desde el catálogo. */
function vista(r: Record<string, any>) {
	return {
		modo: r.modo, etiqueta: r.etiqueta, enunciado: r.enunciado, detalles: r.detalles, opciones: r.opciones, multiple: r.multiple,
		estado: r.estado, resultado: r.resultado, seleccion: [], activa: false, enviando: false, plegada: false,
		abrir: () => {}, fijarSeleccion: () => {}, enviar: () => {}, Md: Markdown,
	};
}

describe("las respondidas de una conversación real salen resueltas con Pregunta", () => {
	it("la fixture trae las tres herramientas, respondidas sin superficie", () => {
		for (const tool of ["quiz", "probe", "ask_user_question"]) {
			const respondidas = partes.filter((p) => p.type === `tool-${tool}` && p.state === "output-available");
			assert.ok(respondidas.length > 0, tool);
			assert.ok(respondidas.some((p) => surfaceOfDetails(p.output) === undefined), `${tool} sin superficie guardada`);
		}
	});

	it("toda respondida legible cae en una superficie válida del catálogo, con el id de la llamada", () => {
		let leidas = 0;
		for (const p of partes.filter((p) => ["quiz", "probe", "ask_user_question"].includes(p.type.slice(5)) && p.state === "output-available")) {
			const s = superficieDeParte(p);
			if (!s) continue; // un descarte o una entrada rechazada: la tarjeta de siempre
			leidas++;
			assert.equal(s.createSurface.surfaceId, p.toolCallId);
			assert.ok(crearProcesador(s, p.toolCallId, () => {})?.model.surfacesMap.get(p.toolCallId), `${p.toolCallId} valida en el catálogo`);
		}
		assert.ok(leidas >= 5, `se leyeron ${leidas}`);
	});

	it("un quiz fallado: Comprobación incorrecta, con la elegida y la correcta de lo registrado", () => {
		const p = respondida("quiz", (o) => o.correct === false && !o.dontKnow);
		const r = raiz(p);
		assert.equal(r.modo, "comprobar");
		assert.equal(r.etiqueta, "Comprobación");
		assert.equal(r.estado, "resuelta");
		assert.deepEqual(r.resultado.elegidas, ["opcion-4"]);
		assert.deepEqual(r.resultado.correctas, ["opcion-1"]);
		assert.equal(r.resultado.correcta, false);
		assert.match(r.resultado.explicacion, /predict step moves only the unmastered mass/);
		assert.match(r.opciones[0].label, /^A, by \+0\.16 versus B/, "el orden es el que quien estudia vio, no uno recalculado");
		const html = renderToStaticMarkup(<PreguntaVista {...vista(r)} />);
		assert.match(html, /Comprobación/);
		assert.match(html, /Incorrecta/);
	});

	it("una predicción con «No lo sé»: etiqueta de predicción y sin «elegiste»", () => {
		const p = respondida("quiz", (o) => o.dontKnow === true);
		const r = raiz(p);
		assert.equal(r.etiqueta, "Predicción");
		assert.equal(r.resultado.noLoSe, true);
		assert.deepEqual(r.resultado.elegidas, []);
		const html = renderToStaticMarkup(<PreguntaVista {...vista(r)} />);
		assert.match(html, /No lo sabías/);
		assert.equal(html.includes("elegiste"), false);
	});

	it("un sondeo antiguo es neutro: lo elegido, sin veredicto, solución ni explicación", () => {
		const p = respondida("probe", (o) => o.kind === "quiz" && (o.answers?.length ?? 0) > 0);
		const r = raiz(p);
		assert.equal(r.modo, "sondear");
		assert.equal(r.etiqueta, "Sondeo");
		assert.deepEqual(Object.keys(r.resultado).sort(), ["elegidas", "noLoSe"]);
		const html = renderToStaticMarkup(<PreguntaVista {...vista(r)} />) + renderToStaticMarkup(<DetalleDePregunta {...vista(r)} />);
		assert.match(html, /Sondeo/);
		assert.equal(/Correcta|Incorrecta|transition matrix/.test(html), false);
	});

	it("una pregunta antigua de texto libre («Otra…») dice lo escrito, con los detalles de la llamada", () => {
		const p = respondida("ask_user_question", (o) => o.other !== undefined);
		const r = raiz(p);
		assert.equal(r.modo, "preguntar");
		assert.equal(r.etiqueta, "Pregunta");
		assert.equal(r.resultado.otra, "any of these");
		assert.match(r.detalles, /non-graded question/);
		assert.match(renderToStaticMarkup(<PreguntaVista {...vista(r)} />), /any of these/);
	});

	it("un descarte no se adapta: sigue con la tarjeta de siempre; explain/recall tienen su propio adaptador (a2ui-explicacion.test.tsx)", () => {
		const descartada = partes.find((p) => p.type === "tool-quiz" && (p.output as { dismissed?: boolean } | undefined)?.dismissed)!;
		assert.ok(descartada);
		assert.equal(superficieDeParte(descartada), undefined);
		for (const tool of ["explain", "recall"]) {
			const p = partes.find((x) => x.type === `tool-${tool}` && x.state === "output-available")!;
			assert.ok(p, tool);
			assert.equal((raiz(p) as Record<string, any>).component, "Explicacion");
		}
	});

	it("registros ilegibles o que no encajan no se inventan: devuelven undefined", () => {
		const input = { question: "¿?", options: [{ label: "a" }, { label: "b" }], correctAnswer: "a" };
		const valida = { kind: "quiz", questionText: "¿?", options: [{ index: 1, label: "a" }, { index: 2, label: "b" }], dontKnow: false, answers: [{ label: "a", value: "a", index: 1 }], correct: true, answeredAt: "x" };
		assert.ok(preguntaResueltaAntigua("quiz", "c", input, valida));
		assert.equal(preguntaResueltaAntigua("quiz", "c", input, null), undefined);
		assert.equal(preguntaResueltaAntigua("quiz", "c", input, { questionText: "¿?" }), undefined);
		assert.equal(preguntaResueltaAntigua("quiz", "c", input, { ...valida, kind: "ask" }), undefined, "no encaja con la herramienta");
		assert.equal(preguntaResueltaAntigua("quiz", "c", input, { ...valida, answers: [{ label: "z", value: "z", index: 9 }] }), undefined, "una elección que no está en las opciones");
		assert.equal(preguntaResueltaAntigua("quiz", "c", input, { ...valida, answers: [] }), undefined, "sin elegir ni «No lo sé»");
	});

	it("leer no reescribe la transcripción guardada", () => {
		assert.equal(JSON.stringify(chat.messages), antes);
	});
});

describe("una antigua sin responder", () => {
	it("se muestra pendiente y se responde por a2ui-action, con el mismo resultado que una nueva", () => {
		const i = chat.messages.findIndex((m) => m.role === "toolResult" && (m as { toolName?: string }).toolName === "probe");
		const sinResponder = chat.messages.slice(0, i); // la conversación tal como estaba antes de que quien estudia respondiera
		const pendiente = partesDe(sinResponder).filter((p) => p.type === "tool-probe").at(-1)!;
		assert.equal(pendiente.state, "input-available");
		const s = superficieDeParte(pendiente)!;
		const r = s.createSurface.components[0] as Record<string, any>;
		assert.equal(r.estado, "pendiente");
		assert.equal(r.modo, "sondear");
		assert.ok(crearProcesador(s, pendiente.toolCallId, () => {})?.model.surfacesMap.get(pendiente.toolCallId));

		const elegida = r.opciones[2].value as string;
		const despachada = despacharAccionA2ui(sinResponder, {
			name: "responder",
			surfaceId: pendiente.toolCallId,
			sourceComponentId: "root",
			timestamp: "2026-11-29T10:00:00.000Z",
			context: { seleccion: [elegida], noLoSe: false, razonamiento: "", confianza: 70 },
		} as never);
		assert.ok(despachada.type === "answer");
		const { answer } = despachada;
		assert.equal(answer.confidence, 70);
		assert.equal(answer.answers[0]!.value, elegida);
		assert.equal((answer.a2ui as { createSurface: { surfaceId: string } }).createSurface.surfaceId, pendiente.toolCallId);
	});
});
