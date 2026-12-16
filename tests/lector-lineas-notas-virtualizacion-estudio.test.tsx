/**
 * El lector de un texto por líneas (ticket 42, lo que quedó): las líneas con nota se ven con fondo y símbolo y abren la nota; y por
 * encima de `UMBRAL_DE_VIRTUALIZACION` líneas solo se pintan las que se ven, sin perder la selección larga ni el salto a un rango.
 * Con DOM de linkedom: sin maquetación, así que el ancestro que se desplaza, las alturas y el desplazamiento se simulan aquí.
 */
import React, { act } from "react";
import "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { LectorEstudio, type AccionesLector } from "../components/estudio/lector.tsx";
import { UMBRAL_DE_VIRTUALIZACION } from "../components/estudio/vista-de-lineas.tsx";
import { clasesDeLinea, pasajeDeCadaLinea, pasajesDeLineas, type PasajeAnotado } from "../components/estudio/pasajes-lector.ts";
import type { Cuaderno } from "../components/estudio/cuadernos.ts";
import type { LineasDocumento } from "../components/estudio/documentos.ts";

const nada = () => {};
const promesa = () => new Promise<never>(() => {});
const acciones: AccionesLector = { cerrar: nada, ir: nada, preguntar: nada, verificar: promesa, capturarHecho: promesa, anotar: promesa, copiar: nada, abrirCuaderno: nada };

const texto = (total: number): LineasDocumento => ({
	documentId: "d1", title: "Texto largo", total, indice: [], convertida: false,
	lines: Array.from({ length: total }, (_, i) => `linea ${i + 1}`),
});
const PEQUENO = texto(5);

const pasaje = (blockId: string, desde: number, hasta: number, extra: Partial<PasajeAnotado> = {}): PasajeAnotado => ({
	notebookId: "n1", blockId, cita: `cita ${blockId}`, simbolo: null, texto: `nota ${blockId}`, estado: null, resolucion: null,
	rango: { inicio: desde, fin: hasta }, ...extra,
});

const props = (extra: Partial<React.ComponentProps<typeof LectorEstudio>> = {}): React.ComponentProps<typeof LectorEstudio> =>
	({ lineas: PEQUENO, detalle: null, unidad: null, capturas: 0, ocupado: false, error: null, acciones, ...extra });
const pintar = (extra: Partial<React.ComponentProps<typeof LectorEstudio>> = {}) =>
	parseHTML(`<body>${renderToStaticMarkup(<LectorEstudio {...props(extra)} />)}</body>`).document;
const linea = (doc: Document, n: number) => doc.querySelector(`[data-linea="${n}"]`);
const clases = (el: Element | null) => (el?.getAttribute("class") ?? "").split(/\s+/);
const filas = (doc: Document) => doc.querySelectorAll("[data-linea]").length;
const numeros = (doc: Document) => [...doc.querySelectorAll("[data-linea]")].map(l => Number(l.getAttribute("data-linea")));

describe("el umbral de la virtualización", () => {
	it("el umbral son 5000 líneas", () => {
		assert.equal(UMBRAL_DE_VIRTUALIZACION, 5000);
	});

	it("con 5000 líneas se pintan todas, sin virtualizar", () => {
		const doc = pintar({ lineas: texto(UMBRAL_DE_VIRTUALIZACION) });
		assert.equal(filas(doc), UMBRAL_DE_VIRTUALIZACION);
		assert.equal(doc.querySelector("[data-virtualizada]"), null);
		assert.equal(linea(doc, UMBRAL_DE_VIRTUALIZACION)?.getAttribute("data-linea"), String(UMBRAL_DE_VIRTUALIZACION));
	});

	it("con 5001 líneas se virtualiza: en el documento hay unas pocas, y las primeras", () => {
		const doc = pintar({ lineas: texto(UMBRAL_DE_VIRTUALIZACION + 1) });
		assert.ok(doc.querySelector("[data-virtualizada]") !== null, "la vista está virtualizada");
		const n = filas(doc);
		assert.ok(n > 0 && n < 200, `filas pintadas: ${n}`);
		assert.equal(numeros(doc)[0], 1);
		assert.equal(linea(doc, UMBRAL_DE_VIRTUALIZACION + 1), null);
	});
});

