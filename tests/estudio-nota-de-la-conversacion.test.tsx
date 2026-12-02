/**
 * «Resolver la nota» desde la conversación (marcas propias, ticket 07): la línea bajo la tarjeta de contexto, montada sobre linkedom
 * con un servidor de mentira detrás de `fetch`. Nota abierta, resuelta, borrada o sin símbolo con estado; la operación con la
 * revisión que haya, el reintento tras un choque y el error cuando vuelve a fallar. Ningún modelo: el cliente es el de Estudio.
 */
import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
import "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { NotaDeLaConversacion } from "../components/estudio/nota-de-la-conversacion.tsx";
import type { Cuaderno } from "../components/estudio/cuadernos.ts";
import { instalarProseMirror } from "./helpers/prosemirror-dom.ts";

type BloqueNota = Extract<Cuaderno["blocks"][number], { kind: "nota" }>;
type Operacion = (input: Record<string, unknown>, s: Servidor) => unknown;
interface Servidor { nb: Cuaderno; llamadas: { op: string; input: Record<string, unknown> }[]; ops: Record<string, Operacion> }

const nota = (id: string, symbol: BloqueNota["symbol"], text: string, extra: Partial<BloqueNota> = {}): BloqueNota => ({ id, kind: "nota", symbol, text, locator: "", quote: "", ...extra });
const cuaderno = (blocks: BloqueNota[], revision = 1): Cuaderno => ({
	id: "nb1", revision, title: "Notas", kind: "libre", unitId: null, documentId: null, blocks, createdAt: "2026-11-17T10:00:00.000Z", updatedAt: "2026-11-17T10:00:00.000Z", areaId: null,
});
const CONFLICTO = "Esto cambió mientras tanto: vuelve a cargarlo e inténtalo de nuevo";

/** Lo que hace `resolver-nota` en el servidor: comprueba la revisión, cambia solo esa nota y la sube. */
const resolverEnServidor: Operacion = (i, s) => {
	if (i.expectedRevision !== s.nb.revision) throw new Error(CONFLICTO);
	s.nb = { ...s.nb, revision: s.nb.revision + 1, blocks: s.nb.blocks.map(b => (b.id === i.blockId && b.kind === "nota" ? { ...b, estado: "resuelta" as const, resolucion: i.resolucion as string } : b)) };
	return s.nb;
};
const servidor = (nb: Cuaderno, ops: Record<string, Operacion> = {}): Servidor => {
	const s: Servidor = { nb, llamadas: [], ops: {} };
	s.ops = { cuadernos: () => [s.nb], "resolver-nota": resolverEnServidor, ...ops };
	return s;
};
const operaciones = (s: Servidor, op: string) => s.llamadas.filter(l => l.op === op);

let root: Root | null = null;
let restore: (() => void) | null = null;
const desmontar = async () => {
	if (root) await act(async () => { root!.unmount(); });
	root = null;
	restore?.();
	restore = null;
};
afterEach(desmontar);

async function montar(s: Servidor, ref = { notebookId: "nb1", blockId: "n1" }) {
	const dom = parseHTML("<html><head></head><body><div id='root'></div></body></html>");
	const w = dom.window as unknown as Record<string, unknown> & { HTMLElement: typeof HTMLElement };
	const globals: Record<string, unknown> = {
		window: dom.window, document: dom.document, HTMLElement: w.HTMLElement, Element: w.Element, Node: w.Node, IS_REACT_ACT_ENVIRONMENT: true, ...instalarProseMirror(dom),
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
	restore = () => { for (const [key, d] of saved) { if (d) Object.defineProperty(globalThis, key, d); else Reflect.deleteProperty(globalThis, key); } };
	Object.assign(w.HTMLElement.prototype, { focus() {}, attachEvent() {}, detachEvent() {}, getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; } });
	const router = { bfcacheId: "x", back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push(ruta: string) { s.llamadas.push({ op: "push", input: { ruta } }); }, replace() {}, async prefetch() {} };
	const enfocado: { el: Element | null } = { el: null };
	Object.defineProperty(dom.document, "activeElement", { get: () => enfocado.el ?? dom.document.body, configurable: true });
	root = createRoot(dom.document.querySelector("#root")!);
	await act(async () => { root!.render(<AppRouterContext.Provider value={router}><NotaDeLaConversacion nota={ref} /></AppRouterContext.Provider>); });
	await act(async () => { await new Promise<void>(r => setTimeout(r, 10)); });
	const doc = dom.document;
	const evento = (tipo: string, extra: Record<string, unknown> = {}) =>
		Object.assign(new (dom.window as unknown as { Event: typeof Event }).Event(tipo, { bubbles: true, cancelable: true }), { key: "", detail: 1, button: 0, ...extra });
	const pulsar = (selector: string) => act(async () => { doc.querySelector<HTMLElement>(selector)!.dispatchEvent(evento("click")); });
	const teclear = async (valor: string) => {
		const el = doc.querySelector<HTMLInputElement>('input[name="resolucion"]')!;
		const colocar = Object.getOwnPropertyDescriptor((dom.window as unknown as { HTMLInputElement: { prototype: object } }).HTMLInputElement.prototype, "value")!.set!;
		// linkedom no sabe del evento `input`: React sigue el valor desde `focusin` y lo lee en `keyup`, como con un navegador antiguo.
		await act(async () => { enfocado.el = el; el.dispatchEvent(evento("focusin")); colocar.call(el, valor); el.dispatchEvent(evento("keyup")); });
	};
	const linea = () => doc.querySelector('[data-testid="nota-de-la-conversacion"]');
	return { doc, pulsar, teclear, linea };
}

