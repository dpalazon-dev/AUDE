/**
 * El editor conectado de Cuadernos montado sobre linkedom, con un servidor de mentira detrás de `fetch`: lo que pasa cuando
 * el guardado, el margen y quien estudia escriben a la vez (las carreras de revisión del 12b), y el teclado de la página (pegado,
 * salida de las tarjetas, menú `/`).
 *
 * Cada párrafo y cada campo es un editor de TipTap (ProseMirror) y linkedom no tiene teclado ni selección reales
 * (`helpers/prosemirror-dom.ts` pone lo mínimo para que monte). Aquí se escribe cambiando el contenido del editor (que es lo que
 * llega a `onUpdate` cuando quien estudia teclea), se mueve el cursor con su selección y las teclas se mandan al manejador de teclas del
 * editor, que es por donde entran en el navegador. Lo que de verdad depende del navegador (input rules al teclear, pintado, caret,
 * última línea con `endOfTextblock`) se comprobó a mano en el navegador.
 */
import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
// Primero: `next/dynamic` (el renderer de las ofertas del margen) decide si está en el servidor al cargar su módulo.
import "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { EditorCuaderno } from "../components/estudio/editor-cuadernos.tsx";
import { pasajesDe, type Cuaderno } from "../components/estudio/cuadernos.ts";
import { paginaDeLocalizador, rutaDePasaje } from "../components/estudio/estado-nota.tsx";
import { TextSelection, Selection } from "@tiptap/pm/state";
import { posDeOffset, serializarMd } from "../components/estudio/editor-cuaderno-nucleo.ts";
import { createSuperficies } from "../src/estudio/superficies.ts";
import type { StudyStore } from "../src/estudio/study/store.ts";
import { editorDe, instalarProseMirror, pulsar as pulsarEditor } from "./helpers/prosemirror-dom.ts";

const T = "2026-11-17T10:00:00.000Z";
const NL = String.fromCharCode(10);
const espera = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

type Operacion = (input: Record<string, unknown>, s: Servidor) => unknown | Promise<unknown>;
interface Servidor { nb: Cuaderno; llamadas: { op: string; input: Record<string, unknown> }[]; ops: Record<string, Operacion>; defecto: Record<string, Operacion> }

/** Un servidor con las operaciones de Estudio que usa el editor; `ops` sustituye o añade las que cada prueba necesite. */
function servidor(nb: Cuaderno, ops: Record<string, Operacion> = {}): Servidor {
	const s: Servidor = {
		nb, llamadas: [], defecto: {},
		ops: {
			cuadernos: () => [s.nb],
			estado: () => ({ units: [] }),
			documentos: () => [],
			// La proyección de la oferta del margen es la de Estudio, sobre el cuaderno de este servidor de mentira.
			superficie: (i) => createSuperficies({ getNotebook: (id: string) => (id === s.nb.id ? s.nb : null) } as unknown as StudyStore, () => null, "UTC", { homonimos: () => [] }).leer(i),
			"estado-proactivo": () => ({ tope: 40, usadas: 0, modeloEconomico: false }),
			personajes: () => ({ predefinidos: [{ id: "profesor", nombre: "Profesor", descripcion: "Porqués", tinta: "acento", predefinido: true }], propios: [], max: { personajes: 12, nombre: 40, descripcion: 400 } }),
			"guardar-cuaderno": (i) => {
				if (i.expectedRevision !== s.nb.revision) throw new Error("El cuaderno cambió mientras tanto: vuelve a abrirlo.");
				s.nb = { ...s.nb, title: i.title as string, blocks: i.blocks as Cuaderno["blocks"], revision: s.nb.revision + 1 };
				return s.nb;
			},
		},
	};
	s.defecto = { ...s.ops };
	Object.assign(s.ops, ops);
	return s;
}

let root: Root | null = null;
let restore: (() => void) | null = null;
/** El almacenamiento del navegador de la prueba: sobrevive a desmontar y volver a montar, como el de la aplicación al recargar. */
const almacenLocal = new Map<string, string>();

/** Los bloques hasta los que el editor desplazó la página (`scrollIntoView` de linkedom no hace nada). */
const desplazados: string[] = [];

async function montar(s: Servidor, insertar?: "nota" | "pregunta", nota?: string) {
	desplazados.length = 0;
	const dom = parseHTML("<html><head></head><body><div id='root'></div></body></html>");
	const w = dom.window as unknown as Record<string, unknown> & { HTMLElement: typeof HTMLElement; Element: typeof Element };
	class Observador { observe() {} disconnect() {} unobserve() {} }
	w.localStorage = { getItem: (k: string) => almacenLocal.get(k) ?? null, setItem: (k: string, v: string) => { almacenLocal.set(k, v); }, removeItem: (k: string) => { almacenLocal.delete(k); } };
	const globals: Record<string, unknown> = {
		window: dom.window, document: dom.document, HTMLElement: w.HTMLElement, Element: w.Element, Node: w.Node, SVGElement: w.SVGElement,
		IS_REACT_ACT_ENVIRONMENT: true, ResizeObserver: Observador, HTMLFormElement: w.HTMLFormElement,
		// Lo que usan el desplegable de Radix (recorrer el foco) y cmdk, y linkedom no trae.
		HTMLInputElement: (dom.window as unknown as { HTMLInputElement: unknown }).HTMLInputElement,
		NodeFilter: (dom.window as unknown as { NodeFilter?: unknown }).NodeFilter ?? { SHOW_ELEMENT: 1, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 }, HTMLIFrameElement: class {}, ...instalarProseMirror(dom),
		fetch: async (_url: string, init: { body: string }) => {
			const { operation, input } = JSON.parse(init.body) as { operation: string; input?: Record<string, unknown> };
			s.llamadas.push({ op: operation, input: input ?? {} });
			try {
				const result = await s.ops[operation]!(input ?? {}, s);
				return { ok: true, status: 200, json: async () => ({ result: JSON.parse(JSON.stringify(result ?? null)) }) };
			} catch (e) {
				return { ok: false, status: 400, json: async () => ({ error: e instanceof Error ? e.message : String(e) }) };
			}
		},
	};
	const saved = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
	Object.assign(globalThis, globals);
	const enfocado: { el: Element | null } = { el: null };
	Object.assign(w.HTMLElement.prototype, {
		focus(this: HTMLElement) { enfocado.el = this; }, attachEvent() {}, detachEvent() {},
		getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; }, getClientRects() { return []; }, scrollIntoView(this: HTMLElement) { desplazados.push(this.dataset.blockId ?? ""); },
		checkVisibility() { return true; },
		setSelectionRange(this: HTMLTextAreaElement, inicio: number, fin: number) {
			Object.defineProperty(this, "selectionStart", { value: inicio, configurable: true, writable: true });
			Object.defineProperty(this, "selectionEnd", { value: fin, configurable: true, writable: true });
		},
	});
	Object.defineProperty(dom.document, "activeElement", { get: () => enfocado.el ?? dom.document.body, configurable: true });
	Object.assign((dom.window as unknown as { HTMLInputElement: { prototype: object } }).HTMLInputElement.prototype, { select() {} });
	root = createRoot(dom.document.querySelector("#root")!);
	restore = () => { for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); } };
	const router = { bfcacheId: "x", back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push(ruta: string) { s.llamadas.push({ op: "push", input: { ruta } }); }, replace() {}, async prefetch() {} };
	await act(async () => { root!.render(<AppRouterContext.Provider value={router}><EditorCuaderno id={s.nb.id} insertar={insertar} nota={nota} /></AppRouterContext.Provider>); });
	await act(async () => { await espera(20); });

	const doc = dom.document;
	const evento = (tipo: string, extra: Record<string, unknown> = {}) =>
		Object.assign(new (dom.window as unknown as { Event: typeof Event }).Event(tipo, { bubbles: true, cancelable: true }), { key: "", detail: 1, button: 0, ...extra });
	const esEditor = (el: Element) => el.classList.contains("ProseMirror");
	/** El elemento editable de cada párrafo (los bloques de nota, con su hueco final). */
	const parrafos = () => [...doc.querySelectorAll<HTMLElement>('li[data-kind="nota"] [data-campo="texto"] .ProseMirror')];
	const mdDe = (el: Element) => editorDe(el).getMarkdown().replace(/\n+$/, "");
	/** Lo que hay en cada párrafo: su Markdown (símbolo incluido). */
	const vistos = () => parrafos().map(mdDe);
	/** El campo de un bloque de error o de pregunta (o el del hilo, que sigue siendo un `textarea`). */
	const campo = (nombre: string): HTMLElement => {
		const c = doc.querySelector<HTMLElement>(`[data-campo="${nombre}"]`)!;
		return c.tagName === "TEXTAREA" ? c : c.querySelector<HTMLElement>(".ProseMirror")!;
	};
	const colocarCursor = (el: HTMLTextAreaElement, pos: number) => {
		Object.defineProperty(el, "selectionStart", { value: pos, configurable: true, writable: true });
		Object.defineProperty(el, "selectionEnd", { value: pos, configurable: true, writable: true });
	};
	/** El cursor de un editor, en caracteres de Markdown desde el principio. */
	const cursorEn = (el: HTMLElement, md: number) => {
		const ed = editorDe(el);
		ed.view.dispatch(ed.state.tr.setSelection(TextSelection.near(ed.state.doc.resolve(posDeOffset(ed.state.doc, md, serializarMd)))));
	};
	/** Quien estudia escribe (o pega) `valor` en un campo y deja el cursor al final. En un editor, el Markdown es el contenido. */
	const escribir = async (el: HTMLElement, valor: string, pos = valor.length) => {
		if (esEditor(el)) {
			const ed = editorDe(el);
			await act(async () => {
				enfocado.el = el;
				ed.commands.setContent(valor, { contentType: "markdown", emitUpdate: true });
				ed.view.dispatch(ed.state.tr.setSelection(Selection.atEnd(ed.state.doc)));
			});
			return;
		}
		const area = el as HTMLTextAreaElement;
		const colocar = Object.getOwnPropertyDescriptor((dom.window as unknown as { HTMLTextAreaElement: { prototype: object } }).HTMLTextAreaElement.prototype, "value")!.set!;
		// React se carga antes que el DOM de la prueba y cree que no hay evento `input`: usa el camino de IE (`focusin` y luego `keyup`).
		await act(async () => { enfocado.el = area; area.dispatchEvent(evento("focusin")); colocar.call(area, valor); colocarCursor(area, pos); area.dispatchEvent(evento("keyup")); });
	};
	/** linkedom no vuelca el valor de React en los `textarea` nuevos: se lo ponemos para que el cursor tenga un final. */
	const fijar = (el: HTMLElement, valor: string) => { if (!esEditor(el)) Object.getOwnPropertyDescriptor((dom.window as unknown as { HTMLTextAreaElement: { prototype: object } }).HTMLTextAreaElement.prototype, "value")!.set!.call(el, valor); };
	/** Una tecla en un campo, con el cursor donde se diga (en un editor, caracteres de Markdown). `defaultPrevented`: alguien la atendió. */
	const tecla = async (el: HTMLElement, key: string, extra: Record<string, unknown> = {}, cursor?: number) => {
		if (esEditor(el)) {
			let atendida = false;
			await act(async () => {
				enfocado.el = el;
				if (cursor !== undefined) cursorEn(el, cursor);
				atendida = pulsarEditor(editorDe(el), key, extra).atendida;
			});
			return { defaultPrevented: atendida };
		}
		const e = evento("keydown", { key, ...extra });
		await act(async () => {
			enfocado.el = el;
			el.dispatchEvent(evento("focusin"));
			if (cursor !== undefined) colocarCursor(el as HTMLTextAreaElement, cursor);
			el.dispatchEvent(e);
		});
		return e;
	};
	/** Selecciona del carácter `desde` al `hasta` (posiciones del documento) de un párrafo, como lo haría el ratón. */
	const seleccionar = async (el: HTMLElement, desde: number, hasta: number) => {
		const ed = editorDe(el);
		await act(async () => { enfocado.el = el; ed.commands.setTextSelection({ from: desde, to: hasta }); });
	};
	const estadoGuardado = () => doc.querySelector('[role="status"][data-estado]')?.getAttribute("data-estado");
	return { dom, doc, evento, parrafos, vistos, mdDe, campo, fijar, escribir, tecla, seleccionar, cursorEn, estadoGuardado, enfocado, esperar: (ms: number) => act(async () => { await espera(ms); }) };
}

