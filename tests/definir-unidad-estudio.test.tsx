/**
 * Las dos salidas del paso «definir» de una unidad (ticket 28), montadas de verdad: el formulario se despliega con
 * «Escribirlo yo» y guarda lo escrito; «Pedir una Propuesta al tutor» avisa a la página. El render estático no ve el estado.
 */
import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import type { Root } from "react-dom/client";
import { parseHTML } from "linkedom";

// React decide al cargarse si el navegador emite `input`: se carga con un DOM que lo hace, como en el navegador.
const bootstrap = parseHTML("<html><body></body></html>");
Object.assign(bootstrap.document, { oninput: null });
const bootstrapGlobals = new Map(["window", "document"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
Object.assign(globalThis, { window: bootstrap.window, document: bootstrap.document });
const { createRoot } = await import("react-dom/client");
const { DefinirUnidad } = await import("../components/estudio/definir.tsx");
for (const [key, descriptor] of bootstrapGlobals) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); }

let root: Root | null = null;
let restore: (() => void) | null = null;

afterEach(async () => {
	await act(async () => { root?.unmount(); });
	root = null;
	restore?.();
	restore = null;
});

async function montar(props: Partial<React.ComponentProps<typeof DefinirUnidad>> = {}) {
	const dom = parseHTML("<html><head></head><body><div id='root'></div></body></html>");
	Object.assign(dom.document, { oninput: null });
	const globals: Record<string, unknown> = {
		window: dom.window, document: dom.document, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element,
		HTMLTextAreaElement: dom.window.HTMLTextAreaElement, HTMLInputElement: dom.window.HTMLInputElement, Event: dom.window.Event, IS_REACT_ACT_ENVIRONMENT: true,
	};
	// linkedom no sincroniza el `value` de un campo con lo que pone React: se guarda aparte (mismo arreglo que dictado-cuaderno-dom).
	const valores = new WeakMap<object, string>();
	Object.defineProperty(dom.window.HTMLTextAreaElement.prototype, "defaultValue", {
		configurable: true,
		get(this: HTMLTextAreaElement) { return this.textContent ?? ""; },
		set(this: HTMLTextAreaElement, v: string) { this.textContent = String(v); },
	});
	Object.defineProperty(dom.window.HTMLTextAreaElement.prototype, "value", {
		configurable: true,
		get(this: HTMLTextAreaElement) { return valores.get(this) ?? this.textContent ?? ""; },
		set(this: HTMLTextAreaElement, v: string) { valores.set(this, String(v)); },
	});
	const saved = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
	Object.assign(globalThis, globals);
	restore = () => { for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); } };
	const llamadas: unknown[] = [];
	root = createRoot(dom.document.querySelector("#root")!);
	await act(async () => {
		root!.render(
			<DefinirUnidad
				capacidad="" criterio="" ocupado={false}
				escribir={(d) => { llamadas.push(["escribir", d]); }} pedirPropuesta={() => { llamadas.push("propuesta"); }}
				{...props}
			/>,
		);
	});
	const boton = (texto: string) => [...dom.document.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent === texto) ?? null;
	const campo = (etiqueta: string) => dom.document.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${etiqueta}"]`);
	const escribir = async (el: HTMLTextAreaElement, texto: string) => {
		await act(async () => {
			// El setter del prototipo, no el de la instancia, que React vigila: así ve el cambio.
			Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, "value")!.set!.call(el, texto);
			el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
		});
	};
	const pulsar = async (texto: string) => { const b = boton(texto); assert.ok(b, `botón «${texto}»`); await act(async () => { b.click(); }); };
	return { dom, llamadas, boton, campo, escribir, pulsar };
}

it("ofrece las dos salidas y el formulario está plegado hasta pulsar «Escribirlo yo»", async () => {
	const m = await montar();
	assert.ok(m.boton("Escribirlo yo"));
	assert.ok(m.boton("Pedir una Propuesta al tutor"));
	assert.equal(m.campo("Qué quieres poder hacer"), null);
	await m.pulsar("Escribirlo yo");
	assert.ok(m.campo("Qué quieres poder hacer"));
	assert.ok(m.campo("Cómo lo comprobarás"));
});

it("guarda la Capacidad y el Criterio escritos, y no deja guardar con uno vacío", async () => {
	const m = await montar();
	await m.pulsar("Escribirlo yo");
	assert.equal(m.boton("Guardar")!.disabled, true, "vacíos, no se guarda");
	await m.escribir(m.campo("Qué quieres poder hacer")!, "Explicar por qué Dijkstra falla con pesos negativos");
	assert.equal(m.boton("Guardar")!.disabled, true, "con solo la Capacidad, tampoco");
	await m.escribir(m.campo("Cómo lo comprobarás")!, "  \n ");
	assert.equal(m.boton("Guardar")!.disabled, true, "los espacios no cuentan");
	await m.escribir(m.campo("Cómo lo comprobarás")!, "Lo explico sin mirar y doy un contraejemplo");
	assert.equal(m.boton("Guardar")!.disabled, false);
	// linkedom no envía el formulario al pulsar su botón: el envío es el evento que oye React.
	await act(async () => { m.dom.document.querySelector("form")!.dispatchEvent(new m.dom.window.Event("submit", { bubbles: true, cancelable: true })); });
	assert.deepEqual(m.llamadas, [["escribir", { capacidad: "Explicar por qué Dijkstra falla con pesos negativos", criterio: "Lo explico sin mirar y doy un contraejemplo" }]]);
});

it("el formulario parte de lo que la unidad ya tenga escrito, para completar lo que falta", async () => {
	const m = await montar({ capacidad: "Explicar Dijkstra" });
	await m.pulsar("Escribirlo yo");
	assert.equal(m.campo("Qué quieres poder hacer")!.value, "Explicar Dijkstra");
	assert.equal(m.campo("Cómo lo comprobarás")!.value, "");
});

it("«Pedir una Propuesta al tutor» avisa a la página sin abrir el formulario", async () => {
	const m = await montar();
	await m.pulsar("Pedir una Propuesta al tutor");
	assert.deepEqual(m.llamadas, ["propuesta"]);
	assert.equal(m.campo("Qué quieres poder hacer"), null);
});

it("mientras hay una operación en curso, las salidas esperan", async () => {
	const m = await montar({ ocupado: true });
	assert.equal(m.boton("Escribirlo yo")!.disabled, true);
	assert.equal(m.boton("Pedir una Propuesta al tutor")!.disabled, true);
});
