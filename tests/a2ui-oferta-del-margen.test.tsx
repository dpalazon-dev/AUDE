/**
 * `OfertaDelMargen` (ticket 24), montada de verdad (linkedom) con el renderer A2UI y el catálogo `estudio`: las plantillas
 * validan contra el catálogo; pendiente con su acción principal y su enlace, una conexión se abre y no se acepta, una caducada
 * solo admite descartarse y una resuelta es una línea; las acciones son funciones locales que llaman a `/api/estudio` sin abrir
 * turno (el cliente externo, `fetch`, se simula) y esperan a quien tenga algo sin guardar; y una oferta que no existía aparece
 * sin recargar con el aviso `estudio-changed` y la lectura.
 */

import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import { document } from "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { ServerEventsProvider, type NotifySource } from "../components/server-events.tsx";
import { OfertaDelMargenVista } from "../components/a2ui/oferta-del-margen-vista.tsx";
import { crearProcesador } from "../components/a2ui/procesador.ts";
import { SuperficieDeRegistro } from "../components/a2ui/superficie-de-registro.tsx";
import Superficie from "../components/a2ui/superficie.tsx";
import { ofertaDelMargen, type DatosDeOfertaDelMargen } from "../src/core/a2ui/oferta-del-margen.ts";
import { EVENTO_ANTES_DE_DECIDIR, EVENTO_DECISION, type DetalleDeAntesDeDecidir, type DetalleDeDecision } from "../src/core/a2ui/propuestas-del-plan.ts";
import type { A2uiActionMessage, A2uiCreateSurface } from "../src/core/a2ui/protocolo.ts";

const roots: { root: Root; host: HTMLElement }[] = [];
const fetchOriginal = globalThis.fetch;
afterEach(async () => {
	for (const { root, host } of roots.splice(0)) {
		await act(async () => { root.unmount(); });
		host.remove();
	}
	globalThis.fetch = fetchOriginal;
});

const IDS = { cuadernoId: "nb1", comentarioId: "c1", propuestaId: "p1" } as const;
const PREGUNTA: DatosDeOfertaDelMargen = { ...IDS, estado: "pendiente", tipo: "recuperacion", pregunta: "¿Por qué uno?", respuesta: "Porque es el primero." };
const HECHO: DatosDeOfertaDelMargen = { ...IDS, propuestaId: "p2", estado: "pendiente", tipo: "hecho", afirmacion: "Uno es el primero.", cita: "uno es el primero", pagina: 2 };
const CONEXION: DatosDeOfertaDelMargen = { ...IDS, propuestaId: "p3", estado: "pendiente", tipo: "conexion", titulo: "Conteo", motivo: "Habla de lo mismo.", destino: "unidad", ruta: "/unidad/u9" };
const raiz = (s: A2uiCreateSurface) => s.createSurface.components[0]!;

function estudioFalso(responder: (operation: string, input: unknown) => { status?: number; body: unknown } | Promise<{ status?: number; body: unknown }>) {
	const llamadas: { operation: string; input: unknown }[] = [];
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		assert.equal(url, "/api/estudio");
		const { operation, input } = JSON.parse(String(init?.body)) as { operation: string; input: unknown };
		llamadas.push({ operation, input });
		const r = await responder(operation, input);
		return Response.json(r.body, { status: r.status ?? 200 });
	}) as typeof fetch;
	return llamadas;
}

async function montar(element: React.ReactElement) {
	const host = document.createElement("div") as unknown as HTMLElement;
	document.body.append(host);
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(host);
	roots.push({ root, host });
	await act(async () => { root.render(element); });
	const boton = (texto: RegExp) => Array.from(host.querySelectorAll("button")).find((b) => texto.test(b.textContent ?? ""));
	const pulsar = async (el: Element | null | undefined) => {
		assert.ok(el, "el control existe");
		await act(async () => { (el as HTMLElement).click(); });
	};
	return { host, boton, pulsar };
}

async function montarSuperficie(mensaje: A2uiCreateSurface) {
	const haciaElAgente: A2uiActionMessage[] = [];
	const m = await montar(<Superficie mensaje={mensaje} surfaceId={mensaje.createSurface.surfaceId} activa onAction={async (a) => { haciaElAgente.push(a); return true; }} />);
	return { ...m, haciaElAgente };
}

