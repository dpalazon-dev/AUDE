/**
 * `Pregunta` (catálogo `nucleo`, modo comprobar) y su plantilla compartida. `<A2uiSurface>` no se puede renderizar en
 * el servidor (`Missing getServerSnapshot`), así que se renderiza directamente la vista de nuestro componente con
 * `renderToStaticMarkup` (como render-cards.test.tsx). La plantilla es pura y el procesador carga en Node.
 */

import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { DetalleDePregunta, PreguntaVista, type PreguntaVistaProps } from "../components/a2ui/pregunta-vista.tsx";
import { Markdown } from "../components/a2ui/markdown.tsx";
import { crearProcesador } from "../components/a2ui/procesador.ts";
import { PreguntaApi } from "../src/core/a2ui/nucleo.api.ts";
import { preguntaPendiente, preguntaResuelta, quizQuestionData } from "../src/core/a2ui/pregunta.ts";
import { buildAnswer } from "../src/core/question-core.ts";
import type { A2uiActionMessage } from "../src/core/a2ui/protocolo.ts";

const INPUT = {
	question: "What is $\\frac{d}{dx}\\sin x$?",
	options: [{ label: "$\\cos x$" }, { label: "$-\\cos x$" }, { label: "$\\sin x$" }],
	correctAnswer: "$\\cos x$",
	explanation: "The derivative of sine is cosine: PORQUE-CONFIDENCIAL.",
	type: "check",
	nodeId: "n",
};

const noop = () => {};
function vista(over: Partial<PreguntaVistaProps> = {}): PreguntaVistaProps {
	const root = preguntaPendiente("call-1", INPUT)!.createSurface.components[0] as Record<string, any>;
	return {
		etiqueta: root.etiqueta,
		enunciado: root.enunciado,
		opciones: root.opciones,
		multiple: root.multiple,
		estado: "pendiente",
		seleccion: [],
		activa: true,
		enviando: false,
		alternar: noop,
		enviar: noop,
		Md: Markdown,
		...over,
	};
}

function resuelta(elegida: string[], noLoSe = false) {
	const qd = quizQuestionData("call-1", INPUT)!;
	const answer = buildAnswer(qd, { dontKnow: noLoSe, values: elegida }, "quiz");
	const root = preguntaResuelta("call-1", INPUT, answer)!.createSurface.components[0] as Record<string, any>;
	return vista({ estado: "resuelta", resultado: root.resultado });
}

describe("Pregunta pendiente (variante C)", () => {
	const html = renderToStaticMarkup(<PreguntaVista {...vista()} />);

	it("lista numerada sin cajas, con KaTeX por el Markdown del chat", () => {
		assert.match(html, /<ol/);
		assert.equal((html.match(/<li/g) ?? []).length, 3);
		for (const n of ["1", "2", "3"]) assert.match(html, new RegExp(`<kbd[^>]*>${n}</kbd>`));
		assert.match(html, /katex/, "las fórmulas pasan por KaTeX");
		assert.equal(html.includes("$"), false, "nunca LaTeX en crudo con sus delimitadores");
	});

	it("las acciones son enlaces de texto con su tecla visible: Comprobar ⏎ y No lo sé 0", () => {
		assert.match(html, /Comprobar\s*<kbd[^>]*>Enter<\/kbd>/);
		assert.match(html, /No lo sé\s*<kbd[^>]*>0<\/kbd>/);
		assert.match(html, /data-variant="link"/);
		assert.equal(html.includes('data-variant="default"'), false, "ningún botón primario relleno");
	});

	it("Comprobar espera a que haya selección; lo elegido se marca", () => {
		assert.match(html, /<button[^>]*disabled=""[^>]*>Comprobar/);
		const marcada = renderToStaticMarkup(<PreguntaVista {...vista({ seleccion: ["$-\\cos x$"] })} />);
		assert.equal((marcada.match(/aria-pressed="true"/g) ?? []).length, 1);
		assert.doesNotMatch(marcada, /<button[^>]*disabled=""[^>]*>Comprobar/);
	});

	it("la solución nunca está en la pendiente", () => {
		const surface = JSON.stringify(preguntaPendiente("call-1", INPUT));
		assert.equal(surface.includes("PORQUE-CONFIDENCIAL"), false);
		assert.equal(html.includes("PORQUE-CONFIDENCIAL"), false);
		assert.equal(surface.includes("resultado"), false);
		assert.equal(surface.includes("correct"), false);
	});

	it("enviando muestra «Comprobando…» y bloquea; una pregunta inactiva se ve sin acciones ni teclas", () => {
		const enviando = renderToStaticMarkup(<PreguntaVista {...vista({ seleccion: ["$\\cos x$"], enviando: true })} />);
		assert.match(enviando, /Comprobando…/);
		assert.match(enviando, /<button[^>]*disabled=""/);
		const inactiva = renderToStaticMarkup(<PreguntaVista {...vista({ activa: false })} />);
		assert.equal(inactiva.includes("Comprobar"), false);
		assert.equal(inactiva.includes("No lo sé"), false);
	});

	it("no pinta propiedades de estilo del esquema: el esquema solo lleva contenido y acciones", () => {
		const claves = Object.keys(PreguntaApi.schema.shape);
		for (const prohibida of ["color", "size", "variant", "style", "className"]) assert.equal(claves.includes(prohibida), false);
	});
});