describe("las líneas con nota", () => {
	const A = pasaje("a", 2, 3, { simbolo: "?", estado: "resuelta" });
	const B = pasaje("b", 3, 4, { simbolo: "★" });
	const C = pasaje("c", 5, 5);
	const simbolos = (doc: Document, n: number) => [...linea(doc, n)!.querySelectorAll("[data-simbolo]")].map(s => s.textContent);

	it("todas las líneas de cada rango anotado llevan fondo, con o sin símbolo y resuelto o no; las demás, no", () => {
		const doc = pintar({ pasajes: [A, B, C] });
		const fondo = (n: number) => clases(linea(doc, n)).filter(c => c.startsWith("bg-")).join(" ");
		assert.equal(fondo(1), "");
		assert.equal(fondo(2), "bg-warning/20");
		assert.equal(fondo(4), "bg-success/20");
		assert.equal(fondo(5), "bg-muted");
		assert.equal(linea(doc, 2)!.getAttribute("data-estado"), "resuelta");
		assert.equal(linea(doc, 1)!.getAttribute("data-pasaje"), null);
	});

	it("el símbolo sale junto al número, solo en la primera línea donde su nota manda", () => {
		const doc = pintar({ pasajes: [A, B, C] });
		assert.deepEqual([1, 2, 3, 4, 5].map(n => simbolos(doc, n)), [[], ["?"], [], ["★"], []]);
		const spans = [...linea(doc, 2)!.querySelectorAll("span")];
		assert.deepEqual(spans.map(s => s.textContent), ["2", "?", "linea 2"], "número, símbolo, texto");
		assert.ok(clases(spans[1]!).includes("select-none"), "copiar no arrastra el símbolo");
	});

	it("donde dos notas se pisan mandan el fondo y el símbolo de la primera", () => {
		const doc = pintar({ pasajes: [A, B, C] });
		assert.equal(linea(doc, 3)!.getAttribute("data-pasaje"), "a");
		assert.ok(clases(linea(doc, 3)).includes("bg-warning/20"));
		assert.ok(!clases(linea(doc, 3)).includes("bg-success/20"));
		// Si la primera nota fuera la otra, mandaría ella en la línea compartida.
		const alReves = pintar({ pasajes: [B, A, C] });
		assert.equal(linea(alReves, 3)!.getAttribute("data-pasaje"), "b");
		assert.deepEqual([2, 3, 4].map(n => simbolos(alReves, n)), [["?"], ["★"], []], "su símbolo sale en la primera línea donde manda");
	});

	it("sin notas en el texto, las líneas siguen con número y texto; con alguna, todas dejan el hueco del símbolo", () => {
		const sin = pintar();
		assert.equal([...linea(sin, 1)!.querySelectorAll("span")].length, 2);
		const fuera = pintar({ pasajes: [pasaje("z", 9, 12)] });
		assert.equal([...linea(fuera, 1)!.querySelectorAll("span")].length, 2, "una nota fuera del texto no cuenta");
		const con = pintar({ pasajes: [C] });
		assert.deepEqual([1, 5].map(n => [...linea(con, n)!.querySelectorAll("span")].length), [3, 3]);
	});

	it("una nota de un rango que pasa del final se recorta al final", () => {
		const mapa = pasajeDeCadaLinea([pasaje("z", 4, 99, { simbolo: "X" })], 5);
		assert.deepEqual([...mapa.keys()], [4, 5]);
		assert.deepEqual([...mapa.values()].map(v => v.primera), [true, false]);
	});

	it("las clases de una línea son el fondo del símbolo, o el neutro", () => {
		assert.deepEqual(["?", "⚠", "X", "★", "I", null].map(s => clasesDeLinea(pasaje("p", 1, 1, { simbolo: s as PasajeAnotado["simbolo"] }))), [
			"bg-warning/20", "bg-warning/20", "bg-error/20", "bg-success/20", "bg-muted", "bg-muted",
		]);
	});

	it("de una nota de fuente salen los pasajes con líneas en el localizador, en su orden; los de página o sin cita no", () => {
		const nota = (id: string, locator: string, quote: string, symbol: string | null = null) => ({ id, kind: "nota", symbol, text: "", locator, quote });
		const cuaderno = { id: "n1", blocks: [nota("b1", "l. 12–18", " una cita ", "?"), nota("b2", "p. 4", "otra"), nota("b3", "l. 3", ""), nota("b4", "l. 7", "tercera")] } as unknown as Cuaderno;
		const pasajes = pasajesDeLineas(cuaderno);
		assert.deepEqual(pasajes.map(p => [p.blockId, p.cita, p.simbolo, p.rango!.inicio, p.rango!.fin]), [["b1", "una cita", "?", 12, 18], ["b4", "tercera", null, 7, 7]]);
		assert.deepEqual(pasajesDeLineas(null), []);
	});
});

