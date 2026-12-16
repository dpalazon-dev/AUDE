/** El modelo de dictado en la interfaz: el botón con su progreso, la fila de Ajustes, el hook que lee el estado del servidor y el
 * cuadro que ofrece prepararlo. Se simula solo la red externa (`fetch` a /api/stt/model) y el canal de avisos; sin Electron ni servidor. */
import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { DictadoModeloControl, DictadoModeloFila, EXPLICACION, OfertaDictado, textoDeEstado, useDictadoModelo } from "../components/dictado-modelo.tsx";
import { ofrecerPrepararDictado } from "../components/dictado-modelo-cliente.ts";
import { InteractionLayersProvider } from "../components/interaction-layers.tsx";
import { installModalDom } from "./modal-dom.ts";
import { ServerEventsProvider, type NotifySource } from "../components/server-events.tsx";
import { DICTADO_TEMA, type DictadoEstado } from "../src/core/dictado-modelo.ts";

const dom = parseHTML("<html><body></body></html>");
Object.assign(globalThis, {
	window: dom.window, document: dom.document, CustomEvent: dom.window.CustomEvent,
	Element: dom.window.Element, HTMLElement: dom.window.HTMLElement,
});
const originalFetch = globalThis.fetch;
const roots: { root: Root; host: HTMLElement }[] = [];

const TOTAL = 668757119;
const estado = (sobre: Partial<DictadoEstado> = {}): DictadoEstado => ({ estado: "falta", fase: null, descargado: 0, total: TOTAL, porcentaje: null, mensaje: null, ...sobre });
const control = (e: DictadoEstado | null, error: string | null = null) =>
	renderToStaticMarkup(<DictadoModeloControl estado={e} error={error} preparar={async () => {}} cancelar={async () => {}} />);

describe("el botón y su progreso", () => {
	it("sin preparar: «Preparar el dictado (≈670 MB)», activo, con el atributo que usa el tutorial", () => {
		const html = control(estado());
		assert.match(html, /data-tutorial="preparar-dictado"/);
		assert.match(html, /Preparar el dictado \(≈670 MB\)/);
		assert.doesNotMatch(html, / disabled=""/);
		assert.doesNotMatch(html, /dictado-modelo-cancelar/);
	});

	it("preparando: botón inactivo y ocupado, Cancelar, barra de progreso y megabytes", () => {
		const html = control(estado({ estado: "preparando", fase: "Descargando el modelo de voz", descargado: 234_065_000, porcentaje: 35 }));
		assert.match(html, /aria-busy="true"/);
		assert.match(html, /Preparando…/);
		assert.match(html, /dictado-modelo-cancelar/);
		assert.match(html, /role="progressbar"[^>]*aria-valuenow="35"/);
		assert.match(html, /width:35%/);
		assert.match(html, /234 de 669 MB/);
		assert.match(html, / disabled=""/);
	});

	it("lista: «Preparado», inactivo y sin Cancelar; el botón sigue presente para quien lo busque", () => {
		const html = control(estado({ estado: "listo", descargado: TOTAL }));
		assert.match(html, /Preparado/);
		assert.match(html, /data-tutorial="preparar-dictado"/);
		assert.doesNotMatch(html, /dictado-modelo-cancelar/);
		assert.doesNotMatch(html, /progressbar/);
	});

	it("con error: lo dice, como alerta, y ofrece Reintentar", () => {
		const html = control(estado({ estado: "error", mensaje: "No se pudo descargar el modelo de voz: sin conexión con Hugging Face." }));
		assert.match(html, /role="alert"[^>]*>No se pudo descargar el modelo de voz: sin conexión con Hugging Face\./);
		assert.match(html, /Reintentar/);
		assert.doesNotMatch(html, / disabled=""/);
	});

	it("un fallo al pedir la operación se muestra aunque el estado sea otro; mientras no se sabe el estado, el botón está inactivo", () => {
		assert.match(control(estado(), "El servidor no respondió (500)"), /role="alert"[^>]*>El servidor no respondió \(500\)/);
		assert.match(control(null), / disabled=""/);
	});
});

describe("textos para quien no es técnico", () => {
	it("avisan del tamaño, de que se hace una vez y de que el audio nunca sale del equipo", () => {
		assert.match(EXPLICACION, /≈670 MB/);
		assert.match(EXPLICACION, /una sola vez/);
		assert.match(EXPLICACION, /audio nunca sale de tu equipo/);
		assert.equal(textoDeEstado(estado({ estado: "preparando", porcentaje: 12 })), "Preparando el dictado… 12 %");
		assert.equal(textoDeEstado(estado({ estado: "listo" })), "El dictado está preparado.");
		assert.equal(textoDeEstado(null), "Comprobando el dictado…");
	});

	it("la fila de Ajustes sin canal ni servidor (renderizado de servidor) no falla y ya muestra la explicación", () => {
		const html = renderToStaticMarkup(<DictadoModeloFila />);
		assert.match(html, /row-dictado/);
		assert.match(html, /Dictado por voz/);
		assert.match(html, /data-tutorial="preparar-dictado"/);
		assert.match(html, /audio nunca sale de tu equipo/);
	});

	it("la fila de Ajustes dice la verdad sobre el idioma: se detecta solo, no se elige, y cuáles entiende", () => {
		const html = renderToStaticMarkup(<DictadoModeloFila />);
		assert.match(html, /data-testid="dictado-idiomas"/);
		assert.match(html, /detecta el idioma solo/);
		assert.match(html, /no se puede forzar/);
		assert.match(html, /español/);
		assert.match(html, /inglés/);
	});
});

