/**
 * El lector de un texto, un Markdown o un programa (ticket 42): vista continua con las líneas numeradas, índice solo si hay títulos,
 * selección de un pasaje por líneas, salto a «l. 12–18», y la cautela junto a «Cita verificada» cuando la verificación es contra una conversión.
 */
import React, { act } from "react";
import "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { LectorEstudio, type AccionesLector } from "../components/estudio/lector.tsx";
import { rangoDeSeleccion } from "../components/estudio/vista-de-lineas.tsx";
import { rutaDePasaje } from "../components/estudio/estado-nota.tsx";
import { BorradorDeConocimientoVista } from "../components/a2ui/borrador-de-conocimiento-vista.tsx";
import { borradorDeConocimiento } from "../src/core/a2ui/borrador-de-conocimiento.ts";
import {
	CAUTELA_DE_CONVERSION, entradaDeUbicacion, lineaDeCita, lineasDeLocalizador, localizadorDe, localizadorDeLineas, rutaLector,
	type ComprobacionCita, type LineasDocumento,
} from "../components/estudio/documentos.ts";
import type { Pasaje } from "../components/estudio/cuadernos.ts";

const nada = () => {};

const PROGRAMA: LineasDocumento = {
	documentId: "d9", title: "retry", total: 5, indice: [], convertida: false,
	lines: ["def retry(request, attempts=3):", '    """Retry a failed request, doubling the wait each time."""', "    wait = 0.1", "", "    for _ in range(attempts):"],
};
const NOTAS: LineasDocumento = {
	documentId: "d8", title: "Notas", total: 4, convertida: false,
	lines: ["# Grafos", "Un grafo tiene nodos.", "## Caminos mínimos", "Dijkstra relaja cada arista una vez."],
	indice: [{ titulo: "Grafos", nivel: 1, linea: 1 }, { titulo: "Caminos mínimos", nivel: 2, linea: 3 }],
};

const promesa = () => new Promise<never>(() => {});
const acciones: AccionesLector = { cerrar: nada, ir: nada, preguntar: nada, verificar: promesa, capturarHecho: promesa, anotar: promesa, copiar: nada, abrirCuaderno: nada };
const props = (extra: Partial<React.ComponentProps<typeof LectorEstudio>> = {}): React.ComponentProps<typeof LectorEstudio> =>
	({ lineas: PROGRAMA, detalle: null, unidad: null, capturas: 0, ocupado: false, error: null, acciones, ...extra });
const pintar = (extra: Partial<React.ComponentProps<typeof LectorEstudio>> = {}) =>
	parseHTML(`<body>${renderToStaticMarkup(<LectorEstudio {...props(extra)} />)}</body>`).document;
const linea = (doc: Document, n: number) => doc.querySelector(`[data-linea="${n}"]`)!;

describe("la vista continua con las líneas numeradas", () => {
	it("cada línea lleva su número, que no se selecciona, y su texto tal cual; una línea vacía sigue ahí", () => {
		const doc = pintar();
		assert.deepEqual([...doc.querySelectorAll("[data-linea]")].map(l => l.getAttribute("data-linea")), ["1", "2", "3", "4", "5"]);
		const [numero, texto] = [...linea(doc, 3).querySelectorAll("span")];
		assert.equal(numero!.textContent, "3");
		assert.equal(numero!.getAttribute("aria-hidden"), "true");
		assert.ok((numero!.getAttribute("class") ?? "").split(/\s+/).includes("select-none"), "copiar un pasaje no arrastra los números");
		assert.equal(texto!.textContent, "    wait = 0.1");
		assert.ok((texto!.getAttribute("class") ?? "").split(/\s+/).includes("whitespace-pre-wrap"), "los espacios de sangría se conservan");
		assert.equal([...linea(doc, 4).querySelectorAll("span")][1]!.textContent, "", "la línea vacía no se rellena con texto");
	});

	it("un programa o un texto llano no tienen índice; un Markdown lo tiene con sus títulos y su línea", () => {
		assert.equal(pintar().querySelector('nav[aria-label="Índice"]'), null);
		const doc = pintar({ lineas: NOTAS });
		const botones = [...doc.querySelectorAll('nav[aria-label="Índice"] button')];
		assert.deepEqual(botones.map(b => b.textContent), ["Grafos1", "Caminos mínimos3"]);
	});

	it("no hay paginador: se salta a un rango y se dice cuántas líneas tiene el texto", () => {
		const doc = pintar();
		assert.equal(doc.querySelector('[role="group"][aria-label="Páginas"]'), null);
		const grupo = doc.querySelector('[role="group"][aria-label="Líneas"]')!;
		assert.equal(grupo.querySelector("input")!.getAttribute("placeholder"), "l. 12–18");
		assert.match(grupo.textContent ?? "", /5 líneas/);
		assert.equal(doc.querySelector("section")!.getAttribute("data-lineas"), "5");
	});

	it("el rango al que se saltó queda resaltado", () => {
		const doc = pintar({ destacado: { inicio: 2, fin: 3 } });
		assert.deepEqual([...doc.querySelectorAll('[data-destacada="true"]')].map(l => l.getAttribute("data-linea")), ["2", "3"]);
	});

	it("sin una selección sobre líneas no hay panel", () => {
		assert.equal(pintar().querySelector('[aria-label="Pasaje seleccionado"]'), null);
	});
});

