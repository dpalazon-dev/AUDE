/**
 * Los pasajes anotados en el lector (marcas propias, ticket 04): los cuatro botones de símbolo del panel, el resaltado de los
 * pasajes que ya tienen nota (abierta, resuelta, sin símbolo), la cita ambigua o perdida, y el panel de la nota al pulsarlos.
 */
import React, { act } from "react";
import "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { LectorEstudio, type AccionesLector } from "../components/estudio/lector.tsx";
import { notaDeFuente, pasajesDePagina, trocear, type PasajeAnotado } from "../components/estudio/pasajes-lector.ts";
import type { Cuaderno } from "../components/estudio/cuadernos.ts";
import type { DetalleDocumento, PaginaDocumento } from "../components/estudio/documentos.ts";

const nada = () => {};
const promesa = () => new Promise<never>(() => {});

const PAGINA: PaginaDocumento = {
	documentId: "d1", title: "Introducción a los algoritmos", page: 41, total: 120,
	blocks: [
		{ clave: "s2", kind: "seccion", heading: "24 Caminos mínimos", text: "24 Caminos mínimosDijkstra relaja cada arista una vez.\n\nCon pesos negativos falla.\n\nBellman-Ford sí admite pesos negativos." },
	],
};
const DETALLE: DetalleDocumento = {
	document: {
		id: "d1", revision: 1, title: "Introducción a los algoritmos", path: "C:/libros/cormen.pdf", status: "listo", error: null,
		startedAt: "2026-11-10T09:00:00.000Z", finishedAt: "2026-11-10T09:05:00.000Z", paginas: 120, contraste: null, revisar: [], areaId: null,
	},
	secciones: [], tablas: [], figuras: [], referencias: [], avisos: [],
};

const pasaje = (blockId: string, cita: string, extra: Partial<PasajeAnotado> = {}): PasajeAnotado =>
	({ notebookId: "f1", blockId, cita, simbolo: null, texto: "", estado: null, resolucion: null, ...extra });
const DUDA = pasaje("b1", "Dijkstra relaja cada arista una vez.", { simbolo: "?", estado: "abierta", texto: "¿Y si hay empates?" });
const RESUELTA = pasaje("b2", "Con pesos negativos falla.", { simbolo: "⚠", estado: "resuelta", texto: "Revisar el caso", resolucion: "Falla solo con ciclos negativos" });
const SIN_SIMBOLO = pasaje("b3", "Bellman-Ford sí admite pesos negativos.");

const acciones: AccionesLector = { cerrar: nada, ir: nada, preguntar: nada, verificar: promesa, capturarHecho: promesa, anotar: promesa, copiar: nada, abrirCuaderno: nada };
const props = (extra: Partial<React.ComponentProps<typeof LectorEstudio>> = {}): React.ComponentProps<typeof LectorEstudio> =>
	({ pagina: PAGINA, detalle: DETALLE, unidad: null, capturas: 0, ocupado: false, error: null, acciones, ...extra });
const pintar = (extra: Partial<React.ComponentProps<typeof LectorEstudio>> = {}) => parseHTML(`<body>${renderToStaticMarkup(<LectorEstudio {...props(extra)} />)}</body>`).document;
const clases = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/);
const marca = (doc: Document, id: string) => [...doc.querySelectorAll(`[data-pasaje="${id}"]`)];

const nota = (id: string, quote: string, locator: string, extra: Record<string, unknown> = {}) =>
	({ id, kind: "nota" as const, symbol: null, text: "", locator, quote, ...extra });
const fuente = (extra: Partial<Cuaderno> = {}): Cuaderno => ({
	id: "f1", revision: 1, title: "Cormen", kind: "fuente", unitId: null, documentId: "d1", blocks: [], createdAt: "2026-11-01T10:00:00.000Z",
	updatedAt: "2026-11-01T10:00:00.000Z", areaId: null, ...extra,
});