describe("Pregunta resuelta", () => {
	it("una línea «Comprobación · Correcta: elegiste «…»», plegada", () => {
		const html = renderToStaticMarkup(<PreguntaVista {...resuelta(["$\\cos x$"])} />);
		assert.match(html, /Comprobación ·/);
		assert.match(html, /Correcta:/);
		assert.match(html, /elegiste/);
		assert.match(html, /data-state="closed"/);
		assert.equal(html.includes("<ol"), false, "plegada: sin lista de opciones");
		assert.doesNotMatch(html, /Comprobar\s*<kbd/);
	});

	it("Incorrecta lleva el veredicto en palabras y en color", () => {
		const html = renderToStaticMarkup(<PreguntaVista {...resuelta(["$\\sin x$"])} />);
		assert.match(html, /Incorrecta:/);
		assert.match(html, /text-error/);
	});

	it("«No lo sé» no dice «elegiste»", () => {
		const html = renderToStaticMarkup(<PreguntaVista {...resuelta([], true)} />);
		assert.match(html, /No lo sabías/);
		assert.equal(html.includes("elegiste"), false);
	});

	it("desplegada muestra ✓/✗ y la explicación; plegada, el detalle no está", () => {
		const v = resuelta(["$-\\cos x$"]);
		assert.equal(renderToStaticMarkup(<PreguntaVista {...v} />).includes("PORQUE-CONFIDENCIAL"), false);
		const detalle = renderToStaticMarkup(<DetalleDePregunta {...v} resultado={v.resultado!} />);
		assert.match(detalle, /PORQUE-CONFIDENCIAL/);
		assert.equal((detalle.match(/data-marca="acierto"/g) ?? []).length, 1, "✓ en la correcta");
		assert.equal((detalle.match(/data-marca="fallo"/g) ?? []).length, 1, "✗ en la elegida que falla");
	});
});

describe("la plantilla compartida", () => {
	it("es determinista: la misma llamada da la misma superficie en servidor y cliente", () => {
		assert.deepEqual(preguntaPendiente("call-1", INPUT), preguntaPendiente("call-1", INPUT));
		assert.equal(preguntaPendiente("call-1", { ...INPUT, correctAnswer: "no-existe" }), undefined, "no se pinta lo que no se puede calificar");
	});

	it("el surfaceId es el id de la llamada y el catálogo es nucleo", () => {
		const s = preguntaPendiente("toolu_abc", INPUT)!;
		assert.equal(s.createSurface.surfaceId, "toolu_abc");
		assert.equal(s.createSurface.catalogId, "harnessacademico.app:nucleo/v1");
		assert.equal(s.version, "1.0");
	});

	it("la pendiente y la resuelta cargan en un MessageProcessor con el catálogo (esquema zod 3 válido)", () => {
		const errores: unknown[] = [];
		const origError = console.error;
		console.error = (...a: unknown[]) => { errores.push(a); };
		try {
			const pendiente = crearProcesador(preguntaPendiente("call-1", INPUT)!, "call-1", noop);
			assert.ok(pendiente.model.surfacesMap.get("call-1"), "la pendiente se carga");
			const qd = quizQuestionData("call-1", INPUT)!;
			const answer = buildAnswer(qd, { values: ["$\\cos x$"] }, "quiz");
			const resueltaMsg = preguntaResuelta("call-1", INPUT, answer)!;
			const procesador = crearProcesador(resueltaMsg, "call-1", noop);
			assert.ok(procesador.model.surfacesMap.get("call-1"), "la resuelta se carga");
		} finally {
			console.error = origError;
		}
		assert.deepEqual(errores, [], "ningún error de validación");
	});
});

describe("el outboundListener", () => {
	it("pasa la acción v1.0 tal cual, sin el catalogId del renderer", async () => {
		const recibidas: A2uiActionMessage[] = [];
		const p = crearProcesador(preguntaPendiente("call-1", INPUT)!, "call-1", (a) => recibidas.push(a));
		const surface = p.model.surfacesMap.get("call-1")!;
		await surface.dispatchAction(
			{ event: { name: "responder", userMessage: "Respondo: «x»", context: { seleccion: ["$\\cos x$"], noLoSe: false } } },
			"root",
		);
		assert.equal(recibidas.length, 1);
		assert.equal(recibidas[0]!.name, "responder");
		assert.equal(recibidas[0]!.surfaceId, "call-1");
		assert.equal(recibidas[0]!.sourceComponentId, "root");
		assert.deepEqual(recibidas[0]!.context, { seleccion: ["$\\cos x$"], noLoSe: false });
		assert.equal(recibidas[0]!.userMessage, "Respondo: «x»");
		assert.equal("catalogId" in recibidas[0]!, false);
	});

	it("contesta con error inmediato a cualquier callAgentFunction: la UI nunca queda pendiente", async () => {
		const p = crearProcesador(preguntaPendiente("call-1", INPUT)!, "call-1", noop);
		const inicio = Date.now();
		await assert.rejects(p.callAgentFunction("call-1", { call: "cualquierFuncion" } as never), /no atiende llamadas/);
		assert.ok(Date.now() - inicio < 1000, "el rechazo es inmediato, no un timeout");
	});
});
