/**
 * Revisión del ticket 18, con la conversación real `golden-data`: una antigua sin resultado a la que la conversación
 * ya no volvió sale «sin respuesta» (con el criterio del servidor); qué se pinta en el hilo para cada parte; el
 * razonamiento de quien estudia al desplegar la resuelta; y las guardas del adaptador.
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
import { danglingQuestionOf, type LhMessage } from "../src/core/native-messages.ts";
import { idsDePreguntasAbiertas, superficieDeParte, vistaDePregunta } from "../src/core/a2ui/propietarios.ts";
import { preguntaResueltaAntigua } from "../src/core/a2ui/pregunta-antigua.ts";
import { preguntaResuelta, quizQuestionData } from "../src/core/a2ui/pregunta.ts";
import { buildAnswer } from "../src/core/question-core.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const chat = JSON.parse(fs.readFileSync(path.join(HERE, "fixtures", "golden-data", "chats", "chat_mv27rrra_feff23b6.json"), "utf8")) as { messages: LhMessage[] };

type Parte = { type: string; toolCallId: string; state?: string; input?: unknown; output?: unknown };
const partesDe = (messages: LhMessage[]): Parte[] => projectView(messages).flatMap((m) => m.parts as Parte[]).filter((p) => p.type.startsWith("tool-"));
const raiz = (p: Parte) => superficieDeParte(p)!.createSurface.components[0] as Record<string, any>;

function vista(r: Record<string, any>) {
	return {
		modo: r.modo, etiqueta: r.etiqueta, enunciado: r.enunciado, detalles: r.detalles, opciones: r.opciones, multiple: r.multiple,
		estado: r.estado, resultado: r.resultado, seleccion: [], activa: false, enviando: false, plegada: false,
		abrir: () => {}, fijarSeleccion: () => {}, enviar: () => {}, Md: Markdown,
	};
}

/** La conversación real hasta justo antes de que quien estudia respondiera a esa llamada, y un mensaje suyo después: siguió sin responderla. */
function sinResponderYSeguida(tool: string, ordinal = 0) {
	const resultados = chat.messages.flatMap((m, i) => (m.role === "toolResult" && (m as { toolName?: string }).toolName === tool && !(m as { isError?: boolean }).isError ? [i] : []));
	const i = resultados[ordinal]!;
	const user = chat.messages.find((m) => m.role === "user")!;
	const respuesta = chat.messages.find((m) => m.role === "assistant" && m.content.every((b) => b.type === "text"))!;
	// El servidor solo da por pendientes las llamadas del último mensaje del tutor: aquí hay otro después.
	const mensajes = [...chat.messages.slice(0, i), { ...user, id: "u-despues" }, { ...respuesta, id: "a-despues" }] as LhMessage[];
	const parte = partesDe(mensajes).filter((p) => p.type === `tool-${tool}`).at(-1)!;
	return { mensajes, parte };
}

describe("una antigua sin resultado, con la conversación ya seguida", () => {
	for (const tool of ["ask_user_question", "probe", "quiz"]) {
		it(`${tool}: el servidor ya no la da por pendiente y se pinta «sin respuesta», sin campos ni acciones`, () => {
			const { mensajes, parte } = sinResponderYSeguida(tool, tool === "quiz" ? 1 : 0);
			assert.equal(parte.state, "input-available");
			assert.equal(danglingQuestionOf(mensajes), null, "criterio del servidor");
			const abiertas = idsDePreguntasAbiertas(mensajes);
			assert.equal(abiertas.has(parte.toolCallId), false);
			const v = vistaDePregunta(parte, null, abiertas);
			assert.equal(v.tipo, "superficie");
			if (v.tipo !== "superficie") return;
			assert.equal(v.respaldo, false);
			const r = v.mensaje.createSurface.components[0] as Record<string, any>;
			assert.equal(r.estado, "resuelta");
			assert.equal(r.resultado.sinRespuesta, true);
			assert.equal(r.resultado.correctas, undefined, "sin solución");
			const html = renderToStaticMarkup(<PreguntaVista {...vista(r)} />);
			assert.match(html, /sin respuesta/);
			assert.equal(/<textarea|<input|Descartar|Incorrecta|Correcta|elegiste/.test(html), false);
			const detalle = renderToStaticMarkup(<DetalleDePregunta {...vista(r)} />);
			assert.equal(/Incorrecta|Correcta|data-marca/.test(detalle), false);
			assert.ok(crearProcesador(v.mensaje, parte.toolCallId, () => {})?.model.surfacesMap.get(parte.toolCallId));
		});
	}

	it("la misma llamada, sin nada después, sigue siendo la pendiente (y respondible)", () => {
		const i = chat.messages.findIndex((m) => m.role === "toolResult" && (m as { toolName?: string }).toolName === "probe");
		const mensajes = chat.messages.slice(0, i);
		const parte = partesDe(mensajes).filter((p) => p.type === "tool-probe").at(-1)!;
		const v = vistaDePregunta(parte, parte.toolCallId, idsDePreguntasAbiertas(mensajes));
		assert.equal(v.tipo, "superficie");
		assert.equal(v.tipo === "superficie" && v.respaldo, true);
		assert.equal(v.tipo === "superficie" && (v.mensaje.createSurface.components[0] as Record<string, any>).estado, "pendiente");
	});
});

