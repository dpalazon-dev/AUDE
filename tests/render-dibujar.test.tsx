/**
 * El botón y el lienzo de «Dibujar» en el compositor y en el dock de práctica (render estático: sin DOM no hay eventos).
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Composer } from "../components/composer.tsx";
import { PracticeDock } from "../components/practice-dock.tsx";
import { ESTADO_INICIAL } from "../components/dibujar/estado.ts";
import type { Dibujo } from "../components/dibujar/use-dibujo.ts";

function dibujo(extra: Partial<Dibujo> = {}): Dibujo {
	return {
		abierto: false, estado: ESTADO_INICIAL, tiene: false, botonRef: { current: null },
		alternar() {}, cerrar() {}, suspender() {}, despachar() {}, instantanea: () => [], descartarSiIgual() {},
		tieneAhora: () => false, exportar: () => { throw new Error("sin dibujo"); },
		...extra,
	};
}
const compositor = (d?: Dibujo) => renderToStaticMarkup(
	<Composer busy={false} value="" onChange={() => {}} onSend={() => {}} onStop={() => {}} canSend {...(d ? { dibujo: d } : {})} />,
);
const dock = (d?: Dibujo) => renderToStaticMarkup(
	<PracticeDock problemCallId="call" input={{ statement: "Resuelve" }} expanded onExpand={() => {}} onSubmit={() => {}} {...(d ? { dibujo: d } : {})} />,
);

describe("«Dibujar»", () => {
	it("el compositor ofrece el botón con nombre accesible, y sin lienzo abierto no pinta el panel", () => {
		const html = compositor(dibujo());
		assert.match(html, /aria-label="Dibujar"/);
		assert.doesNotMatch(html, /data-testid="dibujar-panel"/);
		assert.doesNotMatch(html, /data-testid="dibujo-adjunto"/);
	});

	it("sin dibujo el compositor queda como estaba", () => {
		assert.doesNotMatch(compositor(), /Dibujar/);
	});

	it("con el lienzo abierto: controles de solo icono con nombre, sin texto visible", () => {
		const html = compositor(dibujo({ abierto: true }));
		assert.match(html, /data-testid="dibujar-panel"/);
		for (const nombre of ["Lápiz", "Goma", "Mano", "Deshacer", "Borrar", "Cerrar"]) assert.match(html, new RegExp(`aria-label="${nombre}"`), nombre);
	});

	it("con un dibujo hecho y el lienzo cerrado, un punto avisa de que se adjuntará", () => {
		assert.match(compositor(dibujo({ tiene: true })), /data-testid="dibujo-adjunto"/);
	});

	it("el dock de práctica comparte el mismo botón y lienzo en el campo del razonamiento", () => {
		assert.match(dock(dibujo()), /aria-label="Dibujar"/);
		assert.doesNotMatch(dock(), /Dibujar/);
		assert.match(dock(dibujo({ abierto: true })), /data-testid="dibujar-panel"/);
	});
});