/** Un canal de avisos que se dirige a mano. */
function canal() {
	const manejadores = new Map<string, (dato: string) => void>();
	const fuente: NotifySource = { close() {}, onOpen() {}, onEvent: (nombre, cb) => { manejadores.set(nombre, cb); } };
	return { fuente, avisar: (topic: string) => manejadores.get("estudio-changed")?.(JSON.stringify({ topic })) };
}

function Sonda({ alCambiar }: { alCambiar(valor: ReturnType<typeof useDictadoModelo>): void }) {
	alCambiar(useDictadoModelo());
	return null;
}

const montar = async (arbol: React.ReactNode) => {
	const host = document.createElement("div"); document.body.append(host);
	const root = createRoot(host); roots.push({ root, host });
	await act(async () => { root.render(arbol); });
};

afterEach(async () => {
	for (const { root, host } of roots.splice(0)) { await act(async () => { root.unmount(); }); host.remove(); }
	globalThis.fetch = originalFetch;
});

describe("useDictadoModelo", () => {
	it("lee el estado, se suscribe a los avisos del tema `dictado-estado` e ignora los demás", async () => {
		let actual: DictadoEstado = estado();
		const peticiones: string[] = [];
		globalThis.fetch = (async (url: string, init?: RequestInit) => {
			assert.equal(url, "/api/stt/model");
			peticiones.push(init?.method === "POST" ? `POST ${JSON.parse(String(init.body)).operation}` : "GET");
			return Response.json(actual);
		}) as typeof fetch;
		const c = canal();
		let ultimo!: ReturnType<typeof useDictadoModelo>;
		await montar(<ServerEventsProvider connect={() => c.fuente}><Sonda alCambiar={(v) => { ultimo = v; }} /></ServerEventsProvider>);
		assert.equal(ultimo.estado?.estado, "falta");
		assert.deepEqual(peticiones, ["GET"]);

		await act(async () => { c.avisar("docling-estado"); });
		assert.deepEqual(peticiones, ["GET"], "los avisos de otros temas no vuelven a leerlo");

		actual = estado({ estado: "preparando", fase: "Descargando el modelo de voz", descargado: 1_000_000, porcentaje: 0 });
		await act(async () => { c.avisar(DICTADO_TEMA); });
		assert.equal(ultimo.estado?.estado, "preparando");
		assert.equal(ultimo.estado?.descargado, 1_000_000);

		await act(async () => { await ultimo.cancelar(); });
		assert.equal(peticiones.at(-1), "POST cancelar");

		actual = estado({ estado: "listo", descargado: TOTAL });
		await act(async () => { await ultimo.preparar(); });
		assert.equal(peticiones.at(-1), "POST preparar");
		assert.equal(ultimo.estado?.estado, "listo");
	});

	it("un rechazo del servidor se guarda para mostrarlo, y una respuesta que no es un estado se ignora", async () => {
		globalThis.fetch = (async (_url: string, init?: RequestInit) =>
			init?.method === "POST" ? Response.json({ message: "Operación desconocida" }, { status: 400 }) : Response.json({ nada: true })) as typeof fetch;
		let ultimo!: ReturnType<typeof useDictadoModelo>;
		await montar(<Sonda alCambiar={(v) => { ultimo = v; }} />);
		assert.equal(ultimo.estado, null);
		await act(async () => { await ultimo.preparar(); });
		assert.equal(ultimo.error, "Operación desconocida");
	});
});

describe("OfertaDictado", () => {
	it("cerrada no pinta nada; el aviso del dictado la abre con la explicación, el botón y «Más tarde», y «Más tarde» la cierra", async () => {
		globalThis.fetch = (async () => Response.json(estado())) as typeof fetch;
		const restaurar = installModalDom(dom);
		try {
			await montar(<InteractionLayersProvider><OfertaDictado /></InteractionLayersProvider>);
			assert.equal(document.querySelector('[data-testid="oferta-dictado"]'), null);
			await act(async () => { ofrecerPrepararDictado(); });
			const cuadro = document.querySelector('[data-testid="oferta-dictado"]');
			assert.ok(cuadro, "el cuadro se abre");
			assert.match(cuadro.textContent ?? "", /Prepara el dictado/);
			assert.match(cuadro.textContent ?? "", /audio nunca sale de tu equipo/);
			assert.match(cuadro.textContent ?? "", /Preparar el dictado \(≈670 MB\)/);
			await act(async () => { document.querySelector<HTMLElement>('[data-testid="oferta-dictado-cerrar"]')!.click(); });
			assert.equal(document.querySelector('[data-testid="oferta-dictado"]'), null);
		} finally { restaurar(); }
	});
});