describe("plantilla", () => {
	it("pendiente: aceptar y descartar con los ids del registro; una conexión abre y no se acepta; una caducada solo se descarta", () => {
		const s = ofertaDelMargen(PREGUNTA);
		assert.equal(s.createSurface.surfaceId, "OfertaDelMargen:nb1:c1:p1");
		const r = raiz(s) as Record<string, unknown>;
		assert.deepEqual(r.aceptar, { functionCall: { "@call": "aceptarOferta", args: IDS } });
		assert.deepEqual(r.descartar, { functionCall: { "@call": "descartarOferta", args: IDS } });
		const c = raiz(ofertaDelMargen(CONEXION)) as Record<string, unknown>;
		assert.deepEqual(c.abrir, { functionCall: { "@call": "abrirDestino", args: { ruta: "/unidad/u9" } } });
		assert.equal(c.aceptar, undefined);
		const caducada = raiz(ofertaDelMargen({ ...PREGUNTA, caducada: "El párrafo ya no está." })) as Record<string, unknown>;
		assert.deepEqual([caducada.aceptar, caducada.caducada !== undefined], [undefined, true]);
		assert.ok(caducada.descartar);
	});

	it("resuelta: solo contenido y estado, sin modelo de datos ni acciones", () => {
		for (const estado of ["aceptada", "descartada"] as const) {
			const s = ofertaDelMargen({ ...HECHO, estado });
			assert.equal(s.createSurface.dataModel, undefined);
			const r = raiz(s) as Record<string, unknown>;
			assert.deepEqual([r.aceptar, r.descartar, r.abrir, r.ocupado], [undefined, undefined, undefined, undefined]);
		}
	});

	it("todas validan contra el catálogo `estudio` del renderer", () => {
		const todas = [
			ofertaDelMargen(PREGUNTA), ofertaDelMargen(HECHO), ofertaDelMargen(CONEXION), ofertaDelMargen({ ...PREGUNTA, caducada: "Ya no aplica." }),
			ofertaDelMargen({ ...PREGUNTA, estado: "aceptada" }), ofertaDelMargen({ ...HECHO, estado: "descartada" }), ofertaDelMargen({ ...CONEXION, estado: "descartada" }),
		];
		for (const s of todas) assert.ok(crearProcesador(s, s.createSurface.surfaceId, () => {}), `${String(raiz(s).tipo)} ${String(raiz(s).estado)}`);
	});
});

describe("vista", () => {
	it("la pregunta: la pregunta, la respuesta que quien estudia edita, «Añadir a la página» como acción principal y Descartar como enlace", () => {
		const html = renderToStaticMarkup(<OfertaDelMargenVista estado="pendiente" tipo="recuperacion" pregunta="¿Por qué uno?" respuesta="Porque es el primero." aceptar={() => {}} descartar={() => {}} />);
		assert.match(html, /Propone una pregunta[\s\S]*¿Por qué uno\?[\s\S]*la editas tú:[\s\S]*Porque es el primero\.[\s\S]*>Añadir a la página<[\s\S]*>Descartar</);
	});

	it("el hecho: la afirmación, la cita con su página y lo que pasará al aceptar", () => {
		const html = renderToStaticMarkup(<OfertaDelMargenVista estado="pendiente" tipo="hecho" afirmacion="Uno es el primero." cita="uno es el primero" pagina={2} aceptar={() => {}} descartar={() => {}} />);
		assert.match(html, /Propone un hecho para tu base[\s\S]*Uno es el primero\.[\s\S]*«uno es el primero»[\s\S]*\(p\. 2\)[\s\S]*Quedará en «Por decidir»[\s\S]*>Guardar en Por decidir<[\s\S]*>Descartar</);
	});

	it("la conexión es un enlace al destino, sin botón de aceptar", () => {
		const html = renderToStaticMarkup(<OfertaDelMargenVista estado="pendiente" tipo="conexion" titulo="Conteo" motivo="Habla de lo mismo." destino="unidad" ruta="/unidad/u9" abrir={() => {}} descartar={() => {}} />);
		assert.match(html, /Conecta con una unidad[\s\S]*<a href="\/unidad\/u9"[^>]*>Conteo<\/a>[\s\S]*Habla de lo mismo\./);
		assert.doesNotMatch(html, /data-aceptar-propuesta/);
	});

	it("caducada: dice por qué y solo ofrece descartar", () => {
		const html = renderToStaticMarkup(<OfertaDelMargenVista estado="pendiente" tipo="recuperacion" pregunta="¿Por qué?" respuesta="Sí." caducada="El párrafo de este comentario ya no está en la página." descartar={() => {}} />);
		assert.match(html, /Ya no se puede aceptar: El párrafo de este comentario ya no está en la página\./);
		assert.doesNotMatch(html, /data-aceptar-propuesta/);
		assert.match(html, /data-descartar-propuesta/);
	});

	it("resuelta: una línea que dice dónde quedó, sin botones", () => {
		const pregunta = renderToStaticMarkup(<OfertaDelMargenVista estado="aceptada" tipo="recuperacion" pregunta="¿Por qué?" respuesta="Sí." />);
		assert.match(pregunta, /Pregunta añadida tras el párrafo/);
		assert.match(renderToStaticMarkup(<OfertaDelMargenVista estado="aceptada" tipo="hecho" afirmacion="A" cita="a" pagina={1} />), /Guardado como borrador: míralo en «Por decidir»/);
		assert.doesNotMatch(pregunta, /<button[^>]*data-(aceptar|descartar)/);
	});
});