/* ---------- Con DOM: pulsar una línea anotada y recorrer un texto virtualizado ---------- */

const ALTURA_PANTALLA = 600;
const ALTURA_FILA = 20;
const MARGEN_DE_LA_LISTA = 100;

let root: Root | null = null;
let alAcabar: (() => void) | null = null;
afterEach(async () => {
	if (root) { const r = root; root = null; await act(async () => { r.unmount(); }); }
	alAcabar?.();
	alAcabar = null;
});

/** Un lector dentro de un contenedor que se desplaza (el del lector real), con alturas y desplazamiento simulados. */
async function montar(extra: Partial<React.ComponentProps<typeof LectorEstudio>> = {}) {
	const dom = parseHTML("<html><body><div id='scroller' data-scroller><div id='root'></div></div></body></html>");
	Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
	const documentoPrevio = Object.getOwnPropertyDescriptor(globalThis, "document");
	const estiloPrevio = globalThis.getComputedStyle;
	let seleccion: unknown = null;
	const ventana = dom.window as unknown as Window & typeof globalThis;
	Object.assign(ventana, { requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame, setTimeout, clearTimeout });
	Object.assign(dom.window.HTMLElement.prototype, { attachEvent() {}, detachEvent() {} });
	Object.defineProperty(dom.window.HTMLInputElement.prototype, "type", { configurable: true, get(this: HTMLInputElement) { return this.getAttribute("type") ?? "text"; } });
	Object.defineProperty(dom.window.HTMLElement.prototype, "offsetHeight", { configurable: true, get(this: HTMLElement) { return this.hasAttribute("data-linea") ? ALTURA_FILA : 0; } });
	const doc = dom.document as Document;
	const scroller = doc.querySelector("#scroller") as HTMLElement;
	let arriba = 0;
	const saltos: number[] = [];
	const evento = (tipo: string, extra: Record<string, unknown> = {}) =>
		Object.assign(new (dom.window as unknown as { Event: typeof Event }).Event(tipo, { bubbles: true, cancelable: true }), extra);
	const emitirScroll = () => { act(() => { scroller.dispatchEvent(evento("scroll")); }); };
	Object.defineProperties(scroller, {
		clientHeight: { value: ALTURA_PANTALLA }, clientWidth: { value: 800 },
		// Lo que mide el contenido: la cabecera y la lista, que es tan alta como dice su estilo.
		scrollHeight: { get: () => MARGEN_DE_LA_LISTA + Number.parseInt((doc.querySelector("[data-virtualizada]") as HTMLElement | null)?.style.height || "0") },
		scrollTop: { get: () => arriba, set: (v: number) => { arriba = v; } },
		scrollTo: { value: (o: { top: number }) => { saltos.push(o.top); arriba = o.top; setTimeout(emitirScroll, 0); } },
	});
	// La lista empieza `MARGEN_DE_LA_LISTA` px por debajo del borde del contenedor (la cabecera del lector), vaya donde vaya el desplazamiento.
	Object.defineProperty(dom.window.Element.prototype, "getBoundingClientRect", {
		configurable: true,
		value(this: Element) { return { top: this.hasAttribute("data-vista-lineas") ? MARGEN_DE_LA_LISTA - arriba : 0, left: 0, width: 0, height: 0, right: 0, bottom: 0 }; },
	});
	globalThis.getComputedStyle = ((el: Element) => ({ animationName: "none", display: "block", overflowY: el.hasAttribute?.("data-scroller") ? "auto" : "visible" })) as typeof getComputedStyle;
	Object.defineProperty(globalThis, "document", { value: Object.assign(dom.document, { getSelection: () => seleccion }), configurable: true, writable: true });
	alAcabar = () => { globalThis.getComputedStyle = estiloPrevio; if (documentoPrevio) Object.defineProperty(globalThis, "document", documentoPrevio); };
	root = createRoot(doc.querySelector("#root")!);
	const pintarLector = (e: Partial<React.ComponentProps<typeof LectorEstudio>>) => act(async () => { root!.render(<LectorEstudio {...props({ ...extra, ...e })} />); });
	await pintarLector({});
	// Deja pasar los avisos de desplazamiento y los fotogramas del virtualizador, que ocurren fuera de `act`, y luego vacía los efectos.
	const espera = async () => { for (let i = 0; i < 4; i++) { await new Promise(r => setTimeout(r, 10)); await act(async () => {}); } };
	const textoDe = (n: number) => { const t = [...linea(doc, n)!.querySelectorAll("span")].at(-1)!; return t.firstChild ?? t; };
	return {
		doc, saltos, pintarLector, espera,
		desplazarA: async (px: number) => { arriba = px; emitirScroll(); await espera(); },
		/** El navegador tiene seleccionado de la línea `desde` a la `hasta` (que han de estar pintadas) y avisa. */
		seleccionar: (desde: number, hasta: number, quote = "cita") => act(async () => {
			const d = textoDe(desde), h = textoDe(hasta);
			seleccion = { isCollapsed: false, anchorNode: d, rangeCount: 1, toString: () => quote, getRangeAt: () => ({ startContainer: d, startOffset: 0, endContainer: h, endOffset: 5 }) };
			doc.dispatchEvent(evento("selectionchange"));
		}),
		soltar: () => act(async () => { doc.querySelector("article")!.dispatchEvent(evento("mouseup")); }),
		deseleccionar: () => act(async () => { seleccion = null; doc.dispatchEvent(evento("selectionchange")); }),
		seleccionSinSoltar: (quote: string) => { seleccion = { isCollapsed: false, anchorNode: null, rangeCount: 0, toString: () => quote }; },
		pulsar: (el: Element) => act(async () => { el.dispatchEvent(evento("click")); }),
		tecla: (el: Element, key: string) => act(async () => { el.dispatchEvent(evento("keydown", { key })); }),
		enfocar: (el: Element) => act(async () => { el.dispatchEvent(evento("focusin")); }),
		desenfocar: (el: Element) => act(async () => { el.dispatchEvent(evento("focusout")); }),
	};
}
const panel = (doc: Document) => doc.querySelector('[aria-label="Pasaje seleccionado"]');

