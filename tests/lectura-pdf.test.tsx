/** La lectura de PDF (Docling) en la interfaz: el botón con su progreso y el hook que lee el estado del servidor.
 * Se simula solo la red externa (`fetch` a /api/estudio) y el canal de avisos; sin Electron ni servidor. */
import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { LecturaPdfControl, LecturaPdfFila, EXPLICACION, AVISO_MODELOS, textoDeEstado, useDoclingEstado } from "../components/estudio/lectura-pdf.tsx";
import { ServerEventsProvider, type NotifySource } from "../components/server-events.tsx";
import { DOCLING_TEMA, type DoclingEstado } from "../src/core/docling-estado.ts";

const dom = parseHTML("<html><body></body></html>");
Object.assign(globalThis, { window: dom.window, document: dom.document, Element: dom.window.Element, HTMLElement: dom.window.HTMLElement });
const originalFetch = globalThis.fetch;
const roots: { root: Root; host: HTMLElement }[] = [];

const estado = (sobre: Partial<DoclingEstado> = {}): DoclingEstado => ({ estado: "falta", fase: null, linea: null, mensaje: null, puede: true, ...sobre });
const control = (e: DoclingEstado | null, error: string | null = null) =>
	renderToStaticMarkup(<LecturaPdfControl estado={e} error={error} preparar={async () => {}} cancelar={async () => {}} />);

describe("el botón y su progreso", () => {
	it("sin preparar: «Preparar la lectura de PDF (≈1,3 GB)», activo, con el atributo que usa el tutorial", () => {
		const html = control(estado());
		assert.match(html, /data-tutorial="preparar-pdf"/);
		assert.match(html, /Preparar la lectura de PDF \(≈1,3 GB\)/);
		assert.doesNotMatch(html, / disabled=""/);
		assert.doesNotMatch(html, /lectura-pdf-cancelar/);
	});

	it("preparando: botón inactivo y ocupado, Cancelar, y la última línea de uv", () => {
		const html = control(estado({ estado: "preparando", fase: "Descargando paquetes", linea: "Downloading torch (2.4MiB)", puede: false }));
		assert.match(html, /aria-busy="true"/);
		assert.match(html, /Preparando…/);
		assert.match(html, /lectura-pdf-cancelar/);
		assert.match(html, /Downloading torch/);
		assert.match(html, / disabled=""/);
	});

	it("lista: «Preparada», inactivo y sin Cancelar; el botón sigue presente para quien lo busque", () => {
		const html = control(estado({ estado: "listo", puede: false }));
		assert.match(html, /Preparada/);
		assert.match(html, /data-tutorial="preparar-pdf"/);
		assert.doesNotMatch(html, /lectura-pdf-cancelar/);
	});

	it("con error: lo dice, en rojo y como alerta, y ofrece Reintentar", () => {
		const html = control(estado({ estado: "error", mensaje: "uv terminó con código 2", puede: true }));
		assert.match(html, /role="alert"[^>]*>uv terminó con código 2/);
		assert.match(html, /Reintentar/);
	});

	it("si KBOL aún no está listo, el botón está inactivo y se explica por qué, sin alarma", () => {
		const html = control(estado({ puede: false, mensaje: "Preparar la lectura de PDF necesita KBOL. La app está preparando KBOL" }));
		assert.match(html, /lectura-pdf-aviso/);
		assert.doesNotMatch(html, /role="alert"/);
		assert.match(html, / disabled=""/);
	});

	it("un fallo al pedir la operación (error de red o del servidor) se muestra aunque el estado sea otro", () => {
		assert.match(control(estado(), "KBOL no está listo"), /role="alert"[^>]*>KBOL no está listo/);
	});

	it("mientras no se sabe el estado, el botón está inactivo", () => {
		assert.match(control(null), / disabled=""/);
	});
});