describe("qué se pinta en el hilo para cada parte de pregunta (el cableado de chat.tsx)", () => {
	const roto = { question: "Sin opciones válidas" };
	const abiertas = new Set(["p"]);
	const parte = (tool: string, extra: Partial<Parte>) => ({ type: `tool-${tool}`, toolCallId: "p", ...extra }) as Parte;

	it("una pendiente que no se puede pintar acaba en el respaldo, descartable", () => {
		assert.deepEqual(vistaDePregunta(parte("quiz", { state: "input-available", input: roto }), "p", abiertas), { tipo: "respaldo", descartable: true });
	});
	it("una huérfana que no se puede pintar no queda invisible, pero no se descarta", () => {
		assert.deepEqual(vistaDePregunta(parte("quiz", { state: "input-available", input: roto }), null, new Set()), { tipo: "respaldo", descartable: false });
	});
	it("explain/recall pendientes que no se pueden pintar caen al respaldo, como el resto; un descarte sale con la tarjeta", () => {
		assert.deepEqual(vistaDePregunta(parte("explain", { state: "input-available", input: roto }), "p", abiertas), { tipo: "respaldo", descartable: true });
		assert.deepEqual(vistaDePregunta(parte("recall", { state: "input-available", input: { question: "¿?" } }), null, new Set()), { tipo: "respaldo", descartable: false });
		const descarte = { kind: "quiz", dismissed: true, questionText: "x", answers: [], dontKnow: false };
		assert.deepEqual(vistaDePregunta(parte("quiz", { state: "output-available", input: roto, output: descarte }), null, new Set()), { tipo: "tarjeta" });
	});
});

describe("el razonamiento de quien estudia en la resuelta, al desplegar", () => {
	const input = { question: "¿?", options: [{ label: "a" }, { label: "b" }], correctAnswer: "a" };
	const guardada = { kind: "quiz", questionText: "¿?", options: [{ index: 1, label: "a" }, { index: 2, label: "b" }], dontKnow: false, answers: [{ label: "a", value: "a", index: 1 }], correct: true, answeredAt: "x" };

	it("una antigua real lo lleva en el resultado, y también el de la lectura", () => {
		const quiz = partesDe(chat.messages).find((p) => p.type === "tool-quiz" && (p.output as { correct?: boolean } | undefined)?.correct === false && !(p.output as { dontKnow?: boolean }).dontKnow && (p.output as { thinking?: string }).thinking)!;
		assert.match(raiz(quiz).resultado.razonamiento, /get this one wrong on purpose/);
		const conLectura = preguntaResueltaAntigua("probe", "c", input, { ...guardada, readingThinking: "mientras leía", thinking: "al responder" })!;
		const rl = conLectura.createSurface.components[0] as Record<string, any>;
		assert.equal(rl.resultado.lectura, "mientras leía");
		assert.equal(rl.resultado.razonamiento, "al responder");
	});

	it("una nueva también", () => {
		const answer = buildAnswer(quizQuestionData("c", { ...input, explanation: "e" })!, { values: ["a"], thinking: "porque sí", readingThinking: "leyendo", confidence: 70 }, "quiz");
		const r = preguntaResuelta("quiz", "c", { ...input, explanation: "e" }, answer)!.createSurface.components[0] as Record<string, any>;
		assert.equal(r.resultado.razonamiento, "porque sí");
		assert.equal(r.resultado.lectura, "leyendo");
	});

	it("no sale en la línea plegada, solo al desplegar, primero el de la lectura", () => {
		const resultado = { elegidas: ["a"], correctas: ["a"], correcta: true, noLoSe: false, razonamiento: "porque sí", lectura: "leyendo" };
		const base = { modo: "comprobar", etiqueta: "Comprobación", enunciado: "¿?", opciones: [{ label: "A", value: "a" }], multiple: false, estado: "resuelta", resultado };
		const linea = renderToStaticMarkup(<PreguntaVista {...vista(base)} />);
		assert.equal(linea.includes("porque sí") || linea.includes("leyendo"), false, "ni en el trigger ni en el contenido plegado");
		const detalle = renderToStaticMarkup(<DetalleDePregunta {...vista(base)} />);
		assert.ok(detalle.indexOf("leyendo") > 0 && detalle.indexOf("leyendo") < detalle.indexOf("porque sí"));
		assert.match(detalle, /Tu razonamiento/);
		assert.match(detalle, /Razonamiento mientras lees/);
		const sin = renderToStaticMarkup(<DetalleDePregunta {...vista({ ...base, resultado: { ...resultado, razonamiento: undefined, lectura: undefined } })} />);
		assert.equal(sin.includes("data-razonamiento"), false);
	});
});

describe("guardas del adaptador", () => {
	const input = { question: "¿?", options: [{ label: "a" }, { label: "b" }], correctAnswer: "a" };
	const base = { kind: "quiz", questionText: "¿?", options: [{ index: 1, label: "a" }, { index: 2, label: "b" }], dontKnow: false, answers: [{ label: "a", value: "a", index: 1 }], answeredAt: "x" };

	it("un quiz sin calificación registrada no sale «Incorrecto»", () => {
		assert.equal(preguntaResueltaAntigua("quiz", "c", input, base), undefined);
		assert.ok(preguntaResueltaAntigua("quiz", "c", input, { ...base, dontKnow: true, answers: [] }), "«No lo sé» no necesita calificación");
		assert.ok(preguntaResueltaAntigua("probe", "c", input, base), "un sondeo no se califica");
	});

	it("opciones con índice repetido no dan valores repetidos: la tarjeta de siempre", () => {
		const repetidas = { ...base, correct: true, options: [{ index: 1, label: "a" }, { index: 1, label: "b" }] };
		assert.equal(preguntaResueltaAntigua("quiz", "c", input, repetidas), undefined);
	});
});