describe("qué pasajes se resaltan", () => {
	it("la nota de fuente de la lectura: la de la unidad si se abrió desde una, la de la biblioteca si no; la más reciente", () => {
		const biblioteca = fuente({ id: "fb" }), deUnidad = fuente({ id: "fu", unitId: "u1" }), vieja = fuente({ id: "fv", updatedAt: "2026-10-01T10:00:00.000Z" });
		const otro = fuente({ id: "fo", documentId: "d2" }), libre = fuente({ id: "fl", kind: "libre" });
		const todos = [vieja, biblioteca, deUnidad, otro, libre];
		assert.equal(notaDeFuente(todos, "d1", null)!.id, "fb");
		assert.equal(notaDeFuente(todos, "d1", "u1")!.id, "fu");
		assert.equal(notaDeFuente(todos, "d1", "u2"), null);
		assert.equal(notaDeFuente([], "d1", null), null);
	});

	it("solo las notas con cita que caen en la página, con su símbolo y su estado", () => {
		const c = fuente({ blocks: [
			nota("a", "Una cita", "p. 41", { symbol: "?", text: "duda", estado: "abierta" }),
			nota("b", "Otra", "p. 12"),
			nota("c", "Sin localizador de página", "capítulo 3", { symbol: "X" }),
			nota("d", "", "p. 41", { symbol: "?", text: "sin cita" }),
			nota("e", "Con estado", "p. 41", { symbol: "⚠", estado: "resuelta", resolucion: "Hecho" }),
			nota("f", "Una nota que no es de duda", "p. 41", { symbol: "★", estado: "resuelta" }),
		] });
		assert.deepEqual(pasajesDePagina(c, 41).map(p => [p.blockId, p.simbolo, p.estado, p.resolucion]), [
			["a", "?", "abierta", null], ["c", "X", null, null], ["e", "⚠", "resuelta", "Hecho"], ["f", "★", null, null],
		]);
		assert.deepEqual(pasajesDePagina(null, 41), []);
	});

	it("una cita que cruza párrafos se encuentra; una repetida o perdida no se resalta", () => {
		const parrafos = ["Dijkstra relaja cada arista una vez.", "Con pesos negativos falla.", "Con pesos negativos falla."];
		const cruza = trocear(parrafos, [pasaje("x", "una vez. Con pesos")]);
		assert.deepEqual(cruza.map(p => p.map(t => [t.texto, t.pasaje?.blockId ?? null, t.primero])), [
			[["Dijkstra relaja cada arista ", null, false], ["una vez.", "x", true]],
			[["Con pesos", "x", false], [" negativos falla.", null, false]],
			[["Con pesos negativos falla.", null, false]],
		]);
		const repetida = trocear(parrafos, [pasaje("r", "Con pesos negativos falla.")]);
		assert.ok(repetida.flat().every(t => t.pasaje === null), "dos veces en la página: no se adivina");
		const perdida = trocear(parrafos, [pasaje("p", "Esto no está en la página")]);
		assert.ok(perdida.flat().every(t => t.pasaje === null));
		assert.deepEqual(trocear([], [pasaje("p", "x")]), []);
	});

	it("donde dos citas se pisan manda la última, y cada pasaje lleva su símbolo una sola vez", () => {
		const t = trocear(["Uno dos tres cuatro."], [pasaje("a", "Uno dos tres"), pasaje("b", "dos tres cuatro.")])[0]!;
		assert.deepEqual(t.map(x => [x.texto, x.pasaje?.blockId, x.primero]), [["Uno ", "a", true], ["dos tres", "b", true], [" cuatro.", "b", false]]);
	});
});