async function desmontar() {
	await act(async () => { root?.unmount(); });
	// TipTap destruye sus editores tras un instante; si los globales ya no están, ProseMirror se queja a destiempo.
	await espera(30);
	root = null;
	restore?.();
	restore = null;
}
afterEach(desmontar);

const CUADERNO: Cuaderno = { id: "nb1", revision: 1, title: "Dijkstra", kind: "libre", unitId: null, documentId: null, areaId: null, createdAt: T, updatedAt: T, blocks: [] };
const CON_NOTA: Cuaderno = { ...CUADERNO, blocks: [{ id: "n1", kind: "nota", symbol: null, text: "uno", locator: "", quote: "" }] };
const guardados = (s: Servidor) => s.llamadas.filter(l => l.op === "guardar-cuaderno");
const textos = (s: Servidor) => s.nb.blocks.map(b => (b.kind === "nota" ? `${b.symbol ?? ""}|${b.text}` : b.kind));

describe("?insertar= al abrir el editor", () => {
	it("«pregunta» deja una pregunta de recuperación nueva al final, con el cursor en ella, sin tocar lo escrito", async () => {
		const s = servidor(CON_NOTA);
		const p = await montar(s, "pregunta");
		assert.equal(p.doc.querySelectorAll('li[data-kind="recuperacion"]').length, 1);
		assert.equal(p.enfocado.el, p.campo("question"));
		assert.equal(p.vistos()[0], "uno");
	});

	it("«nota» deja un párrafo vacío al final con el cursor en él, y sin el parámetro no cambia nada", async () => {
		const s = servidor(CON_NOTA);
		const p = await montar(s, "nota");
		assert.equal(p.parrafos().length, 2);
		assert.equal(p.enfocado.el, p.parrafos()[1]);
		await p.esperar(900);
		assert.deepEqual(textos(s), ["|uno"], "el párrafo vacío no se guarda hasta escribir");
	});

	it("sin el parámetro no se toca la página ni se enfoca nada", async () => {
		const s = servidor(CON_NOTA);
		const p = await montar(s);
		assert.equal(p.parrafos().length, 1);
		assert.equal(p.doc.querySelectorAll('li[data-kind="recuperacion"]').length, 0);
	});
});

describe("?nota= al abrir el editor", () => {
	const DOS: Cuaderno = { ...CUADERNO, blocks: [
		{ id: "n1", kind: "nota", symbol: null, text: "uno", locator: "", quote: "" },
		{ id: "n2", kind: "nota", symbol: "?", text: "dos", locator: "", quote: "" },
	] };

	it("desplaza la página hasta ese bloque, sin tocar lo escrito ni el foco", async () => {
		const s = servidor(DOS);
		const p = await montar(s, undefined, "n2");
		assert.ok(desplazados.length > 0 && desplazados.every(id => id === "n2"), "solo desplaza hasta ese bloque");
		assert.deepEqual(p.vistos().slice(0, 2), ["uno", "? dos"]);
		assert.ok(p.enfocado.el === null, "no enfoca nada");
	});

	it("sin el parámetro, o con un bloque que ya no está, no desplaza nada", async () => {
		await montar(servidor(DOS));
		assert.deepEqual(desplazados, []);
		await desmontar();
		await montar(servidor(DOS), undefined, "no-existe");
		assert.deepEqual(desplazados, []);
	});
});

describe("el guardado del editor", () => {
	it("guarda lo escrito poco después y deja el indicador en «Guardado»", async () => {
		const s = servidor(CUADERNO);
		const p = await montar(s);
		await p.escribir(p.parrafos()[0]!, "hola");
		await p.esperar(900);
		assert.deepEqual(textos(s), ["|hola"]);
		assert.equal(guardados(s).length, 1);
		assert.equal(p.estadoGuardado(), "guardado");
	});
});

/** Un comentario del tutor ya guardado, como lo escribe el plugin. */
const COMENTARIO = {
	id: "c1", anchor: { blockId: "n1", text: "uno", start: 0, end: 3, prefix: "", suffix: "" }, persona: "profesor", firma: "Profesor",
	kind: "pregunta", state: "abierto", createdAt: T, thread: [{ id: "m1", role: "tutor", text: "¿Por qué uno?", at: T }],
};
const puerta = () => { let soltar!: () => void; const espera = new Promise<void>(r => { soltar = r; }); return { espera, soltar }; };

describe("carreras de revisión del editor (12b)", () => {
	it("un segundo guardado espera al primero y parte de la revisión que este devolvió", async () => {
		const g = puerta();
		let n = 0;
		const s = servidor(CUADERNO, { "guardar-cuaderno": async (i, srv) => { if (++n === 1) await g.espera; return srv.defecto["guardar-cuaderno"]!(i, srv); } });
		const p = await montar(s);
		await p.escribir(p.parrafos()[0]!, "uno");
		await p.esperar(800);
		await p.escribir(p.parrafos()[0]!, "uno dos");
		await p.esperar(800);
		assert.equal(guardados(s).length, 1, "el segundo guardado no sale mientras el primero sigue en vuelo");
		assert.equal(p.estadoGuardado(), "sin-guardar");
		g.soltar();
		await p.esperar(100);
		assert.deepEqual(guardados(s).map(l => l.input.expectedRevision), [1, 2]);
		assert.deepEqual(textos(s), ["|uno dos"]);
		assert.equal(p.estadoGuardado(), "guardado");
	});

	it("si un comentario sube la revisión a mitad de un guardado y la página es la misma, se adopta la revisión y el guardado se repite", async () => {
		let n = 0;
		const s = servidor(CUADERNO, { "guardar-cuaderno": (i, srv) => {
			// El margen se escribe en el servidor justo antes de que llegue el guardado.
			if (++n === 1) srv.nb = { ...srv.nb, revision: 2, comments: [COMENTARIO] } as Cuaderno;
			return srv.defecto["guardar-cuaderno"]!(i, srv);
		} });
		const p = await montar(s);
		await p.escribir(p.parrafos()[0]!, "hola");
		await p.esperar(900);
		assert.deepEqual(guardados(s).map(l => l.input.expectedRevision), [1, 2], "el primero chocó y el repetido lleva la revisión del margen");
		assert.deepEqual(textos(s), ["|hola"]);
		assert.equal(p.estadoGuardado(), "guardado");
		assert.ok(p.doc.querySelector('[data-margen-id="c1"]'), "el comentario que llegó por el camino se ve en el margen");
		assert.equal(s.nb.comments?.length, 1, "y el guardado de la página no lo pisó");
	});

	it("si la página cambió de verdad en el servidor, no se repite: el conflicto se enseña", async () => {
		const s = servidor(CUADERNO, { "guardar-cuaderno": (_i, srv) => {
			srv.nb = { ...srv.nb, revision: 5, blocks: [{ id: "ajeno", kind: "nota", symbol: null, text: "de otro sitio", locator: "", quote: "" }] };
			throw new Error("El cuaderno cambió mientras tanto: vuelve a abrirlo.");
		} });
		const p = await montar(s);
		await p.escribir(p.parrafos()[0]!, "hola");
		await p.esperar(900);
		assert.equal(guardados(s).length, 1, "no reintenta sobre una página distinta");
		assert.equal(p.estadoGuardado(), "error");
	});

	/** Selecciona «uno» en el primer párrafo y pulsa «Pregúntame»; la llamada espera en la puerta del servidor. */
	async function preguntar(p: Awaited<ReturnType<typeof montar>>) {
		await p.seleccionar(p.parrafos()[0]!, 1, 4);
		const boton = p.doc.querySelector('[data-pedir="pregunta"]');
		assert.ok(boton, "con texto seleccionado aparece la barra");
		// El `mouseup` es para React: si no, recuerda el ratón pulsado en las pruebas siguientes.
		await act(async () => { boton.dispatchEvent(p.evento("mousedown")); boton.dispatchEvent(p.evento("mouseup")); });
	}
	const respuesta = (srv: Servidor) => { srv.nb = { ...srv.nb, revision: srv.nb.revision + 1, comments: [COMENTARIO] } as Cuaderno; return srv.nb; };

	it("la respuesta del tutor que llega con la página ya editada trae el comentario sin tocar lo que quien estudia escribió", async () => {
		const g = puerta();
		const s = servidor(CON_NOTA, { "comentar-cuaderno": async (_i, srv) => { await g.espera; return respuesta(srv); } });
		const p = await montar(s);
		await preguntar(p);
		assert.ok(p.doc.querySelector('[data-estado="pensando"]'), "mientras tanto la tarjeta dice que piensa");
		await p.escribir(p.parrafos()[0]!, "uno dos");
		g.soltar();
		await p.esperar(50);
		assert.equal(p.vistos()[0], "uno dos", "la respuesta no deshace lo que quien estudia acaba de escribir");
		assert.ok(p.doc.querySelector('[data-margen-id="c1"]'), "el comentario llega al margen");
		assert.equal(p.doc.querySelector('[data-estado="pensando"]'), null);
		await p.esperar(900);
		assert.equal(guardados(s).at(-1)!.input.expectedRevision, s.nb.revision - 1, "el último guardado parte de la revisión que ya incluía el comentario, sin chocar");
		assert.deepEqual(textos(s), ["|uno dos"]);
		assert.equal(s.nb.comments?.length, 1);
		assert.equal(p.estadoGuardado(), "guardado");
	});

	it("la respuesta que llega después de un guardado y trae una revisión más vieja no pisa la que ya se conoce", async () => {
		const g = puerta();
		const s = servidor(CON_NOTA, { "comentar-cuaderno": async (_i, srv) => { await g.espera; return { ...srv.nb, revision: 1, comments: [COMENTARIO] }; } });
		const p = await montar(s);
		await preguntar(p);
		await p.escribir(p.parrafos()[0]!, "uno dos");
		await p.esperar(900);
		assert.ok(s.nb.revision >= 2, "la página ya se guardó");
		g.soltar();
		await p.esperar(50);
		assert.equal(p.doc.querySelector('[data-margen-id="c1"]'), null, "una respuesta más vieja que la revisión conocida se ignora");
		assert.equal(p.vistos()[0], "uno dos");
	});

	it("si el tutor falla, la página sigue usable y la tarjeta dice por qué", async () => {
		const s = servidor(CON_NOTA, { "comentar-cuaderno": () => { throw new Error("Sin modelo fuerte"); } });
		const p = await montar(s);
		await preguntar(p);
		await p.esperar(30);
		assert.match(p.doc.querySelector('[data-estado="error"]')?.textContent ?? "", /No se pudo comentar: Sin modelo fuerte/);
		await p.escribir(p.parrafos()[0]!, "uno dos");
		await p.esperar(900);
		assert.deepEqual(textos(s), ["|uno dos"]);
	});
});

