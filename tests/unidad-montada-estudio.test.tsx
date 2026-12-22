/**
 * La página de unidad montada: lo que solo existe al interactuar (menú «…», partes del ciclo desplegadas, el «+» de
 * cada grupo del panel). Radix solo pinta sus menús abiertos y linkedom no tiene eventos de teclado, así que se pasan
 * con las propiedades que leen React y Radix, como en favoritos-estudio.test.tsx.
 */
import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { installModalDom } from "./modal-dom.ts";
import type { LecturaUnidad } from "../components/estudio/tipos.ts";

// Radix elige sus efectos al importarse: se carga con un DOM, como en el navegador.
const bootstrap = parseHTML("<html><body></body></html>");
const previos = new Map(["window", "document"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
Object.assign(globalThis, { window: bootstrap.window, document: bootstrap.document });
const { PaginaUnidadEstudio } = await import("../components/estudio/unidad.tsx");
for (const [key, descriptor] of previos) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); }

const UNIDAD: LecturaUnidad = {
	id: "u1", revision: 1, titulo: "Error aleatorio", estado: "activa", areaId: null, plan: null, sugerencia: null,
	capacidad: "", criterio: "", tipo: null, practica: null, practicaEfectiva: "recordar",
	etapa: { kind: "nueva", label: "Sin practicar", days: null }, ciclo: { orientar: "hecho", exponer: "vacio", reconstruir: "vacio", mantener: "vacio" },
	volcado: { texto: "Sé algo", fecha: "2026-11-12T09:00:00.000Z", origen: "pagina" },
	fuentes: [], notas: [], preguntas: [], abiertas: [], cuadernos: [], intentos: [], proximoRepaso: null, traza: [], cobertura: [], ayuda: [], conversaciones: [],
	sinDefinir: true, requiere: [], candidatas: [{ id: "u0", titulo: "Medidas", estado: "activa" }], propuestaRequisito: null, paso: null,
};

let root: Root | null = null;
let restaurar: (() => void) | null = null;

afterEach(async () => {
	await act(async () => { root?.unmount(); });
	await new Promise(r => setTimeout(r, 0));
	root = null;
	restaurar?.();
	restaurar = null;
});

async function montar(cambios: Partial<LecturaUnidad> = {}) {
	const dom = parseHTML("<html><head></head><body><div id='root'></div></body></html>");
	const globals: Record<string, unknown> = {
		window: dom.window, document: dom.document, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element,
		SVGElement: dom.window.SVGElement, ShadowRoot: dom.window.ShadowRoot, IS_REACT_ACT_ENVIRONMENT: true,
		ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
		DOMRect: class { x = 0; y = 0; width = 0; height = 0; top = 0; left = 0; right = 0; bottom = 0; static fromRect() { return new this(); } toJSON() {} },
	};
	const saved = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
	Object.assign(globalThis, globals);
	const restaurarModal = installModalDom(dom);
	Object.assign(dom.window, {
		getSelection: () => ({ anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0 }),
		matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
	});
	root = createRoot(dom.document.querySelector("#root")!);
	restaurar = () => {
		restaurarModal();
		for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); }
	};
	const llamadas: string[] = [];
	const anota = (nombre: string) => (...args: unknown[]) => { llamadas.push([nombre, ...args.filter(a => typeof a === "string")].join(" ")); };
	const nada = () => {};
	const acciones = {
		definir: nada, pedirPropuesta: nada, guardarRequisito: anota("requisito"), decidirRequisito: nada, ajustar: nada, confirmar: nada, archivar: nada, moverAEspacio: nada,
		estudiar: nada, discutir: nada, guardarVolcado: nada, paso: nada, nuevoCuaderno: anota("cuaderno"), nuevaNota: anota("nota"), nuevaPregunta: anota("pregunta"),
		generarPreguntas: nada, navegar: anota("navegar"),
	};
	await act(async () => { root!.render(<PaginaUnidadEstudio unidad={{ ...UNIDAD, ...cambios }} ocupado={false} error={null} acciones={acciones} />); });
	const doc = dom.document;
	const pulsar = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); };
	const boton = (texto: string) => [...doc.querySelectorAll("button")].find(b => b.textContent === texto)!;
	const abrirMenu = async () => {
		const tecla = Object.assign(new dom.window.Event("keydown", { bubbles: true, cancelable: true }), { key: "Enter", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false });
		await act(async () => { doc.querySelector('[aria-label="Más acciones de la unidad"]')!.dispatchEvent(tecla); });
		await act(async () => { await new Promise(r => setTimeout(r, 0)); });
		return [...doc.querySelectorAll('[role="menuitem"]')];
	};
	return { doc, llamadas, pulsar, boton, abrirMenu };
}

describe("el menú «…» de la unidad", () => {
	it("reúne Conocimiento, tipo, práctica, el requisito y archivar; «Añadir requisito…» abre su selector", async () => {
		const m = await montar();
		assert.equal(m.doc.querySelector('[data-testid="requisito"]'), null);
		const opciones = await m.abrirMenu();
		assert.deepEqual(opciones.map(o => o.textContent), ["Ver en Conocimiento", "Tipo de conocimiento", "Forma de practicar", "Añadir requisito…", "Archivar la unidad…"]);
		await m.pulsar(opciones[3]!);
		assert.ok(m.doc.querySelector('[data-testid="requisito"] select'), "el selector aparece al pedirlo");
	});

	it("archivada, sigue ofreciendo verla en Conocimiento y nada que la cambie", async () => {
		const m = await montar({ estado: "archivada" });
		const opciones = await m.abrirMenu();
		assert.deepEqual(opciones.map(o => o.textContent), ["Ver en Conocimiento"]);
		await m.pulsar(opciones[0]!);
		assert.deepEqual(m.llamadas, ["navegar /conocimiento?unidad=u1"]);
	});
});

describe("las partes del ciclo", () => {
	it("«Ver otras partes de la unidad» despliega las cuatro, sin números; elegir una la enseña sola", async () => {
		const m = await montar();
		assert.equal(m.doc.querySelectorAll('[role="tab"]').length, 0);
		await m.pulsar(m.boton("Ver otras partes de la unidad"));
		const pestanas = [...m.doc.querySelectorAll('[role="tab"]')];
		assert.deepEqual(pestanas.map(p => p.getAttribute("data-grupo")), ["orientar", "exponer", "reconstruir", "mantener"]);
		assert.doesNotMatch(pestanas.map(p => p.textContent).join(), /\d/);
		await m.pulsar(pestanas[3]!);
		assert.equal(m.doc.querySelectorAll('[role="tab"]').length, 0);
		assert.match(m.doc.querySelector("[data-ciclo-plegado] h2")!.textContent!, /^Mantener y usar/);
	});
});

describe("el panel de contexto", () => {
	it("el «+» de cada grupo añade lo suyo", async () => {
		const m = await montar();
		for (const accion of ["Vincular fuente", "Nuevo cuaderno", "Nueva nota", "Nueva pregunta"]) await m.pulsar(m.doc.querySelector(`[aria-label="${accion}"]`)!);
		assert.deepEqual(m.llamadas, ["navegar /biblioteca", "cuaderno", "nota", "pregunta"]);
	});
});
