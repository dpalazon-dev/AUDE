/**
 * La Corrección de la autoevaluación en la pantalla de intento (ticket 30), montada sobre linkedom: «Corregir mi
 * valoración» abre en el sitio el mismo formulario de valoración, con la actual como lectura encima, y envía por la
 * misma operación `autoevaluar` de siempre.
 */
import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { PantallaIntentoEstudio } from "../components/estudio/intento.tsx";
import type { LecturaIntento } from "../components/estudio/tipos.ts";

const nada = () => {};
const VALORADO: LecturaIntento = {
	titulo: "Caminos mínimos", sinDefinir: false, registrosSinVigencia: [],
	attempt: {
		id: "a1", unitId: "u1", taskKind: "libre", status: "graded", confidence: 60, cueLevel: 0, answer: "Porque no revisa distancias fijadas.",
		judgments: [{ fidelity: 2, failureType: "precision", rationale: "Le falta el porqué." }],
		grades: [{ fidelity: 1, use: null, failureType: "precision" }],
	},
	prompt: "Explica por qué Dijkstra no admite pesos negativos.", cues: [], reference: "Porque fija distancias definitivas.", rubric: [],
};

let root: Root | null = null;
let restore: (() => void) | null = null;
afterEach(async () => {
	await act(async () => { root?.unmount(); });
	root = null;
	restore?.();
	restore = null;
});

async function montar(intento: LecturaIntento, autoevaluar: (v: unknown) => void) {
	const dom = parseHTML("<html><head></head><body><div id='root'></div></body></html>");
	const globals: Record<string, unknown> = {
		window: dom.window, document: dom.document, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, HTMLFormElement: dom.window.HTMLFormElement,
		IS_REACT_ACT_ENVIRONMENT: true,
	};
	const saved = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
	Object.assign(globalThis, globals);
	restore = () => { for (const [key, d] of saved) { if (d) Object.defineProperty(globalThis, key, d); else Reflect.deleteProperty(globalThis, key); } };
	root = createRoot(dom.document.querySelector("#root")!);
	await act(async () => {
		root!.render(<PantallaIntentoEstudio intento={intento} borrador="" ocupado={false} mensaje={null} error={null}
			acciones={{ escribir: nada, congelar: nada, pista: nada, verReferencia: nada, pedirContraste: nada, abandonar: nada, autoevaluar, discutir: nada, salir: nada }} />);
	});
	const boton = (texto: string) => [...dom.document.querySelectorAll("button")].find(b => b.textContent?.trim() === texto);
	const clic = async (texto: string) => { const b = boton(texto); assert.ok(b, `hay un botón «${texto}»`); await act(async () => { b.click(); }); };
	return { dom, boton, clic, texto: () => dom.document.body.textContent ?? "" };
}

describe("Corrección de la autoevaluación, montada", () => {
	it("abre el formulario en el sitio con la valoración actual como lectura encima y envía por `autoevaluar`", async () => {
		const enviadas: unknown[] = [];
		const p = await montar(VALORADO, v => enviadas.push(v));
		assert.equal(p.dom.document.querySelector("[aria-label='Fidelidad']"), null, "cerrado, no hay formulario");

		await p.clic("Corregir mi valoración");
		assert.ok(p.dom.document.querySelector("[aria-label='Fidelidad']"), "el formulario de valoración se abre en el sitio");
		assert.match(p.texto(), /Valoración actual: Errores importantes · fallo de precisión\./);
		assert.ok(p.texto().indexOf("Valoración actual") < p.texto().indexOf("Comparada con la referencia"), "la actual se lee encima del formulario");
		assert.match(p.texto(), /Lectura del modelo/, "el juicio del modelo sigue como lectura");
		assert.equal(p.boton("Corregir mi valoración"), undefined, "mientras está abierto no se ofrece otra vez");

		await p.clic("Completo");
		assert.deepEqual(enviadas, [{ fidelity: 3, failureType: null }], "el tipo de fallo no viene elegido por nadie");
	});

	it("se puede cancelar sin enviar nada", async () => {
		const enviadas: unknown[] = [];
		const p = await montar(VALORADO, v => enviadas.push(v));
		await p.clic("Corregir mi valoración");
		await p.clic("Cancelar");
		assert.equal(p.dom.document.querySelector("[aria-label='Fidelidad']"), null);
		assert.ok(p.boton("Corregir mi valoración"));
		assert.deepEqual(enviadas, []);
	});

	it("en un caso aplicado pide si se aplicó antes de enviar la Corrección", async () => {
		const enviadas: unknown[] = [];
		const aplicado = { ...VALORADO, attempt: { ...VALORADO.attempt, taskKind: "aplicada" as const, grades: [{ fidelity: 1, use: 0, failureType: null }] } };
		const p = await montar(aplicado, v => enviadas.push(v));
		await p.clic("Corregir mi valoración");
		await p.clic("Completo");
		assert.deepEqual(enviadas, [], "sin uso indicado no se envía");
		assert.match(p.texto(), /Indica primero si lo aplicaste\./);
		await p.clic("Sin pistas");
		await p.clic("Completo");
		assert.deepEqual(enviadas, [{ fidelity: 3, failureType: null, use: 2 }]);
	});
});