describe("el teclado de la página", () => {
	it("un texto pegado con varios párrafos queda en varios bloques y el cursor en el último", async () => {
		const s = servidor(CUADERNO);
		const p = await montar(s);
		await p.escribir(p.parrafos()[0]!, ["→ uno", "? dos", "tres"].join(NL + NL));
		assert.deepEqual(p.vistos(), ["→ uno", "? dos", "tres"]);
		assert.ok(p.enfocado.el === p.parrafos()[2]);
		await p.esperar(900);
		assert.deepEqual(textos(s), ["→|uno", "?|dos", "|tres"]);
	});

	it("una lista pegada o escrita se queda en un solo bloque, con su Markdown", async () => {
		const s = servidor(CUADERNO);
		const p = await montar(s);
		await p.escribir(p.parrafos()[0]!, ["- uno", "- dos"].join(NL));
		assert.equal(p.parrafos().length, 1);
		await p.esperar(900);
		assert.deepEqual(textos(s), ["|- uno" + NL + "- dos"]);
	});

	const CON_ERROR: Cuaderno = { ...CUADERNO, blocks: [
		{ id: "n1", kind: "nota", symbol: null, text: "uno", locator: "", quote: "" },
		{ id: "e1", kind: "error", wrong: "creía", cause: "", fix: "corrijo" },
	] };

	it("las flechas salen de una tarjeta de error: arriba al párrafo anterior, abajo al hueco que sigue", async () => {
		const p = await montar(servidor(CON_ERROR));
		const e = await p.tecla(p.campo("wrong"), "ArrowUp", {}, 0);
		assert.equal(e.defaultPrevented, true);
		assert.ok(p.enfocado.el === p.parrafos()[0]);
		await p.tecla(p.campo("wrong"), "ArrowDown", {}, "creía".length);
		assert.ok(p.enfocado.el === p.campo("cause"), "dentro de la tarjeta, al campo siguiente");
		await p.tecla(p.campo("fix"), "ArrowDown", {}, "corrijo".length);
		assert.ok(p.enfocado.el === p.parrafos()[1], "desde el último campo, al hueco de debajo");
	});

	it("con Mayús la flecha no sale del campo: selecciona", async () => {
		const p = await montar(servidor(CON_ERROR));
		assert.equal((await p.tecla(p.campo("wrong"), "ArrowUp", { shiftKey: true }, 0)).defaultPrevented, false);
	});

	it("una flecha con texto encima del cursor no sale de la tarjeta", async () => {
		const s = servidor({ ...CON_ERROR, blocks: [CON_ERROR.blocks[0]!, { id: "e1", kind: "error", wrong: "uno" + NL + NL + "dos", cause: "", fix: "" }] });
		const p = await montar(s);
		// El cursor en el segundo párrafo del campo: hay texto encima, la flecha de arriba es del editor.
		const e = await p.tecla(p.campo("wrong"), "ArrowUp", {}, "uno".length + 2 + 1);
		assert.equal(e.defaultPrevented, false);
		assert.ok(p.enfocado.el !== p.parrafos()[0]);
	});

	it("Retroceso quita un bloque sin nada escrito y Ctrl+Mayús+Retroceso quita uno con texto, con el cursor en el vecino", async () => {
		const s = servidor({ ...CON_ERROR, blocks: [...CON_ERROR.blocks, { id: "q1", kind: "recuperacion", question: "", answer: "" }] });
		const p = await montar(s);
		await p.tecla(p.campo("question"), "Backspace", {}, 0);
		assert.equal(p.doc.querySelector('[data-kind="recuperacion"]'), null, "la pregunta vacía se quita");
		assert.ok(p.enfocado.el === p.campo("fix"), "y el cursor queda al final del bloque anterior");
		const e = await p.tecla(p.campo("wrong"), "Backspace", {}, 0);
		assert.equal(e.defaultPrevented, false);
		assert.ok(p.doc.querySelector('[data-kind="error"]'), "con texto, Retroceso no quita nada");
		await p.tecla(p.campo("wrong"), "Backspace", { ctrlKey: true, shiftKey: true }, 3);
		assert.equal(p.doc.querySelector('[data-kind="error"]'), null);
		assert.ok(p.enfocado.el === p.parrafos()[0]);
		await p.esperar(900);
		assert.deepEqual(textos(s), ["|uno"]);
	});

	const DOS: Cuaderno = { ...CUADERNO, blocks: [
		{ id: "n1", kind: "nota", symbol: null, text: "uno", locator: "", quote: "" },
		{ id: "n2", kind: "nota", symbol: null, text: "dos", locator: "", quote: "" },
	] };

	it("Ctrl+Mayús+Retroceso quita también un párrafo con texto", async () => {
		const s = servidor(DOS);
		const p = await montar(s);
		await p.tecla(p.parrafos()[1]!, "Backspace", { ctrlKey: true, shiftKey: true }, 1);
		assert.deepEqual(p.vistos(), ["uno"]);
		await p.esperar(900);
		assert.deepEqual(textos(s), ["|uno"]);
	});

	it("Intro parte el párrafo en el cursor: lo de antes se queda, lo de después pasa a un párrafo nuevo con el cursor al principio", async () => {
		const s = servidor({ ...CUADERNO, blocks: [{ id: "n1", kind: "nota", symbol: null, text: "uno dos", locator: "", quote: "" }] });
		const p = await montar(s);
		const e = await p.tecla(p.parrafos()[0]!, "Enter", {}, 3);
		assert.equal(e.defaultPrevented, true);
		assert.equal(p.parrafos().length, 2, "dos párrafos");
		assert.equal(p.mdDe(p.parrafos()[0]!), "uno");
		assert.equal(p.mdDe(p.parrafos()[1]!).trim(), "dos");
		assert.equal(editorDe(p.parrafos()[1]!).state.selection.from, 1, "el cursor, al principio del párrafo nuevo");
		assert.ok(p.enfocado.el === p.parrafos()[1]);
		await p.esperar(900);
		assert.deepEqual(textos(s), ["|uno", "| dos"]);
	});

	it("Mayús+Intro hace lo mismo que Intro; dentro de una lista, Intro es de la lista", async () => {
		const s = servidor({ ...CUADERNO, blocks: [{ id: "n1", kind: "nota", symbol: null, text: "uno dos", locator: "", quote: "" }] });
		const p = await montar(s);
		assert.equal((await p.tecla(p.parrafos()[0]!, "Enter", { shiftKey: true }, 3)).defaultPrevented, true);
		await desmontar();
		const l = await montar(servidor({ ...CUADERNO, blocks: [{ id: "n1", kind: "nota", symbol: null, text: "- uno", locator: "", quote: "" }] }));
		await l.tecla(l.parrafos()[0]!, "Enter", {}, 5);
		assert.equal(l.parrafos().length, 1, "el cuaderno no parte el bloque");
		assert.equal(editorDe(l.parrafos()[0]!).state.doc.firstChild!.childCount, 2, "TipTap abre otro elemento de la lista");
	});

	it("Retroceso al principio de un párrafo con texto lo une al anterior y deja el cursor en la unión", async () => {
		const s = servidor(DOS);
		const p = await montar(s);
		const e = await p.tecla(p.parrafos()[1]!, "Backspace", {}, 0);
		assert.equal(e.defaultPrevented, true);
		assert.deepEqual(p.vistos(), ["unodos"]);
		assert.equal(editorDe(p.parrafos()[0]!).state.selection.from, 4, "entre «uno» y «dos»");
		await p.esperar(900);
		assert.deepEqual(textos(s), ["|unodos"]);
	});

	it("Retroceso en un párrafo vacío lo quita; con el cursor en mitad del texto no hace nada", async () => {
		const s = servidor({ ...DOS, blocks: [DOS.blocks[0]!, { id: "n2", kind: "nota", symbol: null, text: "", locator: "", quote: "" }, { id: "n3", kind: "nota", symbol: null, text: "tres", locator: "", quote: "" }] });
		const p = await montar(s);
		await p.tecla(p.parrafos()[1]!, "Backspace", {}, 0);
		assert.deepEqual(p.vistos(), ["uno", "tres"]);
		assert.equal((await p.tecla(p.parrafos()[1]!, "Backspace", {}, 2)).defaultPrevented, false);
	});

	it("Retroceso al principio de un título lo pasa a párrafo antes de unirlo o quitarlo", async () => {
		const s = servidor({ ...DOS, blocks: [DOS.blocks[0]!, { id: "n2", kind: "nota", symbol: null, text: "## Título", locator: "", quote: "" }] });
		const p = await montar(s);
		assert.equal(editorDe(p.parrafos()[1]!).state.doc.firstChild!.type.name, "heading");
		const e = await p.tecla(p.parrafos()[1]!, "Backspace", {}, 0);
		assert.equal(e.defaultPrevented, true);
		assert.equal(editorDe(p.parrafos()[1]!).state.doc.firstChild!.type.name, "paragraph");
		assert.equal(p.parrafos().length, 2, "no se unió todavía");
	});

	it("Alt con las flechas mueve el bloque y el cursor se queda en el mismo sitio de su texto", async () => {
		const s = servidor(DOS);
		const p = await montar(s);
		await p.tecla(p.parrafos()[1]!, "ArrowUp", { altKey: true }, 2);
		assert.deepEqual(p.vistos(), ["dos", "uno"]);
		assert.ok(p.enfocado.el === p.parrafos()[0]);
		assert.equal(editorDe(p.parrafos()[0]!).state.selection.from, 3);
		await p.esperar(900);
		assert.deepEqual(textos(s), ["|dos", "|uno"]);
	});

	it("la flecha de arriba al principio de un párrafo pasa al final del anterior, y la de abajo al final lo lleva al siguiente", async () => {
		const p = await montar(servidor(DOS));
		assert.equal((await p.tecla(p.parrafos()[1]!, "ArrowUp", {}, 0)).defaultPrevented, true);
		assert.ok(p.enfocado.el === p.parrafos()[0]);
		assert.equal(editorDe(p.parrafos()[0]!).state.selection.from, 4, "al final de «uno»");
		assert.equal((await p.tecla(p.parrafos()[0]!, "ArrowDown", {}, 3)).defaultPrevented, true);
		assert.ok(p.enfocado.el === p.parrafos()[1]);
		assert.equal(editorDe(p.parrafos()[1]!).state.selection.from, 1);
	});

	it("«/» abre un solo menú, el del editor: con el formato primero y, tras él, Error, Pregunta de recuperación y los símbolos I y X", async () => {
		const p = await montar(servidor(CUADERNO));
		const area = () => p.parrafos()[0]!;
		assert.equal(area().getAttribute("aria-expanded"), "false", "sin barra no hay menú abierto");
		await p.escribir(area(), "/");
		const lista = p.doc.querySelector('[role="listbox"]');
		assert.ok(lista, "se abre la lista");
		assert.equal(p.doc.querySelectorAll('[role="listbox"]').length, 1, "y es la única");
		assert.equal(area().getAttribute("aria-expanded"), "true");
		assert.equal(area().getAttribute("aria-controls"), lista.id);
		const titulos = [...lista.querySelectorAll('[role="option"]')].map(o => o.querySelector("span span")?.textContent);
		assert.deepEqual(titulos.slice(-4), ["Error", "Pregunta de recuperación", "Símbolo I", "Símbolo X"]);
		assert.equal(titulos[0], "Texto");
		assert.ok(area().getAttribute("aria-activedescendant"));
		assert.equal(p.doc.getElementById("menu-insertar"), null, "el menú propio de antes ya no existe");
	});

	it("al seguir escribiendo tras «/» la lista se filtra: «/err» solo deja Error", async () => {
		const p = await montar(servidor(CUADERNO));
		await p.escribir(p.parrafos()[0]!, "/err");
		const lista = p.doc.querySelector('[role="listbox"]')!;
		assert.deepEqual([...lista.querySelectorAll('[role="option"]')].map(o => o.querySelector("span span")?.textContent), ["Error"]);
	});

	it("Intro en el menú inserta «Error» (el párrafo de la barra se convierte en el bloque) y el cursor entra en su primer campo", async () => {
		const s = servidor(CUADERNO);
		const p = await montar(s);
		await p.escribir(p.parrafos()[0]!, "/err");
		await p.tecla(p.parrafos()[0]!, "Enter");
		assert.ok(p.doc.querySelector('[data-kind="error"]'));
		assert.ok(p.enfocado.el === p.campo("wrong"));
		assert.equal(p.doc.querySelector('[role="listbox"]'), null, "el menú se cierra");
		await p.esperar(900);
		assert.deepEqual(textos(s), ["error"], "el párrafo de la barra no queda como texto: «/err» desapareció");
	});

	it("Intro con «/» a secas elige el primer bloque de formato, no Error", async () => {
		const p = await montar(servidor(CUADERNO));
		await p.escribir(p.parrafos()[0]!, "/");
		await p.tecla(p.parrafos()[0]!, "Enter");
		assert.equal(p.doc.querySelector('[data-kind="error"]'), null);
		assert.equal(p.parrafos().length, 1);
	});

	it("elegir «Pregunta de recuperación» a mitad de un párrafo deja el texto y mete la pregunta detrás", async () => {
		const s = servidor(CUADERNO);
		const p = await montar(s);
		await p.escribir(p.parrafos()[0]!, "hola /pregunta");
		await p.tecla(p.parrafos()[0]!, "Enter");
		assert.ok(p.enfocado.el === p.campo("question"));
		await p.esperar(900);
		assert.deepEqual(textos(s), ["|hola ", "recuperacion"]);
	});

	it("Escape cierra el menú sin insertar nada y el texto queda", async () => {
		const p = await montar(servidor(CUADERNO));
		await p.escribir(p.parrafos()[0]!, "/");
		assert.ok(p.doc.querySelector('[role="listbox"]'));
		await p.tecla(p.parrafos()[0]!, "Escape");
		assert.equal(p.doc.querySelector('[role="listbox"]'), null);
		assert.equal(p.vistos()[0], "/");
	});
});