describe("textos para quien no es técnico", () => {
	it("avisan del tamaño, de que se hace una vez y de que los modelos se bajan además al convertir el primer PDF", () => {
		assert.match(EXPLICACION, /370 MB/);
		assert.match(EXPLICACION, /≈1,3 GB/);
		assert.match(EXPLICACION, /una sola vez/);
		assert.match(AVISO_MODELOS, /modelos de Docling se descargan además la primera vez que conviertes un PDF/);
		assert.equal(textoDeEstado(estado({ estado: "preparando", fase: "Instalando paquetes" })), "Preparando la lectura de PDF… Instalando paquetes");
		assert.equal(textoDeEstado(estado({ estado: "listo" })), "La lectura de PDF está preparada.");
	});

	it("la fila de Ajustes sin canal ni servidor (renderizado de servidor) no falla y ya muestra la explicación", () => {
		const html = renderToStaticMarkup(<LecturaPdfFila />);
		assert.match(html, /row-lectura-pdf/);
		assert.match(html, /Lectura de PDF/);
		assert.match(html, /data-tutorial="preparar-pdf"/);
	});
});

/** Un canal de avisos que se dirige a mano. */
function canal() {
	const manejadores = new Map<string, (dato: string) => void>();
	const fuente: NotifySource = { close() {}, onOpen() {}, onEvent: (nombre, cb) => { manejadores.set(nombre, cb); } };
	return { fuente, avisar: (topic: string) => manejadores.get("estudio-changed")?.(JSON.stringify({ topic })) };
}

function Sonda({ alCambiar }: { alCambiar(valor: ReturnType<typeof useDoclingEstado>): void }) {
	alCambiar(useDoclingEstado());
	return null;
}

describe("useDoclingEstado", () => {
	afterEach(async () => {
		for (const { root, host } of roots.splice(0)) { await act(async () => { root.unmount(); }); host.remove(); }
		globalThis.fetch = originalFetch;
	});

	it("lee el estado, se suscribe a los avisos del tema `docling-estado` e ignora los demás", async () => {
		let actual: DoclingEstado = estado();
		const operaciones: string[] = [];
		globalThis.fetch = (async (_url: string, init: RequestInit) => {
			operaciones.push(JSON.parse(String(init.body)).operation);
			return Response.json({ result: actual });
		}) as typeof fetch;
		const c = canal();
		let ultimo!: ReturnType<typeof useDoclingEstado>;
		const host = document.createElement("div"); document.body.append(host);
		const root = createRoot(host); roots.push({ root, host });
		await act(async () => { root.render(<ServerEventsProvider connect={() => c.fuente}><Sonda alCambiar={(v) => { ultimo = v; }} /></ServerEventsProvider>); });
		assert.equal(ultimo.estado?.estado, "falta");
		assert.deepEqual(operaciones, ["docling-estado"]);

		await act(async () => { c.avisar("estudio-cambiado"); });
		assert.deepEqual(operaciones, ["docling-estado"], "otros avisos de Estudio no vuelven a leerlo");

		actual = estado({ estado: "preparando", fase: "Descargando paquetes", puede: false });
		await act(async () => { c.avisar(DOCLING_TEMA); });
		assert.equal(ultimo.estado?.estado, "preparando");
		assert.equal(ultimo.estado?.fase, "Descargando paquetes");

		actual = estado({ estado: "preparando", fase: "Cancelando…", puede: false });
		await act(async () => { await ultimo.cancelar(); });
		assert.equal(operaciones.at(-1), "docling-cancelar");
		assert.equal(ultimo.estado?.fase, "Cancelando…");

		actual = estado({ estado: "listo", puede: false });
		await act(async () => { await ultimo.preparar(); });
		assert.equal(operaciones.at(-1), "docling-preparar");
		assert.equal(ultimo.estado?.estado, "listo");
	});

	it("un error de la operación se guarda para mostrarlo, y una respuesta que no es un estado se ignora", async () => {
		globalThis.fetch = (async (_url: string, init: RequestInit) => {
			const { operation } = JSON.parse(String(init.body));
			return operation === "docling-preparar" ? Response.json({ error: "Preparar la lectura de PDF necesita KBOL" }, { status: 500 }) : Response.json({ result: null });
		}) as typeof fetch;
		let ultimo!: ReturnType<typeof useDoclingEstado>;
		const host = document.createElement("div"); document.body.append(host);
		const root = createRoot(host); roots.push({ root, host });
		await act(async () => { root.render(<Sonda alCambiar={(v) => { ultimo = v; }} />); });
		assert.equal(ultimo.estado, null);
		await act(async () => { await ultimo.preparar(); });
		assert.equal(ultimo.error, "Preparar la lectura de PDF necesita KBOL");
	});
});