describe("qué líneas cubre una selección", () => {
	const doc = pintar().querySelector("[data-vista-lineas]")!.ownerDocument;
	const texto = (n: number) => [...linea(doc, n).querySelectorAll("span")][1]!.firstChild ?? [...linea(doc, n).querySelectorAll("span")][1]!;

	it("de la primera a la última línea tocadas, en el orden del documento", () => {
		assert.deepEqual(rangoDeSeleccion({ startContainer: texto(2), startOffset: 4, endContainer: texto(3), endOffset: 7 }), { inicio: 2, fin: 3 });
		assert.deepEqual(rangoDeSeleccion({ startContainer: texto(2), startOffset: 4, endContainer: texto(2), endOffset: 20 }), { inicio: 2, fin: 2 });
	});

	it("una selección que acaba al principio de una línea posterior no la cuenta (el triple clic)", () => {
		assert.deepEqual(rangoDeSeleccion({ startContainer: texto(1), startOffset: 0, endContainer: texto(2), endOffset: 0 }), { inicio: 1, fin: 1 });
		assert.deepEqual(rangoDeSeleccion({ startContainer: texto(1), startOffset: 0, endContainer: linea(doc, 3), endOffset: 0 }), { inicio: 1, fin: 2 });
	});

	it("fuera de las líneas no hay rango", () => {
		const fuera = parseHTML("<body><p>otra cosa</p></body>").document.querySelector("p")!;
		assert.equal(rangoDeSeleccion({ startContainer: fuera, startOffset: 0, endContainer: texto(2), endOffset: 3 }), null);
	});
});

describe("el localizador «l. 12–18»", () => {
	it("se escribe y se lee como «p. 4»: «l. 12–18», «l. 12» para una sola", () => {
		assert.deepEqual([localizadorDeLineas({ inicio: 12, fin: 18 }), localizadorDeLineas({ inicio: 12, fin: 12 })], ["l. 12–18", "l. 12"]);
		assert.deepEqual([localizadorDe(41), localizadorDe({ inicio: 12, fin: 18 })], ["p. 41", "l. 12–18"]);
	});

	it("se entiende con el guion corto o largo y sin espacio; un rango vacío, al revés o con cero no es un localizador", () => {
		assert.deepEqual(["l. 12–18", "l.12-18", "L. 12 — 18", "l. 12"].map(lineasDeLocalizador), [
			{ inicio: 12, fin: 18 }, { inicio: 12, fin: 18 }, { inicio: 12, fin: 18 }, { inicio: 12, fin: 12 },
		]);
		assert.deepEqual(["p. 4", "l. 18–12", "l. 0", "12-18", ""].map(lineasDeLocalizador), [null, null, null, null, null]);
	});

	it("el lector se abre en un rango por la ruta, y una nota de «l. 12–18» abre el lector del texto en ese rango", () => {
		assert.equal(rutaLector("d9", { lineas: { inicio: 12, fin: 18 } }), "/biblioteca/d9?lineas=12-18");
		const pasaje = (localizador: string): Pasaje => ({ notebookId: "n1", blockId: "b1", documentId: "d9", localizador } as Pasaje);
		assert.equal(rutaDePasaje(pasaje("l. 12–18")), "/biblioteca/d9?lineas=12-18");
		assert.equal(rutaDePasaje(pasaje("p. 12")), "/biblioteca/d9?pagina=12");
		assert.equal(rutaDePasaje(pasaje("cap. 2")), "/cuadernos/n1");
	});

	it("las operaciones de Estudio reciben `page` para una página y `lines` para un rango", () => {
		assert.deepEqual(entradaDeUbicacion(41), { page: 41 });
		assert.deepEqual(entradaDeUbicacion({ inicio: 12, fin: 18 }), { lines: { start: 12, end: 18 } });
	});
});