describe("pulsar una línea con nota", () => {
	const A = pasaje("a", 2, 3, { simbolo: "?", texto: "no lo entiendo" });

	it("abre la nota: el panel dice las líneas de la nota, su cita y su texto, sin los botones de anotar", async () => {
		const p = await montar({ pasajes: [A] });
		assert.equal(panel(p.doc), null);
		await p.pulsar(linea(p.doc, 3)!);
		const abierto = panel(p.doc)!;
		assert.equal(abierto.querySelector("[data-lugar]")!.textContent, "l. 2–3");
		assert.equal(abierto.querySelector("blockquote")!.textContent, "cita a");
		assert.equal(abierto.getAttribute("data-block-id"), "a");
		assert.equal(abierto.querySelector("[data-nota-pasaje]")!.textContent, "?no lo entiendo");
		assert.equal([...abierto.querySelectorAll("button")].some(b => b.textContent === "Añadir a mis notas"), false);
	});

	it("una línea sin nota no abre nada", async () => {
		const p = await montar({ pasajes: [A] });
		await p.pulsar(linea(p.doc, 1)!);
		assert.equal(panel(p.doc), null);
	});

	it("con un texto seleccionado no se abre la nota", async () => {
		const p = await montar({ pasajes: [A] });
		p.seleccionSinSoltar("algo");
		await p.pulsar(linea(p.doc, 2)!);
		assert.equal(panel(p.doc), null);
	});
});

