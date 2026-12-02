/**
 * Regresión: «](streamdown:incomplete-link)» visible en la prosa.
 *
 * remend (dentro de Streamdown, modo "streaming", que es el de MessageResponse por defecto, también para texto ya
 * asentado) completa los enlaces a medio escribir añadiendo `](streamdown:incomplete-link)` AL FINAL del texto
 * entero. Con un `[` sin pareja en mitad del mensaje, esa cola no se une a ningún enlace y se pintaba literal.
 * La configuración compartida (streamdownRemend) usa linkMode "text-only": la URL interna nunca llega al render.
 */

import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MessageResponse } from "../components/ai-elements/message.tsx";
import { HostMarkdown } from "../components/host-markdown.tsx";

const INTERNO = /streamdown:incomplete-(link|image)/;

const ENTRADAS: Array<[string, string]> = [
	["enlace sin cerrar al final", "Mira [la guía"],
	["enlace con url sin cerrar", "Mira [la guía](https://ejemplo.org/a"],
	["corchete abierto en mitad, con más párrafos", "Primero [x\n\nSegundo párrafo.\n\nTercero."],
	["corchete abierto en mitad de la misma línea", "Mira [esto y luego sigue el texto largo"],
	["cita [1 sin cerrar entre párrafos", "Según [1 el autor.\n\nOtro párrafo."],
	["cita [1] completa", "Según [1] el autor y [2] otro."],
	["casilla [x] y [ ]", "- [x] hecho\n- [ ] pendiente"],
	["corchete abierto dentro de negrita", "**Ojo [nota** y sigue.\n\nFin."],
	["corchete abierto en lista", "- uno [a\n- dos\n- tres"],
	["corchete abierto en tabla", "| a | b |\n|---|---|\n| [x | y |\n\nTexto."],
	["última fila de tabla con corchete y salto de línea", "| a | b |\n|---|---|\n| [x | y |\n"],
	["bloque $$ abierto con corchete", "$$\n[a"],
	["bloque $$ cerrado y luego corchete abierto", "$$\n[a,b]$$\nluego [c"],
	["encabezado con corchete y salto de línea", "# Título [a\n"],
	["corchetes en math", "Sea $[a,b]$ un intervalo y $[0$ no cierra.\n\nFin."],
	["corchete abierto en código inline", "Usa `lista[0` y sigue.\n\nFin."],
	["corchete abierto en bloque de código", "```\nx = [1, 2\n```\n\nFin."],
	["imagen sin cerrar en mitad", "Texto ![figura\n\nOtro párrafo."],
	["imagen con url sin cerrar", "Mira ![figura](https://ejemplo.org/a.png"],
	["enlace completo seguido de abierto", "[a](https://x.org) y [b\n\nFin."],
];

describe("enlace incompleto de remend nunca visible", () => {
	for (const [nombre, md] of ENTRADAS) {
		it(`streaming (por defecto): ${nombre}`, () => {
			const html = renderToStaticMarkup(<MessageResponse>{md}</MessageResponse>);
			assert.ok(!INTERNO.test(html), html);
		});
		it(`en curso (isAnimating): ${nombre}`, () => {
			const html = renderToStaticMarkup(<MessageResponse isAnimating>{md}</MessageResponse>);
			assert.ok(!INTERNO.test(html), html);
		});
		it(`estático: ${nombre}`, () => {
			const html = renderToStaticMarkup(<MessageResponse mode="static">{md}</MessageResponse>);
			assert.ok(!INTERNO.test(html), html);
		});
		it(`HostMarkdown: ${nombre}`, () => {
			const html = renderToStaticMarkup(<HostMarkdown text={md} />);
			assert.ok(!INTERNO.test(html), html);
		});
	}

	it("el texto del enlace a medias sigue visible", () => {
		const html = renderToStaticMarkup(<MessageResponse isAnimating>{"Mira [la guía"}</MessageResponse>);
		assert.ok(html.includes("la guía"), html);
	});
});