describe("el lector con pasajes anotados", () => {
	it("una duda abierta lleva fondo ámbar suave y su símbolo delante; el símbolo no es texto de la página", () => {
		const doc = pintar({ pasajes: [DUDA] });
		const [m] = marca(doc, "b1");
		assert.equal(m!.textContent, "Dijkstra relaja cada arista una vez.");
		assert.equal(m!.getAttribute("data-simbolo"), "?");
		assert.equal(m!.getAttribute("data-estado"), "abierta");
		assert.ok(clases(m!).includes("bg-warning/20"), "la tinta del símbolo, de las variables del tema");
		assert.ok(clases(m!).includes("before:content-[attr(data-simbolo)]"), "el símbolo se pinta delante sin entrar en el texto");
		assert.ok(!clases(m!).includes("underline"));
		assert.equal(m!.getAttribute("role"), "button");
		assert.equal(m!.getAttribute("tabindex"), "0");
	});

	it("X y ★ llevan su tinta y no tienen estado", () => {
		const doc = pintar({ pasajes: [pasaje("e", "Dijkstra relaja cada arista una vez.", { simbolo: "X" }), pasaje("i", "Con pesos negativos falla.", { simbolo: "★" })] });
		assert.ok(clases(marca(doc, "e")[0]!).includes("bg-error/20"));
		assert.ok(clases(marca(doc, "i")[0]!).includes("bg-success/20"));
		for (const id of ["e", "i"]) assert.equal(marca(doc, id)[0]!.getAttribute("data-estado"), null);
	});

	it("una nota resuelta y una sin símbolo solo llevan subrayado punteado, sin fondo ni símbolo", () => {
		const doc = pintar({ pasajes: [RESUELTA, SIN_SIMBOLO] });
		for (const id of ["b2", "b3"]) {
			const [m] = marca(doc, id);
			assert.ok(clases(m!).includes("underline") && clases(m!).includes("decoration-dotted"), `${id} subrayado punteado`);
			assert.ok(!clases(m!).some(c => c.startsWith("bg-") || c.startsWith("before:")), `${id} sin fondo ni símbolo`);
			assert.equal(m!.getAttribute("data-simbolo"), null);
		}
		assert.equal(marca(doc, "b2")[0]!.getAttribute("data-estado"), "resuelta");
	});

	it("una cita ambigua o que no se encuentra no se resalta y no da error", () => {
		const doc = pintar({ pasajes: [pasaje("a", "pesos negativos"), pasaje("p", "Esto no está"), DUDA] });
		assert.equal(marca(doc, "a").length, 0, "«pesos negativos» sale dos veces");
		assert.equal(marca(doc, "p").length, 0);
		assert.equal(marca(doc, "b1").length, 1, "las demás siguen resaltadas");
		assert.equal(doc.querySelector('[role="alert"]'), null);
	});

	it("el texto de la página es el mismo con y sin resaltado", () => {
		const sin = pintar().querySelector("article")!.textContent;
		assert.equal(pintar({ pasajes: [DUDA, RESUELTA, SIN_SIMBOLO] }).querySelector("article")!.textContent, sin);
	});

	it("sin selección no hay panel, aunque haya pasajes resaltados", () => {
		assert.equal(pintar({ pasajes: [DUDA] }).querySelector('[aria-label="Pasaje seleccionado"]'), null);
	});

	it("con un pasaje seleccionado, cuatro botones pequeños de símbolo a la derecha de «Añadir a mis notas»", () => {
		const doc = pintar({ seleccionInicial: "Dijkstra relaja cada arista una vez." });
		const botones = [...doc.querySelectorAll('[aria-label="Pasaje seleccionado"] button')].map(b => b.textContent);
		const i = botones.indexOf("Añadir a mis notas");
		assert.ok(i >= 0);
		assert.deepEqual(botones.slice(i + 1, i + 5), ["?", "⚠", "X", "★"]);
		const simbolos = [...doc.querySelectorAll("[data-anotar-simbolo]")];
		assert.deepEqual(simbolos.map(b => [b.getAttribute("title"), b.getAttribute("aria-label")]), [["Duda", "Duda"], ["Cautela", "Cautela"], ["Error detectado", "Error detectado"], ["Importante", "Importante"]]);
		assert.equal(doc.querySelector('[role="group"][aria-label="Añadir con un símbolo"]')!.querySelectorAll("button").length, 4);
	});
});