describe("Markdown al escribir (reglas de entrada) y símbolos pintados", () => {
	/** Escribe el último carácter como lo haría el navegador: ProseMirror lo pasa a las reglas de entrada antes de insertarlo. */
	const teclear = async (p: Awaited<ReturnType<typeof montar>>, el: HTMLElement, previo: string, ultimo: string) => {
		const ed = editorDe(el);
		await act(async () => {
			enfocar(el);
			ed.commands.clearContent();
			ed.view.dispatch(ed.state.tr.insertText(previo));
		});
		const pos = ed.state.selection.from;
		await act(async () => {
			const manejado = ed.view.someProp("handleTextInput", f => f(ed.view, pos, pos, ultimo, () => ed.state.tr.insertText(ultimo, pos, pos)));
			if (!manejado) ed.view.dispatch(ed.state.tr.insertText(ultimo, pos, pos));
		});
	};
	const enfocar = (el: HTMLElement) => { el.focus(); };
	/** El tipo del primer bloque del editor. */
	const tipo = (el: HTMLElement) => editorDe(el).state.doc.firstChild!.type.name;

	it("«## » y «### » se vuelven título y «- », «* » y «1. » lista; «# » y «+ » son símbolos y siguen siendo párrafo", async () => {
		const s = servidor(CUADERNO);
		const p = await montar(s);
		await teclear(p, p.parrafos()[0]!, "##", " ");
		assert.equal(tipo(p.parrafos()[0]!), "heading");
		await teclear(p, p.parrafos()[0]!, "###", " ");
		assert.equal(editorDe(p.parrafos()[0]!).state.doc.firstChild!.attrs.level, 3);
		for (const [previo, esperado] of [["-", "bulletList"], ["*", "bulletList"], ["1.", "orderedList"]] as const) {
			await teclear(p, p.parrafos()[0]!, previo, " ");
			assert.equal(tipo(p.parrafos()[0]!), esperado, previo);
		}
		for (const simbolo of ["#", "+"]) {
			await teclear(p, p.parrafos()[0]!, simbolo, " ");
			assert.equal(tipo(p.parrafos()[0]!), "paragraph", simbolo);
			assert.equal(editorDe(p.parrafos()[0]!).state.doc.textContent, `${simbolo} `, simbolo);
		}
	});

	it("tecleado el texto tras «# » o «+ », se pinta el símbolo (Dato, Ventaja) y se guarda tal cual", async () => {
		const s = servidor(CUADERNO);
		const p = await montar(s);
		await teclear(p, p.parrafos()[0]!, "# 42 ", "%");
		assert.equal(p.parrafos()[0]!.querySelector('[data-simbolo="#"]')?.getAttribute("title"), "Dato o cifra");
		await p.esperar(900);
		assert.deepEqual(textos(s), ["#|42 %"]);
		await teclear(p, p.parrafos()[0]!, "+ rápid", "o");
		assert.equal(p.parrafos()[0]!.querySelector('[data-simbolo="+"]')?.getAttribute("title"), "Ventaja");
		await p.esperar(900);
		assert.deepEqual(textos(s), ["+|rápido"]);
	});

	it("abrir notas guardadas con «# dato» y «+ ventaja» da párrafos con su símbolo, nunca título ni lista, y guardar no las cambia", async () => {
		const s = servidor({ ...CON_NOTA, blocks: [
			{ id: "n1", kind: "nota", symbol: "#", text: "dato", locator: "", quote: "" },
			{ id: "n2", kind: "nota", symbol: "+", text: "ventaja", locator: "", quote: "" },
		] } as Cuaderno);
		const p = await montar(s);
		const ps = p.parrafos();
		for (const [i, simbolo] of ["#", "+"].entries()) {
			assert.equal(tipo(ps[i]!), "paragraph", simbolo);
			assert.ok(ps[i]!.querySelector(`[data-simbolo="${simbolo}"]`), simbolo);
		}
		const ed = editorDe(ps[0]!);
		await act(async () => { ed.view.dispatch(ed.state.tr.insertText("!", ed.state.doc.content.size - 1)); });
		await p.esperar(900);
		assert.deepEqual(textos(s), ["#|dato!", "+|ventaja"]);
	});

	it("«**x**» y «$x^2$» se pintan al cerrar la marca", async () => {
		const p = await montar(servidor(CUADERNO));
		await teclear(p, p.parrafos()[0]!, "**x*", "*");
		assert.ok(JSON.stringify(editorDe(p.parrafos()[0]!).getJSON()).includes('"bold"'), "negrita");
		await teclear(p, p.parrafos()[0]!, "$x^2", "$");
		assert.ok(JSON.stringify(editorDe(p.parrafos()[0]!).getJSON()).includes('"inlineMath"'), "fórmula en línea");
	});

	it("el símbolo del principio se pinta con su tinta y su significado dentro del editor, y se deduce al guardar", async () => {
		const s = servidor(CUADERNO);
		const p = await montar(s);
		await p.escribir(p.parrafos()[0]!, "? ¿Por qué?");
		const marca = p.parrafos()[0]!.querySelector('[data-simbolo="?"]');
		assert.ok(marca, "el símbolo lleva su marca");
		assert.equal(marca.textContent, "?");
		assert.equal(marca.getAttribute("title"), "Duda");
		assert.match(marca.getAttribute("class")!, /--lh-warning/);
		await p.esperar(900);
		assert.deepEqual(textos(s), ["?|¿Por qué?"]);
	});

	it("una frase comentada se subraya dentro del editor, con la tinta del comentario", async () => {
		const p = await montar(servidor({ ...CON_NOTA, revision: 2, comments: [COMENTARIO] } as Cuaderno));
		const marca = p.parrafos()[0]!.querySelector('[data-comentario="c1"]');
		assert.ok(marca, "la frase «uno» lleva su marca");
		assert.equal(marca.textContent, "uno");
	});
});

/** Una pregunta, un hecho y una conexión ofrecidos por el tutor con el comentario de «uno». */
const PROPUESTAS = [
	{ id: "p1", tipo: "recuperacion", estado: "pendiente", pregunta: "¿Por qué uno?", respuesta: "Porque es el primero." },
	{ id: "p2", tipo: "hecho", estado: "pendiente", afirmacion: "Uno es el primero.", documentId: "d1", pagina: 2, cita: "uno es el primero" },
	{ id: "p3", tipo: "conexion", estado: "pendiente", destino: { tipo: "unidad", id: "u9" }, titulo: "Conteo", motivo: "Habla de lo mismo." },
];
const CON_PROPUESTAS = { ...CON_NOTA, revision: 2, comments: [{ ...COMENTARIO, propuestas: PROPUESTAS }] } as Cuaderno;
const bloqueNuevo = { id: "q1", kind: "recuperacion", question: "¿Por qué uno?", answer: "Porque es el primero." };
/** El servidor que acepta la pregunta como lo hace el plugin: bloque tras el párrafo y propuesta aceptada. */
const aceptaPregunta = (i: Record<string, unknown>, srv: Servidor) => {
	const [n1, ...resto] = srv.nb.blocks;
	const c = srv.nb.comments![0]!;
	srv.nb = { ...srv.nb, revision: srv.nb.revision + 1, blocks: [n1!, bloqueNuevo as never, ...resto],
		comments: [{ ...c, propuestas: c.propuestas!.map(x => (x.id === i.propuestaId ? { ...x, estado: "aceptada", bloqueId: "q1" } : x)) as never }] };
	return srv.nb;
};
/** El servidor que cambia el estado de una propuesta, como el plugin. */
const decide = (estado: string, extra: Record<string, unknown> = {}) => (i: Record<string, unknown>, srv: Servidor) => {
	const c = srv.nb.comments![0]!;
	srv.nb = { ...srv.nb, revision: srv.nb.revision + 1, comments: [{ ...c, propuestas: c.propuestas!.map(x => (x.id === i.propuestaId ? { ...x, estado, ...extra } : x)) as never }] };
	return srv.nb;
};
/** Las ofertas son superficies A2UI que se leen de Estudio y bajan su renderer a demanda: hay que darles un momento. */
const conOfertas = async (s: Servidor) => { const p = await montar(s); await p.esperar(400); return p; };
const pulsar = (p: Awaited<ReturnType<typeof montar>>, selector: string) =>
	act(async () => { p.doc.querySelector<HTMLElement>(selector)!.dispatchEvent(p.evento("click")); });

