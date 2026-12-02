import assert from "node:assert/strict";
import type { parseHTML } from "linkedom";

/** Lo que el `Select` de Radix pide al navegador y linkedom no trae; se instala sobre los globales ya puestos por el test. Devuelve lo que hay que deshacer. */
export function installSelectDom(dom: ReturnType<typeof parseHTML>) {
	const globals: Record<string, unknown> = {
		HTMLFormElement: dom.window.HTMLFormElement,
		// El constructor de linkedom es ilegal; Radix lo llama con `new` para guardar las opciones mientras la lista está cerrada.
		DocumentFragment: class { constructor() { return dom.document.createDocumentFragment(); } },
		SVGElement: dom.window.SVGElement,
		ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
		DOMRect: class { x = 0; y = 0; width = 0; height = 0; top = 0; left = 0; right = 0; bottom = 0; static fromRect() { return new this(); } toJSON() {} },
	};
	const saved = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
	Object.assign(globalThis, globals);
	// Radix lleva la opción resaltada a la vista al abrir la lista; linkedom no tiene `scrollIntoView`.
	const proto = dom.window.HTMLElement.prototype as { scrollIntoView?: () => void };
	const tenia = Object.getOwnPropertyDescriptor(proto, "scrollIntoView");
	proto.scrollIntoView = () => {};
	// El foco que Radix mueve al abrir y cerrar hace que React consulte la selección; linkedom no la tiene.
	const win = dom.window as unknown as { getSelection?: () => unknown };
	win.getSelection ??= () => ({ anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0 });
	return () => {
		if (tenia) Object.defineProperty(proto, "scrollIntoView", tenia); else Reflect.deleteProperty(proto, "scrollIntoView");
		for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); }
	};
}

type Act = (callback: () => Promise<void> | void) => Promise<void>;

/** linkedom no tiene KeyboardEvent: un evento con las propiedades que leen React y Radix. */
function tecla(el: Element, key: string) {
	const View = el.ownerDocument.defaultView as unknown as { Event: typeof Event };
	return Object.assign(new View.Event("keydown", { bubbles: true, cancelable: true }), { key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false });
}

const opciones = (doc: Document) => [...doc.querySelectorAll<HTMLElement>('[role="option"]')];

/** Abre la lista como lo haría quien usa el teclado (Intro en el disparador). */
export async function abrirSelect(act: Act, disparador: Element) {
	assert.equal(disparador.getAttribute("role"), "combobox", "es un Select de Radix");
	await act(async () => { disparador.dispatchEvent(tecla(disparador, "Enter")); });
	assert.equal(disparador.getAttribute("aria-expanded"), "true", "la lista se abre");
}

/** Las etiquetas de las opciones, en orden; abre la lista y la cierra con Escape. */
export async function opcionesDelSelect(act: Act, disparador: Element) {
	await abrirSelect(act, disparador);
	const textos = opciones(disparador.ownerDocument).map(o => o.textContent);
	await act(async () => { disparador.ownerDocument.dispatchEvent(tecla(disparador, "Escape")); });
	return textos;
}

/** Elige una opción por su etiqueta, como un clic sobre ella en la lista abierta. */
export async function elegirOpcion(act: Act, disparador: Element, etiqueta: string) {
	await abrirSelect(act, disparador);
	const opcion = opciones(disparador.ownerDocument).find(o => o.textContent === etiqueta);
	assert.ok(opcion, `opción «${etiqueta}»`);
	await act(async () => { opcion.click(); });
}