/* ---------- Con DOM: pulsar un pasaje, anotar con símbolo ---------- */

let root: Root | null = null;
afterEach(async () => { if (root) { const r = root; root = null; await act(async () => { r.unmount(); }); } });

async function montar(extra: Partial<React.ComponentProps<typeof LectorEstudio>> = {}) {
	const dom = parseHTML("<html><body><div id='root'></div></body></html>");
	Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
	const previo = Object.getOwnPropertyDescriptor(globalThis, "document");
	Object.defineProperty(globalThis, "document", { value: Object.assign(dom.document, { getSelection: () => null }), configurable: true, writable: true });
	root = createRoot(dom.document.querySelector("#root")!);
	await act(async () => { root!.render(<LectorEstudio {...props(extra)} />); });
	const evento = (tipo: string, extra: Record<string, unknown> = {}) =>
		Object.assign(new (dom.window as unknown as { Event: typeof Event }).Event(tipo, { bubbles: true, cancelable: true }), extra);
	return {
		doc: dom.document as Document,
		pulsar: (el: Element) => act(async () => { el.dispatchEvent(evento("click")); }),
		tecla: (el: Element, key: string) => act(async () => { el.dispatchEvent(evento("keydown", { key })); }),
		restaurar: () => { if (previo) Object.defineProperty(globalThis, "document", previo); },
	};
}
const boton = (doc: Document, texto: string) => [...doc.querySelectorAll("button")].find(b => b.textContent === texto);
const panel = (doc: Document) => doc.querySelector('[aria-label="Pasaje seleccionado"]');