describe("propuestas del tutor en el margen (12d)", () => {
	it("la tarjeta ofrece la pregunta, el hecho y la conexión sin tocar la página, cada una con su botón", async () => {
		const s = servidor(CON_PROPUESTAS);
		const p = await conOfertas(s);
		const tarjeta = p.doc.querySelector('[data-margen-id="c1"]')!;
		assert.deepEqual([...tarjeta.querySelectorAll("[data-propuesta]")].map(x => x.getAttribute("data-propuesta")), ["recuperacion", "hecho", "conexion"]);
		assert.equal(tarjeta.querySelectorAll("[data-aceptar-propuesta]").length, 2, "la conexión no se acepta");
		assert.equal(tarjeta.querySelectorAll("[data-descartar-propuesta]").length, 3);
		assert.match(tarjeta.querySelector('[data-campo-propuesta="respuesta"]')!.textContent!, /Porque es el primero/);
		assert.match(tarjeta.textContent!, /Quedará en «Por decidir»/);
		assert.deepEqual(p.vistos(), ["uno"]);
		assert.equal(s.llamadas.filter(l => /propuesta/.test(l.op)).length, 0, "nada se acepta solo");
	});

	it("aceptar la pregunta mete su bloque tras el párrafo, editable, y la tarjeta lo dice", async () => {
		const s = servidor(CON_PROPUESTAS, { "aceptar-propuesta": aceptaPregunta });
		const p = await conOfertas(s);
		await pulsar(p, '[data-propuesta="recuperacion"] [data-aceptar-propuesta]');
		await p.esperar(50);
		assert.deepEqual(s.llamadas.filter(l => l.op === "aceptar-propuesta").map(l => l.input), [{ id: "nb1", commentId: "c1", propuestaId: "p1" }]);
		assert.deepEqual([...p.doc.querySelectorAll("li[data-kind]")].map(x => x.getAttribute("data-kind")), ["nota", "recuperacion", "nota"], "tras el párrafo y antes del hueco vacío del final");
		assert.ok(p.campo("question"), "es un bloque de pregunta editable");
		assert.equal(p.doc.querySelector('[data-propuesta="recuperacion"][data-estado="aceptada"]')?.textContent, "Pregunta añadida tras el párrafo");
		assert.equal(p.doc.querySelector('[data-propuesta="recuperacion"][data-estado="pendiente"]'), null);
		assert.ok(p.doc.querySelector('[data-propuesta="hecho"]'), "las otras siguen ofrecidas");
	});

	it("lo que quien estudia escribió mientras se aceptaba no se pierde y se guarda con el bloque ya dentro", async () => {
		const g = puerta();
		const s = servidor(CON_PROPUESTAS, { "aceptar-propuesta": async (i, srv) => { await g.espera; return aceptaPregunta(i, srv); } });
		const p = await conOfertas(s);
		await pulsar(p, '[data-propuesta="recuperacion"] [data-aceptar-propuesta]');
		await p.escribir(p.parrafos()[0]!, "uno y más");
		g.soltar();
		await p.esperar(1000);
		assert.deepEqual(textos(s), ["|uno y más", "recuperacion"]);
		assert.equal(p.estadoGuardado(), "guardado");
		assert.equal(s.nb.blocks.filter(b => b.kind === "recuperacion").length, 1, "el guardado no duplicó el bloque");
	});

	it("con un guardado en vuelo, la llamada de aceptar sale después de él, en la misma cola, y el bloque no se pierde", async () => {
		const g = puerta();
		let n = 0;
		const s = servidor(CON_PROPUESTAS, {
			"guardar-cuaderno": async (i, srv) => { if (++n === 1) await g.espera; return srv.defecto["guardar-cuaderno"]!(i, srv); },
			"aceptar-propuesta": aceptaPregunta,
		});
		const p = await conOfertas(s);
		await p.escribir(p.parrafos()[0]!, "uno y más");
		await p.esperar(900);
		await pulsar(p, '[data-propuesta="recuperacion"] [data-aceptar-propuesta]');
		await p.esperar(50);
		assert.equal(s.llamadas.filter(l => l.op === "aceptar-propuesta").length, 0, "espera al guardado en vuelo");
		g.soltar();
		await p.esperar(300);
		const ops = s.llamadas.map(l => l.op).filter(o => o === "guardar-cuaderno" || o === "aceptar-propuesta");
		assert.ok(ops.indexOf("aceptar-propuesta") > ops.indexOf("guardar-cuaderno"), "el guardado va antes");
		await p.esperar(1000);
		assert.deepEqual(textos(s), ["|uno y más", "recuperacion"]);
		assert.equal(s.nb.blocks.filter(b => b.kind === "recuperacion").length, 1);
	});

	it("aceptar dos veces seguidas manda una sola petición", async () => {
		const g = puerta();
		const s = servidor(CON_PROPUESTAS, { "aceptar-propuesta": async (i, srv) => { await g.espera; return aceptaPregunta(i, srv); } });
		const p = await conOfertas(s);
		await pulsar(p, '[data-propuesta="recuperacion"] [data-aceptar-propuesta]');
		await pulsar(p, '[data-propuesta="recuperacion"] [data-aceptar-propuesta]');
		g.soltar();
		await p.esperar(50);
		assert.equal(s.llamadas.filter(l => l.op === "aceptar-propuesta").length, 1);
	});

	it("descartar una propuesta no deja rastro en la página y la quita de la tarjeta", async () => {
		const s = servidor(CON_PROPUESTAS, { "descartar-propuesta": decide("descartada") });
		const p = await conOfertas(s);
		await pulsar(p, '[data-propuesta="recuperacion"] [data-descartar-propuesta]');
		await p.esperar(50);
		assert.equal(p.doc.querySelector('[data-propuesta="recuperacion"]'), null);
		assert.deepEqual(p.vistos(), ["uno"]);
		assert.deepEqual(textos(s), ["|uno"]);
		assert.equal(guardados(s).length, 0);
	});

	it("si el servidor rechaza la propuesta, la tarjeta dice por qué y la deja pendiente", async () => {
		const s = servidor(CON_PROPUESTAS, { "aceptar-propuesta": () => { throw new Error("La cita no se verifica: no aparece en la página"); } });
		const p = await conOfertas(s);
		await pulsar(p, '[data-propuesta="hecho"] [data-aceptar-propuesta]');
		await p.esperar(50);
		assert.match(p.doc.querySelector('[data-propuesta="hecho"] [role="alert"]')!.textContent!, /La cita no se verifica/);
		assert.ok(p.doc.querySelector('[data-propuesta="hecho"][data-estado="pendiente"] [data-aceptar-propuesta]'), "se puede reintentar");
	});

	it("un hecho aceptado dice dónde quedó el borrador y no toca la página", async () => {
		const s = servidor(CON_PROPUESTAS, { "aceptar-propuesta": decide("aceptada", { borradorId: "b1" }) });
		const p = await conOfertas(s);
		await pulsar(p, '[data-propuesta="hecho"] [data-aceptar-propuesta]');
		await p.esperar(50);
		assert.match(p.doc.querySelector('[data-propuesta="hecho"][data-estado="aceptada"]')!.textContent!, /Por decidir/);
		assert.deepEqual(textos(s), ["|uno"]);
	});

	it("la conexión abre la unidad enlazada", async () => {
		const s = servidor(CON_PROPUESTAS);
		const p = await conOfertas(s);
		assert.equal(p.doc.querySelector("[data-abrir-conexion]")!.textContent, "Conteo");
		await pulsar(p, "[data-abrir-conexion]");
		assert.deepEqual(s.llamadas.filter(l => l.op === "push").map(l => l.input.ruta), ["/unidad/u9"]);
	});

	it("la conexión a un cuaderno abre ese cuaderno", async () => {
		const nb = { ...CON_PROPUESTAS, comments: [{ ...COMENTARIO, propuestas: [{ id: "p3", tipo: "conexion", estado: "pendiente", destino: { tipo: "cuaderno", id: "n7" }, titulo: "Otro", motivo: "" }] }] } as Cuaderno;
		const s = servidor(nb);
		const p = await conOfertas(s);
		await pulsar(p, "[data-abrir-conexion]");
		assert.deepEqual(s.llamadas.filter(l => l.op === "push").map(l => l.input.ruta), ["/cuadernos/n7"]);
	});
});

describe("propuestas en un comentario atendido (12d)", () => {
	it("volver a la nota no esconde lo que el tutor ofreció y quien estudia aún no decidió", async () => {
		const atendido = { ...CON_PROPUESTAS, comments: [{ ...COMENTARIO, state: "atendido", propuestas: PROPUESTAS }] } as Cuaderno;
		const p = await conOfertas(servidor(atendido));
		const tarjeta = p.doc.querySelector('[data-margen-id="c1"]')!;
		assert.equal(tarjeta.getAttribute("data-estado"), "atendido");
		assert.deepEqual([...tarjeta.querySelectorAll("[data-propuesta]")].map(x => x.getAttribute("data-propuesta")), ["recuperacion", "hecho", "conexion"]);
	});
});

describe("dibujos del tutor (12h)", () => {
	const DIBUJO = { id: "d1", mermaid: "flowchart TD\n  A --> ", mensajeId: "m1" };
	const CON_DIBUJO = { ...COMENTARIO, kind: "dibujo", dibujos: [DIBUJO] };
	const ESPERA_RENDER = 12000;
	/** El dibujo sale de «pintando»: en linkedom Mermaid no puede medir nada, así que lo normal es el error; vale cualquier final. */
	const esperarFinal = async (p: Awaited<ReturnType<typeof montar>>) => {
		for (let t = 0; t < ESPERA_RENDER; t += 200) {
			const fig = p.doc.querySelector("[data-dibujo]");
			if (fig && fig.getAttribute("data-estado") !== "pintando") return;
			await p.esperar(200);
		}
	};

	it("«Dibújalo» pide al servidor un comentario de tipo dibujo sobre la selección y el dibujo llega bajo el párrafo", async () => {
		const s = servidor(CON_NOTA, { "comentar-cuaderno": (_i, srv) => { srv.nb = { ...srv.nb, revision: srv.nb.revision + 1, comments: [CON_DIBUJO] } as Cuaderno; return srv.nb; } });
		const p = await montar(s);
		await p.seleccionar(p.parrafos()[0]!, 1, 4);
		const boton = p.doc.querySelector('[data-pedir="dibujo"]');
		assert.ok(boton, "la barra ofrece «Dibújalo»");
		await act(async () => { boton.dispatchEvent(p.evento("mousedown")); boton.dispatchEvent(p.evento("mouseup")); });
		await p.esperar(60);
		const llamada = s.llamadas.find(l => l.op === "comentar-cuaderno")!;
		assert.equal(llamada.input.kind, "dibujo");
		assert.equal((llamada.input.anchor as { text: string }).text, "uno");
		await p.esperar(300);
		assert.ok(p.doc.querySelector('li[data-block-id="n1"] [data-dibujo]'), "el dibujo cuelga del párrafo");
	});

	it("un Mermaid que no se puede dibujar deja el error y su texto, y la página sigue escribiéndose", async () => {
		const s = servidor({ ...CON_NOTA, comments: [CON_DIBUJO] } as Cuaderno);
		const p = await montar(s);
		await esperarFinal(p);
		const fig = p.doc.querySelector("[data-dibujo]")!;
		assert.equal(fig.getAttribute("data-estado"), "error", "en linkedom no hay dónde medir: el dibujo acaba en error");
		assert.match(fig.querySelector("[data-dibujo-error] [role='alert']")?.textContent ?? "", /No se pudo dibujar/);
		assert.equal(fig.querySelector("[data-dibujo-codigo]")?.textContent, DIBUJO.mermaid);
		await p.escribir(p.parrafos()[0]!, "uno dos");
		await p.esperar(900);
		assert.deepEqual(textos(s), ["|uno dos"], "la página se guarda con normalidad");
		assert.equal(s.nb.comments?.[0]?.dibujos?.length, 1, "guardar la página no toca los dibujos");
	});

	it("quitar el dibujo llama al servidor y lo retira sin tocar el comentario ni la página", async () => {
		const s = servidor({ ...CON_NOTA, comments: [CON_DIBUJO] } as Cuaderno, {
			"quitar-dibujo": (i, srv) => {
				const { dibujos: _quitados, ...resto } = srv.nb.comments![0]! as unknown as Record<string, unknown>;
				srv.nb = { ...srv.nb, revision: srv.nb.revision + 1, comments: [resto] } as unknown as Cuaderno;
				return srv.nb;
			},
		});
		const p = await montar(s);
		await esperarFinal(p);
		const boton = p.doc.querySelector("[data-quitar-dibujo]")!;
		await act(async () => { boton.dispatchEvent(p.evento("click")); });
		await p.esperar(100);
		assert.deepEqual(s.llamadas.find(l => l.op === "quitar-dibujo")!.input, { id: "nb1", commentId: "c1", dibujoId: "d1" });
		assert.equal(p.doc.querySelector("[data-dibujo]"), null);
		assert.ok(p.doc.querySelector('[data-margen-id="c1"]'), "el comentario sigue en el margen");
		assert.deepEqual(textos(s), ["|uno"]);
	});
});