describe("el teclado en una línea con nota", () => {
	const A = pasaje("a", 2, 3, { simbolo: "?", texto: "no lo entiendo" });

	it("la primera línea de la nota es un botón focalizable con nombre; las demás líneas y las sin nota, no", () => {
		const doc = pintar({ pasajes: [A] });
		const l2 = linea(doc, 2)!;
		assert.equal(l2.getAttribute("role"), "button");
		assert.equal(l2.getAttribute("tabindex"), "0");
		assert.equal(l2.getAttribute("aria-label"), "Abrir la nota de l. 2–3");
		assert.ok(clases(l2).includes("anillo-foco"));
		for (const n of [1, 3, 4]) {
			assert.equal(linea(doc, n)!.getAttribute("role"), null);
			assert.equal(linea(doc, n)!.getAttribute("tabindex"), null);
		}
	});

	it("la nota de una sola línea también es un botón con su nombre", () => {
		const doc = pintar({ pasajes: [pasaje("s", 4, 4)] });
		assert.equal(linea(doc, 4)!.getAttribute("aria-label"), "Abrir la nota de l. 4");
	});

	it("Intro y Espacio abren la nota, como el clic; otras teclas no", async () => {
		for (const tecla of ["Enter", " "]) {
			const p = await montar({ pasajes: [A] });
			await p.tecla(linea(p.doc, 2)!, "Tab");
			assert.equal(panel(p.doc), null);
			await p.tecla(linea(p.doc, 2)!, tecla);
			assert.equal(panel(p.doc)!.getAttribute("data-block-id"), "a");
			assert.equal(panel(p.doc)!.querySelector("[data-lugar]")!.textContent, "l. 2–3");
			await act(async () => { root!.unmount(); }); root = null;
		}
	});

	it("virtualizado, la línea con el foco sigue pintada aunque salga de la vista, y deja de estarlo al perder el foco", async () => {
		const p = await montar({ lineas: texto(20000), pasajes: [pasaje("a", 4, 6)] });
		await p.enfocar(linea(p.doc, 4)!);
		await p.desplazarA(10000);
		assert.ok(linea(p.doc, 4) !== null, "la línea con el foco se ha desmontado");
		assert.equal(linea(p.doc, 4)!.getAttribute("role"), "button");
		await p.desenfocar(linea(p.doc, 4)!);
		await p.espera();
		assert.equal(linea(p.doc, 4), null);
	});
});