describe("pulsar un pasaje resaltado y anotar con símbolo", () => {
	it("pulsar una duda abre el panel con su cita y su nota, en lugar de los botones de anotar, y recuerda sobre qué nota está", async () => {
		const p = await montar({ pasajes: [DUDA, RESUELTA] });
		try {
			await p.pulsar(marca(p.doc, "b1")[0]!);
			const region = panel(p.doc)!;
			assert.equal(region.querySelector("blockquote")!.textContent, DUDA.cita);
			assert.equal(region.getAttribute("data-notebook-id"), "f1");
			assert.equal(region.getAttribute("data-block-id"), "b1");
			const n = region.querySelector("[data-nota-pasaje]")!;
			assert.equal(n.querySelector("[data-simbolo]")!.textContent, "?");
			assert.match(n.textContent ?? "", /¿Y si hay empates\?/);
			assert.equal(n.querySelector("[data-resolucion]"), null, "una nota abierta no tiene resolución");
			assert.ok(boton(p.doc, "Abrir en el cuaderno") && boton(p.doc, "Entender"));
			assert.equal(boton(p.doc, "Añadir a mis notas"), undefined);
			assert.equal(p.doc.querySelectorAll("[data-anotar-simbolo]").length, 0);
		} finally { p.restaurar(); }
	});

	it("una nota resuelta enseña su resolución en un párrafo aparte con la línea de éxito del tema", async () => {
		const p = await montar({ pasajes: [DUDA, RESUELTA] });
		try {
			await p.pulsar(marca(p.doc, "b2")[0]!);
			const r = panel(p.doc)!.querySelector("[data-resolucion]")!;
			assert.equal(r.textContent, "Falla solo con ciclos negativos");
			assert.ok(clases(r).includes("border-success!"));
			assert.equal(panel(p.doc)!.getAttribute("data-block-id"), "b2");
			assert.ok(!/[·:]/.test(panel(p.doc)!.querySelector("[data-nota-pasaje]")!.textContent ?? ""), "sin «·» ni dos puntos de etiqueta");
		} finally { p.restaurar(); }
	});

	it("«Abrir en el cuaderno» abre el cuaderno de la nota", async () => {
		const abiertos: string[] = [];
		const p = await montar({ pasajes: [DUDA], acciones: { ...acciones, abrirCuaderno: id => abiertos.push(id) } });
		try {
			await p.pulsar(marca(p.doc, "b1")[0]!);
			await p.pulsar(boton(p.doc, "Abrir en el cuaderno")!);
			assert.deepEqual(abiertos, ["f1"]);
		} finally { p.restaurar(); }
	});

	it("con el teclado, Intro sobre un pasaje lo abre; Descartar cierra el panel", async () => {
		const p = await montar({ pasajes: [SIN_SIMBOLO] });
		try {
			await p.tecla(marca(p.doc, "b3")[0]!, "Enter");
			assert.equal(panel(p.doc)!.getAttribute("data-block-id"), "b3");
			assert.match(panel(p.doc)!.querySelector("[data-nota-pasaje]")!.textContent ?? "", /Todavía no has escrito nada/);
			await p.pulsar(boton(p.doc, "Descartar")!);
			assert.equal(panel(p.doc), null);
		} finally { p.restaurar(); }
	});

	it("los botones de símbolo anotan el pasaje con su símbolo y «Añadir a mis notas» sin él", async () => {
		const llamadas: unknown[][] = [];
		const p = await montar({ seleccionInicial: "Una selección cualquiera", acciones: { ...acciones, anotar: (...a) => { llamadas.push(a); return Promise.resolve({ id: "f1", title: "Cormen", blockId: "b9" }); } } });
		try {
			for (const simbolo of ["?", "⚠", "X", "★"]) await p.pulsar(p.doc.querySelector(`[data-anotar-simbolo="${simbolo}"]`)!);
			await p.pulsar(boton(p.doc, "Añadir a mis notas")!);
			assert.deepEqual(llamadas, [[41, "Una selección cualquiera", "?"], [41, "Una selección cualquiera", "⚠"], [41, "Una selección cualquiera", "X"], [41, "Una selección cualquiera", "★"], [41, "Una selección cualquiera", undefined]]);
			assert.ok(!(p.doc.body.textContent ?? "").includes("Escribe allí qué significa para ti"));
		} finally { p.restaurar(); }
	});
	it("tras anotar, el panel pasa a la nota recién creada y ya no ofrece anotar la misma cita", async () => {
		const nueva = pasaje("b9", "Una selección cualquiera", { simbolo: "?", estado: "abierta" });
		let anotadas = 0;
		const p = await montar({
			seleccionInicial: nueva.cita, pasajes: [nueva],
			acciones: { ...acciones, anotar: () => { anotadas++; return Promise.resolve({ id: "f1", title: "Cormen", blockId: "b9" }); } },
		});
		try {
			assert.equal(panel(p.doc)!.getAttribute("data-block-id"), null, "antes de anotar no hay nota activa");
			await p.pulsar(p.doc.querySelector('[data-anotar-simbolo="?"]')!);
			assert.equal(panel(p.doc)!.getAttribute("data-notebook-id"), "f1");
			assert.equal(panel(p.doc)!.getAttribute("data-block-id"), "b9");
			assert.ok(panel(p.doc)!.querySelector("[data-nota-pasaje]"));
			assert.ok(boton(p.doc, "Abrir en el cuaderno"));
			assert.equal(boton(p.doc, "Añadir a mis notas"), undefined);
			assert.equal(p.doc.querySelectorAll("[data-anotar-simbolo]").length, 0);
			assert.ok(!(p.doc.body.textContent ?? "").includes("Escribe allí qué significa para ti"), "tras anotar no hay aviso antiguo");
			assert.equal(anotadas, 1);
		} finally { p.restaurar(); }
	});
});

/* ---------- Marcas propias, ticket 05: las tres intenciones ---------- */