describe("la nota de la conversación", () => {
	it("con la nota abierta, dice de qué nota viene con su texto y ofrece «Resolver la nota»", async () => {
		const s = servidor(cuaderno([nota("n1", "?", "¿Y si hay empates en la cola?")]));
		const p = await montar(s);
		assert.ok(p.linea());
		assert.match(p.linea()!.textContent!, /Viene de tu nota «¿Y si hay empates en la cola\?»/);
		assert.equal(p.doc.querySelector("[data-resolver-nota]")!.textContent, "Resolver la nota");
		assert.ok(!p.doc.querySelector("[data-resolver-linea]"), "la línea de resolución no está abierta hasta pulsar");
		assert.equal(operaciones(s, "cuadernos").length, 1);
	});

	it("recorta el texto de una nota larga", async () => {
		const p = await montar(servidor(cuaderno([nota("n1", "⚠", "palabra ".repeat(40))])));
		const texto = p.doc.querySelector("[data-texto-nota]")!.textContent!;
		assert.ok(texto.length <= 81 && texto.endsWith("…"));
	});

	it("«Resolver la nota» abre la línea vacía, sin texto sugerido; guardar llama a resolver-nota con la revisión actual y deja la nota resuelta", async () => {
		const s = servidor(cuaderno([nota("n1", "?", "¿por qué?")], 4));
		const p = await montar(s);
		await p.pulsar("[data-resolver-nota]");
		const campo = p.doc.querySelector<HTMLInputElement>('input[name="resolucion"]')!;
		assert.ok(campo);
		assert.equal(campo.value, "");
		assert.equal(p.doc.querySelector<HTMLButtonElement>("[data-guardar-resolucion]")!.disabled, true, "sin texto no se guarda");
		await p.teclear("Lo explica la p. 4");
		await p.pulsar("[data-guardar-resolucion]");
		assert.deepEqual(operaciones(s, "resolver-nota").map(l => l.input), [{ notebookId: "nb1", blockId: "n1", expectedRevision: 4, resolucion: "Lo explica la p. 4" }]);
		const guardada = s.nb.blocks[0] as BloqueNota;
		assert.equal(guardada.text, "¿por qué?", "el texto de la nota no cambia");
		assert.equal(guardada.estado, "resuelta");
		assert.ok(!p.doc.querySelector("[data-resolver-linea]"));
		assert.ok(!p.doc.querySelector("[data-resolver-nota]"));
		assert.match(p.linea()!.textContent!, /ya está resuelta/);
		assert.equal(p.doc.querySelector("[data-abrir-nota]")!.textContent, "Abrir la nota");
	});

	it("si la revisión cambió, relee, reintenta una vez con la nueva y guarda", async () => {
		const s = servidor(cuaderno([nota("n1", "?", "¿por qué?")], 1));
		const p = await montar(s);
		s.nb = { ...s.nb, revision: 2 }; // otro cambio en el cuaderno mientras quien estudia escribía
		await p.pulsar("[data-resolver-nota]");
		await p.teclear("Resuelto");
		await p.pulsar("[data-guardar-resolucion]");
		assert.deepEqual(operaciones(s, "resolver-nota").map(l => l.input.expectedRevision), [1, 2]);
		assert.equal(operaciones(s, "cuadernos").length, 2);
		assert.equal((s.nb.blocks[0] as BloqueNota).estado, "resuelta");
		assert.ok(!p.doc.querySelector('[role="alert"]'));
	});

	it("si vuelve a chocar, muestra el error y deja la línea abierta con lo escrito", async () => {
		const s = servidor(cuaderno([nota("n1", "?", "¿por qué?")]), { "resolver-nota": () => { throw new Error(CONFLICTO); } });
		const p = await montar(s);
		await p.pulsar("[data-resolver-nota]");
		await p.teclear("Resuelto");
		await p.pulsar("[data-guardar-resolucion]");
		assert.equal(operaciones(s, "resolver-nota").length, 2, "un reintento y no más");
		assert.match(p.doc.querySelector('[role="alert"]')!.textContent!, /cambió mientras tanto/);
		assert.equal(p.doc.querySelector<HTMLInputElement>('input[name="resolucion"]')!.value, "Resuelto");
	});

	it("un error que no es un choque no se reintenta y se muestra", async () => {
		const s = servidor(cuaderno([nota("n1", "?", "¿por qué?")]), { "resolver-nota": () => { throw new Error("Escribe una línea con la resolución"); } });
		const p = await montar(s);
		await p.pulsar("[data-resolver-nota]");
		await p.teclear("x");
		await p.pulsar("[data-guardar-resolucion]");
		assert.equal(operaciones(s, "resolver-nota").length, 1);
		assert.match(p.doc.querySelector('[role="alert"]')!.textContent!, /Escribe una línea/);
	});

	it("si al reintentar la nota ya está resuelta por otro camino, no pisa su resolución", async () => {
		const s = servidor(cuaderno([nota("n1", "?", "¿por qué?")], 1));
		const p = await montar(s);
		s.nb = cuaderno([nota("n1", "?", "¿por qué?", { estado: "resuelta", resolucion: "La de antes" })], 2);
		await p.pulsar("[data-resolver-nota]");
		await p.teclear("Otra");
		await p.pulsar("[data-guardar-resolucion]");
		assert.equal(operaciones(s, "resolver-nota").length, 1);
		assert.equal((s.nb.blocks[0] as BloqueNota).resolucion, "La de antes");
		assert.ok(p.doc.querySelector("[data-abrir-nota]"));
	});

	it("con la nota ya resuelta lo dice y ofrece «Abrir la nota», que abre el cuaderno en esa nota; no ofrece resolver", async () => {
		const s = servidor(cuaderno([nota("n1", "⚠", "Revisar el caso", { estado: "resuelta", resolucion: "Ya está" })]));
		const p = await montar(s);
		assert.match(p.linea()!.textContent!, /Tu nota «Revisar el caso» ya está resuelta\./);
		assert.ok(!p.doc.querySelector("[data-resolver-nota]"));
		await p.pulsar("[data-abrir-nota]");
		assert.deepEqual(operaciones(s, "push").map(l => l.input.ruta), ["/cuadernos/nb1?nota=n1"]);
	});

	it("si la nota ya no existe, no se muestra nada", async () => {
		const p = await montar(servidor(cuaderno([nota("n2", "?", "otra")])));
		assert.ok(!p.linea());
	});

	it("si el cuaderno ya no existe o no se puede leer, no se muestra nada", async () => {
		const sin = await montar(servidor(cuaderno([nota("n1", "?", "x")]), { cuadernos: () => [] }));
		assert.ok(!sin.linea());
		await desmontar();
		const roto = await montar(servidor(cuaderno([nota("n1", "?", "x")]), { cuadernos: () => { throw new Error("caído"); } }));
		assert.ok(!roto.linea());
	});

	it("si el símbolo de la nota no es ? ni ⚠, no se muestra nada", async () => {
		for (const simbolo of ["★", "X", null] as const) {
			const p = await montar(servidor(cuaderno([nota("n1", simbolo, "algo")])));
			assert.ok(!p.linea(), `símbolo ${String(simbolo)}`);
			await desmontar();
		}
	});
});