describe("las acciones son funciones locales que llaman a Estudio sin abrir turno", () => {
	it("Aceptar llama a aceptar-propuesta con cuaderno, comentario y propuesta; Descartar, a descartar-propuesta; nada va al agente", async () => {
		const llamadas = estudioFalso(() => ({ body: { result: {} } }));
		const a = await montarSuperficie(ofertaDelMargen(PREGUNTA));
		await a.pulsar(a.boton(/Añadir a la página/));
		assert.ok(a.boton(/Guardando/)?.hasAttribute("disabled"), "bloqueada hasta que se relea");
		const d = await montarSuperficie(ofertaDelMargen(HECHO));
		await d.pulsar(d.boton(/^Descartar$/));
		assert.deepEqual(llamadas, [
			{ operation: "aceptar-propuesta", input: { id: "nb1", commentId: "c1", propuestaId: "p1" } },
			{ operation: "descartar-propuesta", input: { id: "nb1", commentId: "c1", propuestaId: "p2" } },
		]);
		assert.deepEqual([...a.haciaElAgente, ...d.haciaElAgente], []);
	});

	it("antes de decidir espera a quien tenga algo sin guardar, y avisa de la decisión con lo que respondió Estudio", async () => {
		const orden: string[] = [];
		const llamadas = estudioFalso(() => { orden.push("estudio"); return { body: { result: { id: "nb1", revision: 5 } } }; });
		const antes = (e: Event) => {
			const d = (e as CustomEvent<DetalleDeAntesDeDecidir>).detail;
			assert.deepEqual([d.operacion, d.id], ["aceptar-propuesta", "nb1:c1:p1"]);
			d.esperar.push(new Promise((r) => setTimeout(() => { orden.push("guardado"); r(null); }, 20)));
		};
		const decidida: DetalleDeDecision[] = [];
		const despues = (e: Event) => { decidida.push((e as CustomEvent<DetalleDeDecision>).detail); };
		window.addEventListener(EVENTO_ANTES_DE_DECIDIR, antes);
		window.addEventListener(EVENTO_DECISION, despues);
		try {
			const m = await montarSuperficie(ofertaDelMargen(PREGUNTA));
			await m.pulsar(m.boton(/Añadir a la página/));
			await new Promise((r) => setTimeout(r, 60));
		} finally {
			window.removeEventListener(EVENTO_ANTES_DE_DECIDIR, antes);
			window.removeEventListener(EVENTO_DECISION, despues);
		}
		assert.deepEqual(orden, ["guardado", "estudio"]);
		assert.equal(llamadas.length, 1);
		assert.deepEqual(decidida, [{ operacion: "aceptar-propuesta", id: "nb1:c1:p1", resultado: { id: "nb1", revision: 5 } }]);
	});

	it("si Estudio rechaza la decisión, el error se ve, no hay aviso de decisión y se puede reintentar", async () => {
		estudioFalso(() => ({ status: 500, body: { error: "La cita no se verifica: no aparece en la página" } }));
		const decidida: unknown[] = [];
		const despues = (e: Event) => { decidida.push((e as CustomEvent).detail); };
		window.addEventListener(EVENTO_DECISION, despues);
		try {
			const m = await montarSuperficie(ofertaDelMargen(HECHO));
			await m.pulsar(m.boton(/Guardar en Por decidir/));
			assert.match(m.host.querySelector('[role="alert"]')?.textContent ?? "", /La cita no se verifica/);
			assert.equal(m.boton(/Guardar en Por decidir/)?.hasAttribute("disabled"), false);
		} finally {
			window.removeEventListener(EVENTO_DECISION, despues);
		}
		assert.deepEqual(decidida, []);
	});

	it("la conexión se abre sin llamar a Estudio ni enviar nada al agente", async () => {
		const llamadas = estudioFalso(() => ({ body: { result: null } }));
		const m = await montarSuperficie(ofertaDelMargen(CONEXION));
		await m.pulsar(m.host.querySelector("a[data-abrir-conexion]"));
		assert.deepEqual([llamadas, m.haciaElAgente], [[], []]);
	});
});