describe("dibujos del tutor: dónde se monta cada superficie (ticket 25)", () => {
	const DIBUJO = { id: "d1", mermaid: "flowchart TD A --> B", mensajeId: "m1" };
	const CON_DIBUJO = { ...COMENTARIO, kind: "dibujo", dibujos: [DIBUJO] };

	it("el dibujo se lee de Estudio por su id compuesto y cuelga de su párrafo", async () => {
		const s = servidor({ ...CON_NOTA, comments: [CON_DIBUJO] } as Cuaderno);
		const p = await montar(s);
		await p.esperar(300);
		const lectura = s.llamadas.find(l => l.op === "superficie")!;
		assert.deepEqual(lectura.input, { componente: "DibujoDelTutor", id: "nb1:c1:d1" });
		assert.ok(p.doc.querySelector('li[data-block-id="n1"] [data-a2ui-surface="DibujoDelTutor:nb1:c1:d1"] [data-dibujo]'));
		assert.equal(p.doc.querySelector('li[data-block-id="n2"] [data-dibujo]'), null);
	});

	it("con el hilo abierto, el dibujo sale también bajo el mensaje del tutor que lo trajo", async () => {
		const s = servidor({ ...CON_NOTA, comments: [CON_DIBUJO] } as Cuaderno);
		const p = await montar(s);
		await p.esperar(300);
		const abrir = p.doc.querySelector("[data-abrir-hilo]")!;
		await act(async () => { abrir.dispatchEvent(p.evento("click")); });
		await p.esperar(300);
		assert.ok(p.doc.querySelector('[data-hilo="c1"] li[data-rol="tutor"] [data-dibujo]'), "bajo su mensaje");
		assert.ok(p.doc.querySelector('li[data-block-id="n1"] [data-dibujo]'), "y bajo el párrafo");
	});

	it("la firma es la vigente del personaje, no la que el comentario copió, y el alto máximo depende de dónde cuelga", async () => {
		const s = servidor({ ...CON_NOTA, comments: [{ ...CON_DIBUJO, persona: "profesor", firma: "Antigua" }] } as Cuaderno);
		const p = await montar(s);
		await p.esperar(400);
		const enPagina = p.doc.querySelector('li[data-block-id="n1"] [data-dibujo]')!;
		assert.equal(enPagina.querySelector("[data-firma]")!.textContent, "Profesor");
		assert.match(enPagina.closest("[class*='28rem']")?.className ?? "", /28rem/, "bajo el párrafo, la columna ancha");
		const abrir = p.doc.querySelector("[data-abrir-hilo]")!;
		await act(async () => { abrir.dispatchEvent(p.evento("click")); });
		await p.esperar(300);
		const enHilo = p.doc.querySelector('[data-hilo="c1"] [data-dibujo]')!;
		assert.equal(enHilo.querySelector("[data-firma]")!.textContent, "Profesor");
		assert.equal(enHilo.closest("[class*='28rem']"), null, "en el hilo, el margen");
	});

	it("un comentario descartado se lleva su dibujo", async () => {
		const s = servidor({ ...CON_NOTA, comments: [{ ...CON_DIBUJO, state: "descartado" }] } as Cuaderno);
		const p = await montar(s);
		await p.esperar(300);
		assert.equal(p.doc.querySelector("[data-dibujo]"), null);
	});
});

describe("escuchar al tutor (12j)", () => {
	class Frase { text: string; lang = ""; voice: unknown = null; onstart = null; onend: (() => void) | null = null; onerror = null; constructor(text: string) { this.text = text; } }
	let dicho: Frase[] = [];
	let cancelaciones = 0;
	beforeEach(() => {
		almacenLocal.clear(); dicho = []; cancelaciones = 0;
		Object.assign(globalThis, {
			SpeechSynthesisUtterance: Frase,
			speechSynthesis: {
				getVoices: () => [{ name: "Helena", lang: "es-ES", localService: true, default: true, voiceURI: "Helena" }],
				speak: (f: Frase) => { dicho.push(f); }, cancel: () => { cancelaciones++; }, addEventListener() {}, removeEventListener() {},
			},
		});
	});
	afterEach(() => { Reflect.deleteProperty(globalThis, "speechSynthesis"); Reflect.deleteProperty(globalThis, "SpeechSynthesisUtterance"); });

	async function preguntar(p: Awaited<ReturnType<typeof montar>>) {
		await p.seleccionar(p.parrafos()[0]!, 1, 4);
		const boton = p.doc.querySelector('[data-pedir="pregunta"]');
		assert.ok(boton, "con texto seleccionado aparece la barra");
		await act(async () => { boton.dispatchEvent(p.evento("mousedown")); boton.dispatchEvent(p.evento("mouseup")); });
	}
	const respuesta = (srv: Servidor) => { srv.nb = { ...srv.nb, revision: srv.nb.revision + 1, comments: [COMENTARIO] } as Cuaderno; return srv.nb; };
	// La casilla «Leer en voz alta» vive en el menú «⋯», que Radix no pinta abierto sobre linkedom: encender es lo que la casilla
	// recuerda, el interruptor guardado en el navegador para este cuaderno.
	const encender = () => { almacenLocal.set("estudio.cuaderno.escuchar.nb1", "1"); };

	it("el cuaderno nuevo abre con Escuchar apagado y sin leer nada, y la cabecera no lleva su interruptor", async () => {
		const s = servidor(CON_NOTA);
		const p = await montar(s);
		assert.equal(p.doc.querySelector("[data-escuchar-interruptor]"), null, "es una casilla del menú «⋯»");
		assert.ok(p.doc.querySelector("[data-mas-acciones]"));
		assert.equal(almacenLocal.get("estudio.cuaderno.escuchar.nb1"), undefined);
		assert.equal(dicho.length, 0);
	});

	it("encendido, la respuesta nueva del tutor se lee y escribir en la página la detiene", async () => {
		const s = servidor(CON_NOTA, { "comentar-cuaderno": (_i, srv) => respuesta(srv) });
		encender();
		const p = await montar(s);
		await preguntar(p);
		await p.esperar(50);
		assert.deepEqual(dicho.map(d => d.text), ["¿Por qué uno?"]);
		const antes = cancelaciones;
		await p.escribir(p.parrafos()[0]!, "uno dos");
		assert.ok(cancelaciones > antes, "escribir detiene la lectura");
	});

	it("apagado, la respuesta del tutor no se lee, pero su botón sí la lee", async () => {
		const s = servidor(CON_NOTA, { "comentar-cuaderno": (_i, srv) => respuesta(srv) });
		const p = await montar(s);
		await preguntar(p);
		await p.esperar(50);
		assert.equal(dicho.length, 0);
		const boton = p.doc.querySelector('[data-margen-id="c1"] [data-escuchar-mensaje="m1"]');
		assert.ok(boton, "la tarjeta del margen trae su botón");
		await act(async () => { boton.dispatchEvent(p.evento("click")); });
		await p.esperar(10);
		assert.deepEqual(dicho.map(d => d.text), ["¿Por qué uno?"]);
	});

	it("recargar un cuaderno con Escuchar encendido sigue encendido y no lee los comentarios que ya tenía", async () => {
		const nb = { ...CON_NOTA, revision: 2, comments: [COMENTARIO] } as Cuaderno;
		almacenLocal.set("estudio.cuaderno.escuchar.nb1", "1");
		const p = await montar(servidor(nb));
		await p.esperar(50);
		assert.equal(dicho.length, 0);
	});

	it("la respuesta del tutor en un hilo se lee, y escribir en el campo del hilo la detiene", async () => {
		const nb = { ...CON_NOTA, revision: 2, comments: [COMENTARIO] } as Cuaderno;
		almacenLocal.set("estudio.cuaderno.escuchar.nb1", "1");
		const s = servidor(nb, {
			"responder-comentario": (i, srv) => { srv.nb = { ...srv.nb, revision: srv.nb.revision + 1, comments: [{ ...COMENTARIO, thread: [...COMENTARIO.thread, { id: "m2", role: "estudiante", text: i.text, at: T }] }] } as Cuaderno; return srv.nb; },
			"contestar-comentario": (_i, srv) => { srv.nb = { ...srv.nb, revision: srv.nb.revision + 1, comments: [{ ...COMENTARIO, thread: [...COMENTARIO.thread, { id: "m2", role: "estudiante", text: "porque sí", at: T }, { id: "m3", role: "tutor", text: "Entonces, ¿qué cambia?", at: T }] }] } as Cuaderno; return srv.nb; },
		});
		const p = await montar(s);
		await act(async () => { p.doc.querySelector('[data-margen-id="c1"] [data-abrir-hilo]')!.dispatchEvent(p.evento("click")); });
		await p.escribir(p.campo("respuesta-hilo"), "porque sí");
		await act(async () => { p.doc.querySelector("[data-hilo-enviar]")!.dispatchEvent(p.evento("click")); });
		await p.esperar(80);
		assert.deepEqual(dicho.map(d => d.text), ["Entonces, ¿qué cambia?"]);
		const antes = cancelaciones;
		await p.escribir(p.campo("respuesta-hilo"), "otra cosa");
		assert.ok(cancelaciones > antes, "escribir en el hilo también detiene la lectura");
	});
});

/* ---------- Estado de las notas ? y ⚠ (marcas propias, ticket 03) ---------- */

type Pagina = Awaited<ReturnType<typeof montar>>;
type BloqueNota = Extract<Cuaderno["blocks"][number], { kind: "nota" }>;
const nota = (id: string, symbol: BloqueNota["symbol"], text: string, extra: Partial<BloqueNota> = {}): BloqueNota => ({ id, kind: "nota", symbol, text, locator: "", quote: "", ...extra });
const CON_DUDAS: Cuaderno = { ...CUADERNO, blocks: [nota("n1", "?", "¿por qué?"), nota("n2", null, "otra")] };