describe("la cautela junto a «Cita verificada»", () => {
	const cita = (extra: Partial<ComprobacionCita>): ComprobacionCita => ({ estado: "resuelta", motivo: "la cita está en el texto", ...extra });

	it("solo una cita verificada contra una conversión a texto lleva la cautela", () => {
		assert.equal(lineaDeCita(cita({})), "Cita verificada: la cita está en el texto");
		assert.equal(lineaDeCita(cita({ convertida: true })), `Cita verificada: la cita está en el texto (${CAUTELA_DE_CONVERSION})`);
		assert.equal(CAUTELA_DE_CONVERSION, "verificada en la conversión a texto, sin contraste con el original");
	});

	it("una cita rota o no comprobable no dice «verificada» ni lleva la cautela", () => {
		assert.equal(lineaDeCita(cita({ estado: "rota", motivo: "el texto cambió", convertida: true })), "Cita rota: el texto cambió");
		assert.equal(lineaDeCita(cita({ estado: "no_comprobable", motivo: "falta el original" })), "No comprobable: falta el original");
	});
});

/* ---------- Con DOM: seleccionar líneas y actuar sobre el pasaje ---------- */

let root: Root | null = null;
afterEach(async () => { if (root) { const r = root; root = null; await act(async () => { r.unmount(); }); } });

async function montar(extra: Partial<React.ComponentProps<typeof LectorEstudio>> = {}) {
	const dom = parseHTML("<html><body><div id='root'></div></body></html>");
	Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
	const previo = Object.getOwnPropertyDescriptor(globalThis, "document");
	let seleccion: unknown = null;
	// Sin atributo, el tipo de un campo es «text», como en el navegador; React solo vigila los cambios de los de texto.
	// React vigila lo que se escribe con `attachEvent` cuando el documento no sabe de `oninput`.
	Object.assign(dom.window.HTMLElement.prototype, { attachEvent() {}, detachEvent() {} });
	Object.defineProperty(dom.window.HTMLInputElement.prototype, "type", { configurable: true, get(this: HTMLInputElement) { return this.getAttribute("type") ?? "text"; } });
	Object.defineProperty(globalThis, "document", { value: Object.assign(dom.document, { getSelection: () => seleccion }), configurable: true, writable: true });
	root = createRoot(dom.document.querySelector("#root")!);
	await act(async () => { root!.render(<LectorEstudio {...props(extra)} />); });
	const evento = (tipo: string, extra: Record<string, unknown> = {}) =>
		Object.assign(new (dom.window as unknown as { Event: typeof Event }).Event(tipo, { bubbles: true, cancelable: true }), extra);
	const doc = dom.document as Document;
	// Una línea vacía no tiene nodo de texto: el navegador la selecciona por su elemento.
	const texto = (n: number) => [...linea(doc, n).querySelectorAll("span")][1]!.firstChild ?? [...linea(doc, n).querySelectorAll("span")][1]!;
	return {
		doc,
		/** El navegador seleccionó de la línea `desde` a la `hasta` (con su texto) y se soltó el ratón. */
		seleccionar: (desde: number, hasta: number, quote: string) => act(async () => {
			seleccion = {
				isCollapsed: false, anchorNode: texto(desde), rangeCount: 1, toString: () => quote,
				getRangeAt: () => ({ startContainer: texto(desde), startOffset: 0, endContainer: texto(hasta), endOffset: 5 }),
			};
			doc.querySelector("article")!.dispatchEvent(evento("mouseup"));
		}),
		pulsar: (el: Element) => act(async () => { el.dispatchEvent(evento("click")); }),
		escribir: (el: Element, valor: string) => act(async () => {
			// El foco entra en el campo antes de teclear, como en el navegador (React vigila el campo enfocado).
			el.dispatchEvent(evento("focusin"));
			(el as HTMLInputElement).value = valor;
			el.dispatchEvent(evento("keydown", { key: "Enter" }));
		}),
		restaurar: () => { if (previo) Object.defineProperty(globalThis, "document", previo); },
	};
}
const boton = (doc: Document, texto: string) => [...doc.querySelectorAll("button")].find(b => b.textContent === texto);
const panel = (doc: Document) => doc.querySelector('[aria-label="Pasaje seleccionado"]');
const CITA = "doubling the wait each time";