describe("una oferta aparece sin recargar: aviso por /api/events y luego lectura", () => {
	function canal() {
		const manejadores = new Map<string, (raw: string) => void>();
		const fuente: NotifySource = { close() {}, onOpen() {}, onEvent(nombre, cb) { manejadores.set(nombre, cb); } };
		return { fuente, avisar: async (nombre: string) => { await act(async () => manejadores.get(nombre)!("{}")); } };
	}

	it("antes no hay registro (alternativa vacía); con el aviso se relee y sale pendiente; otro aviso la muestra resuelta; navegar abre la ruta", async () => {
		let estado: "ninguna" | "pendiente" | "aceptada" = "ninguna";
		const llamadas = estudioFalso(() => ({ body: { result: estado === "ninguna" ? null : { surface: ofertaDelMargen({ ...CONEXION, estado: estado === "pendiente" ? "pendiente" : "descartada" }) } } }));
		const c = canal();
		const abiertas: string[] = [];
		const m = await montar(
			<ServerEventsProvider connect={() => c.fuente}><SuperficieDeRegistro componente="OfertaDelMargen" id="nb1:c1:p3" fallback={<i id="vacia" />} navegarRuta={(r) => abiertas.push(r)} /></ServerEventsProvider>,
		);
		await esperar(() => m.host.querySelector("#vacia"));
		estado = "pendiente";
		await c.avisar("estudio-changed");
		await esperar(() => m.host.querySelector("a[data-abrir-conexion]"));
		assert.deepEqual(llamadas.at(-1), { operation: "superficie", input: { componente: "OfertaDelMargen", id: "nb1:c1:p3" } });
		await m.pulsar(m.host.querySelector("a[data-abrir-conexion]"));
		assert.deepEqual(abiertas, ["/unidad/u9"]);
		estado = "aceptada";
		await c.avisar("estudio-changed");
		await esperar(() => /descartada/.test(m.host.textContent ?? ""));
		assert.equal(m.host.querySelector("a[data-abrir-conexion]") === null, true);
	});

	it("sin `navegarRuta` una conexión no ofrece abrirla", async () => {
		estudioFalso(() => ({ body: { result: { surface: ofertaDelMargen(CONEXION) } } }));
		const m = await montar(<ServerEventsProvider connect={() => canal().fuente}><SuperficieDeRegistro componente="OfertaDelMargen" id="nb1:c1:p3" /></ServerEventsProvider>);
		await esperar(() => /Conecta con/.test(m.host.textContent ?? ""));
		assert.equal(m.host.querySelector("a[data-abrir-conexion]") === null, true);
		assert.match(m.host.textContent ?? "", /Conteo/);
	});
});

async function esperar(condicion: () => unknown, intentos = 200) {
	for (let i = 0; i < intentos; i++) {
		if (condicion()) return;
		await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
	}
	assert.fail("la condición no se cumplió a tiempo");
}