describe("un texto por encima del umbral", () => {
	const TOTAL = 20000;
	const GRANDE = texto(TOTAL);

	it("pinta unas pocas líneas, las de la vista y un margen, y al desplazarse cambian por las de más abajo", async () => {
		const p = await montar({ lineas: GRANDE });
		const inicial = numeros(p.doc);
		assert.equal(inicial[0], 1);
		assert.ok(inicial.length >= 30 && inicial.length < 100, `filas al principio: ${inicial.length}`);
		await p.desplazarA(10000);
		const despues = numeros(p.doc);
		assert.ok(despues.length < 100, `filas tras desplazarse: ${despues.length}`);
		assert.ok(Math.min(...despues) > 300, `la primera pintada: ${Math.min(...despues)}`);
		assert.equal(linea(p.doc, 1), null);
		// La lista mide lo que miden todas las líneas, para que la barra de desplazamiento sea la del texto entero.
		assert.ok(Number.parseInt((p.doc.querySelector("[data-virtualizada]") as HTMLElement).style.height) > TOTAL * ALTURA_FILA * 0.9);
	});

	it("las líneas donde acaba la selección siguen pintadas aunque salgan de la vista, y al soltarla se cita todo el rango", async () => {
		const p = await montar({ lineas: GRANDE });
		await p.seleccionar(3, 5);
		await p.desplazarA(60000);
		assert.deepEqual([3, 5].map(n => linea(p.doc, n) !== null), [true, true], "los extremos de la selección siguen en el documento");
		assert.ok(numeros(p.doc).length < 100);
		const cerca = numeros(p.doc).find(n => n > 2000)!;
		await p.seleccionar(3, cerca);
		await p.desplazarA(0);
		assert.deepEqual([3, cerca].map(n => linea(p.doc, n) !== null), [true, true], "ambos extremos pintados con el principio de la lista a la vista");
		assert.ok(numeros(p.doc).length < 100);
		await p.soltar();
		assert.equal(panel(p.doc)!.querySelector("[data-lugar]")!.textContent, `l. 3–${cerca}`);
	});

	it("sin selección, las líneas fuera de la vista dejan de pintarse", async () => {
		const p = await montar({ lineas: GRANDE });
		await p.seleccionar(3, 5);
		await p.desplazarA(60000);
		assert.ok(linea(p.doc, 3) !== null);
		await p.deseleccionar();
		assert.equal(linea(p.doc, 3), null);
		assert.equal(linea(p.doc, 5), null);
	});

	it("saltar a un rango lleva la vista a su primera línea y la resalta", async () => {
		const p = await montar({ lineas: GRANDE });
		await p.pintarLector({ destacado: { inicio: 15000, fin: 15003 } });
		await p.espera();
		assert.ok(p.saltos.length > 0, "se desplazó el contenedor");
		const aterrizaje = p.saltos.at(-1)!;
		assert.ok(aterrizaje > 14999 * ALTURA_FILA * 0.9 && aterrizaje < 14999 * 23 + 500, `se desplazó a ${aterrizaje}`);
		assert.ok(linea(p.doc, 15000) !== null, "la línea de destino está pintada");
		assert.deepEqual([...p.doc.querySelectorAll('[data-destacada="true"]')].map(l => l.getAttribute("data-linea")).sort(), ["15000", "15001", "15002", "15003"].sort());
		assert.ok(numeros(p.doc).length < 100);
		// Otro salto lleva la vista a otra parte.
		await p.pintarLector({ destacado: { inicio: 40, fin: 40 } });
		await p.espera();
		assert.ok(p.saltos.at(-1)! < 3000, `se desplazó a ${p.saltos.at(-1)}`);
		assert.ok(linea(p.doc, 40) !== null);
	});

	it("las líneas con nota se ven y se pulsan también virtualizadas", async () => {
		const A = pasaje("a", 4, 6, { simbolo: "⚠" });
		const p = await montar({ lineas: GRANDE, pasajes: [A] });
		assert.deepEqual([3, 4, 5, 6, 7].map(n => clases(linea(p.doc, n)).includes("bg-warning/20")), [false, true, true, true, false]);
		assert.deepEqual([4, 5, 6].map(n => [...linea(p.doc, n)!.querySelectorAll("[data-simbolo]")].map(s => s.textContent).join("")), ["⚠", "", ""]);
		await p.pulsar(linea(p.doc, 5)!);
		assert.equal(panel(p.doc)!.querySelector("[data-lugar]")!.textContent, "l. 4–6");
	});
});
