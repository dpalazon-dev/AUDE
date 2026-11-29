import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { enunciadoDeCodigo, PreguntaDeCodigoRetirada } from "../components/artifacts/pregunta-de-codigo-retirada.tsx";

describe("preguntas de código de conversaciones guardadas", () => {
	it("se ven como una línea de traza con el enunciado de la pregunta", () => {
		const html = renderToStaticMarkup(<PreguntaDeCodigoRetirada input={{ question: "Escribe\n una  función suma", language: "python" }} />);
		assert.match(html, /data-testid="pregunta-de-codigo-retirada"/);
		assert.match(html, /Pregunta de código \(ya no disponible\)/);
		assert.match(html, /Escribe una función suma/);
	});

	it("el enunciado de un problema viene en `statement`", () => {
		assert.equal(enunciadoDeCodigo({ statement: "Invierte una lista", mode: "recall" }), "Invierte una lista");
	});

	it("sin enunciado queda solo la línea", () => {
		for (const input of [undefined, null, {}, { question: "  " }, "texto"]) {
			const html = renderToStaticMarkup(<PreguntaDeCodigoRetirada input={input} />);
			assert.match(html, /Pregunta de código \(ya no disponible\)/);
			assert.ok(!html.includes("·"), "sin enunciado no hay separador");
		}
	});
});