describe("las tres intenciones del panel", () => {
	const SELECCION = "Una selección cualquiera";
	const textos = (doc: Document) => [...(panel(doc)?.querySelectorAll("button") ?? [])].map(b => b.textContent);

	it("«Preguntar al tutor» ya no existe; con una selección suelta quedan «Entender» y «Contrastar mi explicación», y no «Investigar la contradicción»", () => {
		const doc = pintar({ seleccionInicial: SELECCION });
		const botones = [...doc.querySelectorAll('[aria-label="Pasaje seleccionado"] button')].map(b => b.textContent);
		assert.ok(!botones.includes("Preguntar al tutor"));
		assert.deepEqual(botones.slice(0, 2), ["Entender", "Contrastar mi explicación"]);
		assert.ok(!botones.includes("Investigar la contradicción"));
	});

	it("«Entender» es el principal (relleno) y las otras dos llevan borde, con colores y tamaños del tema", () => {
		const doc = pintar({ seleccionInicial: SELECCION, pasajes: [] });
		const por = (t: string) => clases([...doc.querySelectorAll("button")].find(b => b.textContent === t)!);
		assert.ok(por("Entender").includes("bg-primary") && !por("Entender").includes("border"));
		assert.ok(por("Contrastar mi explicación").includes("border") && !por("Contrastar mi explicación").includes("bg-primary"));
		assert.ok(por("Entender").includes("h-8") && por("Contrastar mi explicación").includes("h-8"), "mismo tamaño pequeño que los demás botones del panel");
	});

	it("sobre una nota activa aparece «Investigar la contradicción», con borde, también sin pasaje enlazado", async () => {
		const p = await montar({ pasajes: [DUDA] });
		try {
			await p.pulsar(marca(p.doc, "b1")[0]!);
			assert.deepEqual(textos(p.doc).slice(0, 3), ["Entender", "Contrastar mi explicación", "Investigar la contradicción"]);
			assert.ok(clases(boton(p.doc, "Investigar la contradicción")!).includes("border"));
		} finally { p.restaurar(); }
	});

	it("cada botón pasa su intención; con selección suelta sin nota, y con nota activa con su referencia", async () => {
		const llamadas: unknown[][] = [];
		const p = await montar({ seleccionInicial: SELECCION, pasajes: [DUDA], acciones: { ...acciones, preguntar: (...a) => { llamadas.push(a); } } });
		try {
			await p.pulsar(boton(p.doc, "Entender")!);
			await p.pulsar(boton(p.doc, "Contrastar mi explicación")!);
			assert.deepEqual(llamadas, [[41, SELECCION, "entender", undefined], [41, SELECCION, "contrastar", undefined]]);
			llamadas.length = 0;
			await p.pulsar(marca(p.doc, "b1")[0]!);
			const nota = { notebookId: "f1", blockId: "b1" };
			await p.pulsar(boton(p.doc, "Entender")!);
			await p.pulsar(boton(p.doc, "Contrastar mi explicación")!);
			await p.pulsar(boton(p.doc, "Investigar la contradicción")!);
			assert.deepEqual(llamadas, [
				[41, DUDA.cita, "entender", nota], [41, DUDA.cita, "contrastar", nota], [41, DUDA.cita, "contradiccion", nota],
			]);
		} finally { p.restaurar(); }
	});

	it("tras anotar, la nota recién creada es la activa: se ofrece investigar la contradicción y se pasa su referencia", async () => {
		const nueva = pasaje("b9", SELECCION, { simbolo: "?", estado: "abierta" });
		const llamadas: unknown[][] = [];
		const p = await montar({
			seleccionInicial: SELECCION, pasajes: [nueva],
			acciones: { ...acciones, anotar: () => Promise.resolve({ id: "f1", title: "Cormen", blockId: "b9" }), preguntar: (...a) => { llamadas.push(a); } },
		});
		try {
			assert.equal(boton(p.doc, "Investigar la contradicción"), undefined);
			await p.pulsar(p.doc.querySelector('[data-anotar-simbolo="?"]')!);
			await p.pulsar(boton(p.doc, "Investigar la contradicción")!);
			assert.deepEqual(llamadas, [[41, SELECCION, "contradiccion", { notebookId: "f1", blockId: "b9" }]]);
		} finally { p.restaurar(); }
	});
});