describe("seleccionar un pasaje por líneas", () => {
	it("el panel dice las líneas y recoge la cita; las acciones reciben el rango, no una página", async () => {
		const llamadas: unknown[][] = [];
		const p = await montar({ acciones: {
			...acciones,
			preguntar: (...a) => { llamadas.push(["preguntar", ...a]); },
			anotar: (...a) => { llamadas.push(["anotar", ...a]); return Promise.resolve({ id: "f1", title: "retry", blockId: "b1" }); },
		} });
		try {
			await p.seleccionar(2, 3, CITA);
			assert.equal(panel(p.doc)!.querySelector("[data-lugar]")!.textContent, "l. 2–3");
			assert.equal(panel(p.doc)!.querySelector("blockquote")!.textContent, CITA);
			await p.pulsar(boton(p.doc, "Entender")!);
			await p.pulsar(boton(p.doc, "Añadir a mis notas")!);
			assert.deepEqual(llamadas, [["preguntar", { inicio: 2, fin: 3 }, CITA, "entender", undefined], ["anotar", { inicio: 2, fin: 3 }, CITA, undefined]]);
		} finally { p.restaurar(); }
	});

	it("una sola línea se dice «l. 2»", async () => {
		const p = await montar();
		try {
			await p.seleccionar(2, 2, CITA);
			assert.equal(panel(p.doc)!.querySelector("[data-lugar]")!.textContent, "l. 2");
		} finally { p.restaurar(); }
	});

	it("copiar con referencia cita las líneas", async () => {
		const copiados: string[] = [];
		const p = await montar({ acciones: { ...acciones, copiar: t => copiados.push(t) } });
		try {
			await p.seleccionar(1, 2, CITA);
			await p.pulsar(boton(p.doc, "Copiar con referencia")!);
			assert.deepEqual(copiados, [`«${CITA}» (retry, l. 1–2)`]);
		} finally { p.restaurar(); }
	});

	it("«Guardar como hecho» comprueba la cita en esas líneas y, si es verdadera contra el texto, no lleva cautela", async () => {
		const llamadas: unknown[][] = [];
		const p = await montar({ acciones: {
			...acciones,
			verificar: (...a) => { llamadas.push(a); return Promise.resolve({ estado: "resuelta", motivo: "la cita está en las líneas" }); },
		} });
		try {
			await p.seleccionar(2, 2, CITA);
			await p.pulsar(boton(p.doc, "Guardar como hecho")!);
			assert.deepEqual(llamadas, [[{ inicio: 2, fin: 2 }, CITA]]);
			const estado = p.doc.querySelector('[role="status"]')!;
			assert.equal(estado.textContent, "Cita verificada: la cita está en las líneas");
			assert.ok(p.doc.querySelector('form [name="afirmacion"]'), "una cita verificada se puede capturar");
		} finally { p.restaurar(); }
	});

	it("contra una conversión a texto, «Cita verificada» lleva su cautela al lado", async () => {
		const p = await montar({
			lineas: { ...PROGRAMA, convertida: true },
			acciones: { ...acciones, verificar: () => Promise.resolve({ estado: "resuelta", motivo: "la cita está en las líneas", convertida: true }) },
		});
		try {
			await p.seleccionar(2, 2, CITA);
			await p.pulsar(boton(p.doc, "Guardar como hecho")!);
			assert.equal(p.doc.querySelector('[role="status"]')!.textContent, `Cita verificada: la cita está en las líneas (${CAUTELA_DE_CONVERSION})`);
		} finally { p.restaurar(); }
	});

	it("una cita rota no se puede capturar", async () => {
		const p = await montar({ acciones: { ...acciones, verificar: () => Promise.resolve({ estado: "rota", motivo: "la cita no está en esas líneas" }) } });
		try {
			await p.seleccionar(4, 5, CITA);
			await p.pulsar(boton(p.doc, "Guardar como hecho")!);
			assert.equal(p.doc.querySelector('[role="status"]')!.getAttribute("data-estado"), "rota");
			assert.equal(p.doc.querySelector('form [name="afirmacion"]'), null);
		} finally { p.restaurar(); }
	});
});