/** Lo que hace el servidor con una nota: comprueba la revisión, cambia solo esa nota y sube la revisión. */
const sobreNota = (srv: Servidor, i: Record<string, unknown>, cambio: (b: BloqueNota) => BloqueNota) => {
	if (i.expectedRevision !== srv.nb.revision) throw new Error("El cuaderno cambió mientras tanto: vuelve a abrirlo.");
	srv.nb = { ...srv.nb, revision: srv.nb.revision + 1, blocks: srv.nb.blocks.map(b => (b.id === i.blockId && b.kind === "nota" ? cambio(b) : b)) };
	return srv.nb;
};
const resuelta = (b: BloqueNota, resolucion: string): BloqueNota => ({ ...b, estado: "resuelta", resolucion });
const OPS_NOTA: Record<string, Operacion> = {
	"resolver-nota": (i, srv) => sobreNota(srv, i, b => resuelta(b, i.resolucion as string)),
	"reabrir-nota": (i, srv) => sobreNota(srv, i, b => ({ ...b, estado: "abierta" })),
	"enlazar-nota": (i, srv) => sobreNota(srv, i, b => { const { contrasta: _quitado, ...sin } = b; return i.contrasta ? { ...sin, contrasta: i.contrasta as BloqueNota["contrasta"] } : sin; }),
};
const aNota = (srv: Servidor, id: string) => srv.nb.blocks.find(b => b.id === id) as BloqueNota;
const operaciones = (srv: Servidor, op: string) => srv.llamadas.filter(l => l.op === op);

/** Escribe en un `input` (el de la resolución, el de la búsqueda) por el mismo camino que `escribir` usa con los `textarea`. */
async function teclear(p: Pagina, selector: string, valor: string) {
	const el = p.doc.querySelector<HTMLInputElement>(selector)!;
	const colocar = Object.getOwnPropertyDescriptor((p.dom.window as unknown as { HTMLInputElement: { prototype: object } }).HTMLInputElement.prototype, "value")!.set!;
	await act(async () => { p.enfocado.el = el; el.dispatchEvent(p.evento("focusin")); colocar.call(el, valor); el.dispatchEvent(p.evento("keyup")); });
}
/** «Resolver», escribir la línea y guardarla. */
async function resolver(p: Pagina, linea: string) {
	await pulsar(p, "[data-resolver]");
	await teclear(p, 'input[name="resolucion"]', linea);
	await pulsar(p, "[data-guardar-resolucion]");
}

