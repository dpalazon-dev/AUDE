import { parseHTML } from "linkedom";

/** Un documento linkedom como globales del navegador. Se importa el primero: `next/dynamic` decide si está en el servidor
 *  (`typeof window`) cuando se carga su módulo, y los imports se evalúan antes que el cuerpo del test. */
const dom = parseHTML("<html><body></body></html>");
Object.assign(globalThis, { window: dom.window, document: dom.document, Element: dom.window.Element, HTMLElement: dom.window.HTMLElement, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent });

export const { window, document } = dom;

// Lo que usan los componentes de Radix (presencia de un desplegable) y linkedom no trae.
Object.assign(globalThis, {
	requestAnimationFrame: (cb: (t: number) => void) => setTimeout(() => cb(Date.now()), 0),
	cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
	getComputedStyle: () => ({ animationName: "none", display: "block" }),
});

// linkedom no implementa el reproductor de <video>; se le presta lo mínimo que tiene en el navegador (sin efecto).
const protoVideo = Object.getPrototypeOf(document.createElement("video")) as { pause?: () => void; load?: () => void };
protoVideo.pause ??= () => {};
protoVideo.load ??= () => {};