describe("saltar a un rango de líneas", () => {
	it("«l. 3–5», «l. 4» y «2-3» saltan", async () => {
		const saltos: unknown[] = [];
		const p = await montar({ lineas: { ...PROGRAMA, total: 20 }, acciones: { ...acciones, ir: u => saltos.push(u) } });
		try {
			const entrada = p.doc.querySelector('input[name="lineas"]')!;
			for (const escrito of ["l. 3–5", "l. 4", "2-3"]) await p.escribir(entrada, escrito);
			assert.deepEqual(saltos, [{ inicio: 3, fin: 5 }, { inicio: 4, fin: 4 }, { inicio: 2, fin: 3 }]);
			assert.equal(p.doc.querySelector('[role="alert"]'), null);
		} finally { p.restaurar(); }
	});

	it("un rango que no es, o que pasa del final, avisa y no salta", async () => {
		const saltos: unknown[] = [];
		const p = await montar({ acciones: { ...acciones, ir: u => saltos.push(u) } });
		try {
			const entrada = p.doc.querySelector('input[name="lineas"]')!;
			await p.escribir(entrada, "l. 4–9");
			assert.match(p.doc.querySelector('[role="alert"]')!.textContent ?? "", /El texto tiene 5 líneas/);
			await p.escribir(entrada, "la tercera");
			assert.match(p.doc.querySelector('[role="alert"]')!.textContent ?? "", /Escribe un rango como «l\. 12–18»/);
			assert.deepEqual(saltos, []);
		} finally { p.restaurar(); }
	});

	it("pulsar un título del índice va a su línea", async () => {
		const saltos: unknown[] = [];
		const p = await montar({ lineas: NOTAS, acciones: { ...acciones, ir: u => saltos.push(u) } });
		try {
			await p.pulsar([...p.doc.querySelectorAll('nav[aria-label="Índice"] button')][1]!);
			assert.deepEqual(saltos, [{ inicio: 3, fin: 3 }]);
		} finally { p.restaurar(); }
	});
});

describe("la tarjeta de confirmar un hecho citado por líneas", () => {
	const hecho = { tipo: "hecho", resumen: "El reintento duplica la espera.", estado: "pendiente" } as const;
	const html = (cita: { texto: string; pagina?: number; lineas?: string; convertida?: true }) =>
		renderToStaticMarkup(<BorradorDeConocimientoVista {...hecho} cita={cita} confirmar={nada} descartar={nada} />);

	it("dice las líneas de la cita en lugar de la página", () => {
		const h = html({ texto: CITA, lineas: "l. 2–3" });
		assert.match(h, /«doubling the wait each time» · l\. 2–3/);
		assert.doesNotMatch(h, /p\. /);
		assert.doesNotMatch(h, new RegExp(CAUTELA_DE_CONVERSION), "contra el texto mismo no hay cautela");
	});

	it("contra una conversión a texto, la cautela va junto a la cita", () => {
		const detalle = parseHTML(`<body>${html({ texto: CITA, lineas: "l. 2–3", convertida: true })}</body>`).document.querySelector("[data-detalle]")!;
		assert.equal(detalle.textContent, `«${CITA}» · l. 2–3 (${CAUTELA_DE_CONVERSION})`);
	});

	it("la plantilla lleva las líneas y la marca de conversión a la superficie; una cita sin ellas no", () => {
		const cita = (d: Parameters<typeof borradorDeConocimiento>[0]) => (borradorDeConocimiento(d).createSurface.components[0] as { cita?: unknown }).cita;
		const base = { id: "b1", ...hecho };
		assert.deepEqual(cita({ ...base, cita: { texto: CITA, lineas: "l. 2–3", convertida: true } }), { texto: CITA, lineas: "l. 2–3", convertida: true });
		assert.deepEqual(cita({ ...base, cita: { texto: CITA, pagina: 7 } }), { texto: CITA, pagina: 7 });
	});
});