describe("estado de las notas ? y ⚠ (marcas propias 03)", () => {
	it("solo las notas con ? o ⚠ enseñan su estado, y «Contrasta con…» solo las de pasaje", async () => {
		const s = servidor({ ...CUADERNO, blocks: [nota("n1", "?", "duda"), nota("n2", "⚠", "ojo"), nota("n3", "I", "idea"), nota("n4", null, "texto"), nota("n5", "?", "duda de un pasaje", { quote: "una cita", locator: "p. 2" })] }, OPS_NOTA);
		const p = await montar(s);
		assert.deepEqual([...p.doc.querySelectorAll("[data-estado-nota]")].map(x => x.closest("li")!.getAttribute("data-block-id")), ["n1", "n2", "n5"]);
		assert.equal(p.doc.querySelector("[data-estado-etiqueta]"), null, "una nota abierta no escribe «Abierta»");
		assert.ok(![...p.doc.querySelectorAll('[data-estado-nota="abierta"]')].some(x => /Abierta/.test(x.textContent ?? "")), "ni en su texto");
		assert.deepEqual([...p.doc.querySelectorAll("[data-contrasta-con]")].map(x => x.closest("li")!.getAttribute("data-block-id")), ["n5"]);
		assert.ok(![...p.doc.querySelectorAll("[data-estado-nota]")].some(x => /[·:]/.test(x.textContent ?? "")), "sin «·» ni dos puntos de etiqueta");
	});

	it("en una nota con cita, la cita va antes que el estado de la nota", async () => {
		const s = servidor({ ...CUADERNO, blocks: [nota("n1", "?", "duda de un pasaje", { quote: "una cita", locator: "p. 2" })] }, OPS_NOTA);
		const p = await montar(s);
		const li = p.doc.querySelector('li[data-block-id="n1"]')!;
		// El orden del documento se lee recorriendo el bloque: `compareDocumentPosition` de linkedom solo compara profundidades.
		const orden = [...li.querySelectorAll("*")];
		const cita = orden.find(el => el.tagName === "BLOCKQUOTE" && /una cita/.test(el.textContent ?? ""));
		const estado = orden.find(el => el.hasAttribute("data-estado-nota"));
		assert.ok(cita && estado, "la nota tiene su cita y su estado");
		assert.ok(orden.indexOf(cita) < orden.indexOf(estado), "la cita precede al estado en el documento");
		assert.ok(!cita.contains(estado) && !estado.contains(cita), "y ninguno contiene al otro");
	});

	it("los controles de una nota abierta están en la página pero solo se ven con el ratón encima o el foco dentro, y siguen llegando por teclado", async () => {
		const s = servidor({ ...CUADERNO, blocks: [nota("n1", "?", "duda de un pasaje", { quote: "una cita", locator: "p. 2" })] }, OPS_NOTA);
		const p = await montar(s);
		const botones = [...p.doc.querySelectorAll<HTMLElement>("[data-controles-nota] button")];
		assert.deepEqual(botones.map(b => b.textContent), ["Resolver", "Contrasta con…"]);
		for (const b of botones) {
			const clases = (b.getAttribute("class") ?? "").split(/\s+/);
			assert.ok(clases.includes("opacity-0"), `${b.textContent} parte escondido`);
			assert.ok(clases.includes("group-hover:opacity-100"), `${b.textContent} aparece con el ratón en la nota`);
			assert.ok(clases.includes("group-focus-within:opacity-100"), `${b.textContent} aparece con el foco en la nota`);
			assert.ok(clases.includes("focus-visible:opacity-100"), `${b.textContent} aparece al llegar con el teclado`);
			assert.ok(!b.hasAttribute("hidden") && !b.hasAttribute("disabled") && b.getAttribute("tabindex") !== "-1", `${b.textContent} sigue en el orden del teclado`);
		}
		assert.ok(p.doc.querySelector("[data-estado-nota]")!.closest("li")!.classList.contains("group"), "el grupo es el bloque de la nota, el mismo que enseña el asa");
	});

	it("la resolución va en un párrafo aparte, con una línea de éxito del tema y sin valores sueltos", async () => {
		const s = servidor(CON_DUDAS, OPS_NOTA);
		const p = await montar(s);
		await resolver(p, "Ya está");
		await p.esperar(30);
		const r = p.doc.querySelector("[data-resolucion]")!;
		assert.equal(r.tagName, "P");
		const clases = (r.getAttribute("class") ?? "").split(/\s+/);
		assert.ok(clases.includes("border-l-2") && clases.includes("border-success!"), "línea a la izquierda en el color de éxito (con «!» porque el `* { border-color }` de globals.css le gana a las utilidades)");
		assert.ok(!r.hasAttribute("style") && !/\[\d+px\]|#[0-9a-f]{3,6}/i.test(r.getAttribute("class") ?? ""), "ni estilos en línea ni medidas o colores sueltos");
		assert.ok(r.parentElement!.closest("li")!.querySelector('[data-campo="texto"]')!.contains(r) === false, "no está dentro del texto de la nota");
		const reabrir = p.doc.querySelector("[data-reabrir]")!;
		assert.ok((reabrir.getAttribute("class") ?? "").split(/\s+/).includes("group-hover:opacity-100"), "«Reabrir» sigue la regla de los controles");
	});

	it("«Resolver» abre una línea; al guardarla la resolución se ve bajo la nota, aparte de su texto, y ofrece «Reabrir»", async () => {
		const s = servidor(CON_DUDAS, OPS_NOTA);
		const p = await montar(s);
		await pulsar(p, "[data-resolver]");
		assert.ok(p.doc.querySelector('input[name="resolucion"]'));
		assert.equal(p.doc.querySelector<HTMLButtonElement>("[data-guardar-resolucion]")!.disabled, true, "sin línea no se guarda");
		await teclear(p, 'input[name="resolucion"]', "Lo explica la p. 4");
		await pulsar(p, "[data-guardar-resolucion]");
		await p.esperar(30);
		assert.deepEqual(operaciones(s, "resolver-nota").map(l => l.input), [{ notebookId: "nb1", blockId: "n1", expectedRevision: 1, resolucion: "Lo explica la p. 4" }]);
		assert.equal(p.doc.querySelector("[data-resolucion]")!.textContent, "Lo explica la p. 4");
		assert.equal(p.doc.querySelector("[data-estado-etiqueta]"), null, "con la resolución a la vista no hace falta decir «Resuelta»");
		assert.equal(p.doc.querySelector('[data-estado-nota="resuelta"]')!.getAttribute("aria-label"), "Nota resuelta", "pero los lectores de pantalla lo saben");
		assert.ok(p.doc.querySelector("[data-reabrir]"));
		assert.equal(p.doc.querySelector('input[name="resolucion"]'), null);
		assert.deepEqual(p.vistos(), ["? ¿por qué?", "otra"], "el texto de la nota no cambia");
		assert.equal(aNota(s, "n1").text, "¿por qué?");
		assert.equal(guardados(s).length, 0, "resolver no reescribe la página");
	});

	it("«Reabrir» deja la nota abierta y la resolución sobrevive a recargar y a editar otro párrafo", async () => {
		const s = servidor(CON_DUDAS, OPS_NOTA);
		let p = await montar(s);
		await resolver(p, "Ya está");
		await p.esperar(30);
		await desmontar();
		p = await montar(s);
		assert.equal(p.doc.querySelector("[data-resolucion]")!.textContent, "Ya está", "tras recargar");
		await p.escribir(p.parrafos()[1]!, "otra cosa");
		await p.esperar(900);
		assert.equal(aNota(s, "n2").text, "otra cosa");
		assert.equal(aNota(s, "n1").estado, "resuelta", "editar otro párrafo no toca el estado");
		assert.equal(aNota(s, "n1").resolucion, "Ya está");
		await pulsar(p, "[data-reabrir]");
		await p.esperar(30);
		assert.equal(p.doc.querySelector("[data-estado-nota]")!.getAttribute("data-estado-nota"), "abierta");
		assert.equal(p.doc.querySelector("[data-resolucion]"), null, "abierta, la resolución anterior no se enseña");
		assert.equal(aNota(s, "n1").estado, "abierta");
		assert.equal(aNota(s, "n1").text, "¿por qué?");
	});

	it("carrera: se resuelve la nota mientras un guardado va en vuelo y el estado sobrevive al guardado y a los siguientes", async () => {
		const g = puerta();
		let n = 0;
		const s = servidor(CON_DUDAS, { ...OPS_NOTA, "guardar-cuaderno": async (i, srv) => { if (++n === 1) await g.espera; return srv.defecto["guardar-cuaderno"]!(i, srv); } });
		const p = await montar(s);
		await p.escribir(p.parrafos()[0]!, "? ¿por qué? y más");
		await p.esperar(800);
		assert.equal(guardados(s).length, 1, "el guardado está en vuelo");
		await resolver(p, "Era el enunciado");
		g.soltar();
		await p.esperar(100);
		assert.deepEqual(s.llamadas.filter(l => l.op === "guardar-cuaderno" || l.op === "resolver-nota").map(l => [l.op, l.input.expectedRevision]), [["guardar-cuaderno", 1], ["resolver-nota", 2]], "la resolución espera al guardado y parte de su revisión");
		assert.equal(aNota(s, "n1").estado, "resuelta");
		assert.equal(aNota(s, "n1").text, "¿por qué? y más");
		await p.escribir(p.parrafos()[0]!, "? ¿por qué? y todavía más");
		await p.escribir(p.parrafos()[1]!, "otra cosa");
		await p.esperar(900);
		const ultimo = guardados(s).at(-1)!.input.blocks as Cuaderno["blocks"];
		assert.equal((ultimo[0] as BloqueNota).resolucion, "Era el enunciado", "lo que se envía lleva la resolución");
		assert.equal(aNota(s, "n1").estado, "resuelta");
		assert.equal(aNota(s, "n1").resolucion, "Era el enunciado");
		assert.equal(aNota(s, "n1").text, "¿por qué? y todavía más");
		assert.equal(p.estadoGuardado(), "guardado");
	});

	it("carrera: otro camino resuelve la nota a mitad de un guardado con bloques viejos y el reintento parte del servidor, con solo los textos de quien estudia encima", async () => {
		let n = 0;
		const s = servidor(CON_DUDAS, { "guardar-cuaderno": (i, srv) => {
			// El servidor resuelve la nota (subiendo la revisión) justo antes de que llegue el guardado de la copia vieja.
			if (++n === 1) srv.nb = { ...srv.nb, revision: 2, blocks: srv.nb.blocks.map(b => (b.id === "n1" ? resuelta(b as BloqueNota, "Ya resuelta") : b)) };
			return srv.defecto["guardar-cuaderno"]!(i, srv);
		} });
		const p = await montar(s);
		await p.escribir(p.parrafos()[0]!, "? ¿por qué? y más");
		await p.esperar(900);
		assert.deepEqual(guardados(s).map(l => l.input.expectedRevision), [1, 2], "el primero chocó y el repetido lleva la revisión que subió la resolución");
		assert.equal(aNota(s, "n1").estado, "resuelta", "el guardado con bloques viejos no borró el estado");
		assert.equal(aNota(s, "n1").resolucion, "Ya resuelta");
		assert.equal(aNota(s, "n1").text, "¿por qué? y más", "y el texto de quien estudia quedó encima");
		assert.equal(p.doc.querySelector("[data-resolucion]")!.textContent, "Ya resuelta", "la página enseña lo que dice el servidor");
		assert.equal(p.estadoGuardado(), "guardado");
	});

	it("si falla la resolución, la línea sigue abierta y el indicador dice por qué", async () => {
		const s = servidor(CON_DUDAS, { ...OPS_NOTA, "resolver-nota": () => { throw new Error("Solo las notas con ? o ⚠ tienen estado"); } });
		const p = await montar(s);
		await resolver(p, "Ya está");
		await p.esperar(30);
		assert.ok(p.doc.querySelector('input[name="resolucion"]'), "se puede reintentar");
		assert.equal(p.estadoGuardado(), "error");
		assert.equal(p.doc.querySelector("[data-resolucion]"), null);
	});
});

describe("«Contrasta con…» (marcas propias 03)", () => {
	const PASAJE = nota("n1", "?", "¿y los negativos?", { quote: "Dijkstra no admite pesos negativos", locator: "p. 3" });
	const FUENTE: Cuaderno = { ...CUADERNO, kind: "fuente", title: "Caminos mínimos", blocks: [PASAJE, nota("n2", null, "", { quote: "Otra cita del mismo cuaderno", locator: "p. 4" })] };
	const OTRA: Cuaderno = { ...CUADERNO, id: "f2", kind: "fuente", title: "Redes de flujo", blocks: [nota("p2", null, "", { quote: "Bellman-Ford sí los admite", locator: "p. 9" }), nota("p3", "?", "duda", { quote: "Una duda con cita" })] };
	const LIBRE: Cuaderno = { ...CUADERNO, id: "l1", title: "Mis apuntes", blocks: [nota("x1", null, "texto", { quote: "No es de una fuente" })] };
	const ops = { ...OPS_NOTA, cuadernos: (_i: unknown, srv: Servidor) => [srv.nb, OTRA, LIBRE] };

	it("ofrece los otros pasajes de las notas de fuente del espacio, por su cita y su fuente, y se filtran al escribir", async () => {
		const s = servidor(FUENTE, ops);
		const p = await montar(s);
		await pulsar(p, "[data-contrasta-con]");
		const lista = () => [...p.doc.querySelectorAll("[data-elegir-pasaje]")].map(b => b.textContent);
		assert.deepEqual(lista(), ["Otra cita del mismo cuadernoCaminos mínimos, p. 4", "Bellman-Ford sí los admiteRedes de flujo, p. 9", "Una duda con citaRedes de flujo"], "ni ella misma ni los cuadernos que no son de fuente");
		await teclear(p, 'input[name="busqueda-pasaje"]', "bellman");
		assert.deepEqual(lista(), ["Bellman-Ford sí los admiteRedes de flujo, p. 9"]);
	});

	it("el selector es un desplegable flotante fuera de la página, con buscador, que se cierra al elegir", async () => {
		const s = servidor(FUENTE, ops);
		const p = await montar(s);
		assert.equal(p.doc.querySelector("[data-selector-pasajes]"), null, "cerrado no hay nada");
		const alturaAntes = p.doc.querySelectorAll("li").length;
		await pulsar(p, "[data-contrasta-con]");
		const caja = p.doc.querySelector("[data-selector-pasajes]")!;
		assert.equal(caja.getAttribute("data-slot"), "popover-content");
		assert.ok(caja.closest("li") === null, "no va dentro de la página: no la mueve");
		assert.equal(p.doc.querySelectorAll("li").length, alturaAntes, "no añade bloques");
		assert.ok(caja.querySelector('input[name="busqueda-pasaje"]'), "conserva el buscador");
		assert.equal(p.doc.querySelector("[data-contrasta-con]")!.getAttribute("data-state"), "open", "su botón no se esconde mientras está abierto");
		await pulsar(p, '[data-elegir-pasaje="f2/p2"]');
		await p.esperar(30);
		assert.equal(p.doc.querySelector("[data-selector-pasajes]"), null, "elegir lo cierra");
	});

	it("pulsar el pasaje enlazado abre el lector en su página; sin página o sin documento, su cuaderno", async () => {
		const enlace = { contrasta: { notebookId: "f2", blockId: "p2" } };
		const abrir = async (otra: Cuaderno) => {
			const s = servidor({ ...FUENTE, blocks: [{ ...PASAJE, ...enlace }, FUENTE.blocks[1]!] }, { ...ops, cuadernos: (_i: unknown, srv: Servidor) => [srv.nb, otra] });
			const p = await montar(s);
			await pulsar(p, "[data-abrir-contrasta]");
			const rutas = operaciones(s, "push").map(l => l.input.ruta);
			await desmontar();
			return rutas;
		};
		const bloques = (locator: string) => [nota("p2", null, "", { quote: "Bellman-Ford sí los admite", locator })];
		assert.deepEqual(await abrir({ ...OTRA, documentId: "doc 9", blocks: bloques("p. 9") }), ["/biblioteca/doc%209?pagina=9"]);
		assert.deepEqual(await abrir({ ...OTRA, documentId: "doc9", blocks: bloques("cap. 2") }), ["/cuadernos/f2"], "sin página");
		assert.deepEqual(await abrir({ ...OTRA, documentId: null, blocks: bloques("p. 9") }), ["/cuadernos/f2"], "sin documento");
	});

	it("elegir un pasaje enlaza la nota: se ve su cita, se abre y se puede quitar, sin tocar el texto de la nota", async () => {
		const s = servidor(FUENTE, ops);
		const p = await montar(s);
		await pulsar(p, "[data-contrasta-con]");
		await pulsar(p, '[data-elegir-pasaje="f2/p2"]');
		await p.esperar(30);
		assert.deepEqual(operaciones(s, "enlazar-nota").map(l => l.input), [{ notebookId: "nb1", blockId: "n1", expectedRevision: 1, contrasta: { notebookId: "f2", blockId: "p2" } }]);
		assert.equal(p.doc.querySelector("[data-abrir-contrasta]")!.textContent, "Bellman-Ford sí los admite");
		assert.equal(p.doc.querySelector("[data-fuente-contrasta]")!.textContent, "Redes de flujo, p. 9");
		assert.equal(p.doc.querySelector("[data-contrasta-con]"), null, "ya está enlazada");
		assert.equal(aNota(s, "n1").text, "¿y los negativos?");
		assert.equal(aNota(s, "n1").quote, "Dijkstra no admite pesos negativos");
		await pulsar(p, "[data-abrir-contrasta]");
		assert.deepEqual(operaciones(s, "push").map(l => l.input.ruta), ["/cuadernos/f2"]);
		await pulsar(p, "[data-quitar-contrasta]");
		await p.esperar(30);
		assert.equal(operaciones(s, "enlazar-nota").at(-1)!.input.contrasta, null);
		assert.equal(p.doc.querySelector("[data-contrasta]"), null);
		assert.ok(p.doc.querySelector("[data-contrasta-con]"));
		assert.equal(aNota(s, "n1").contrasta, undefined);
		assert.equal(aNota(s, "n1").text, "¿y los negativos?");
	});

	it("el enlace sobrevive a editar la nota y a recargar; si el pasaje ya no existe lo dice", async () => {
		const s = servidor({ ...FUENTE, blocks: [{ ...PASAJE, contrasta: { notebookId: "f2", blockId: "p2" } }, FUENTE.blocks[1]!] }, ops);
		let p = await montar(s);
		await p.escribir(p.parrafos()[0]!, "? ¿y los negativos? sí");
		await p.esperar(900);
		assert.deepEqual(aNota(s, "n1").contrasta, { notebookId: "f2", blockId: "p2" });
		assert.equal(aNota(s, "n1").text, "¿y los negativos? sí");
		await desmontar();
		const sin = servidor({ ...s.nb }, { ...ops, cuadernos: (_i: unknown, srv: Servidor) => [srv.nb] });
		p = await montar(sin);
		assert.match(p.doc.querySelector("[data-contrasta-perdido]")!.textContent!, /ya no está/);
		assert.ok(p.doc.querySelector("[data-quitar-contrasta]"), "y se puede quitar");
	});

	it("sin otros pasajes lo dice", async () => {
		const s = servidor(FUENTE, { ...OPS_NOTA, cuadernos: (_i: unknown, srv: Servidor) => [{ ...srv.nb, blocks: [PASAJE] }] });
		const p = await montar(s);
		await pulsar(p, "[data-contrasta-con]");
		assert.match(p.doc.querySelector("[data-sin-pasajes]")!.textContent!, /Todavía no hay otros pasajes/);
	});
});

describe("ruta de un pasaje (marcas propias 03)", () => {
	it("el pasaje trae el documento de su cuaderno y la página sale de su localizador", () => {
		const fuente: Cuaderno = { ...CUADERNO, id: "f1", kind: "fuente", title: "Caminos", documentId: "d1", blocks: [nota("p1", null, "", { quote: "cita", locator: "p. 12" })] };
		const [pasaje] = pasajesDe([fuente, { ...CUADERNO, blocks: [nota("x", null, "", { quote: "no cuenta" })] }]);
		assert.deepEqual(pasaje, { notebookId: "f1", blockId: "p1", cita: "cita", localizador: "p. 12", fuente: "Caminos", documentId: "d1" });
		assert.equal(rutaDePasaje(pasaje!), "/biblioteca/d1?pagina=12");
		assert.deepEqual(["p. 4", "P. 4", "pp. 4-5", "cap. 2", "", "p. 0"].map(paginaDeLocalizador), [4, 4, 4, null, null, null]);
	});
});
