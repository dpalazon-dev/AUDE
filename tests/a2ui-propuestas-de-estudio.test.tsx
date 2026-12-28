/**
 * `PropuestaDeCapacidad`, `CierreDeBloque` y `BorradorDeConocimiento` (ticket 23), montados de verdad (linkedom) con el renderer
 * A2UI y el catálogo `estudio`: las plantillas validan contra el catálogo; pendiente con sus acciones (principal + enlace) y
 * resuelta en una línea; las acciones son funciones locales que llaman a `/api/estudio` sin abrir turno (el cliente externo,
 * `fetch`, se simula); el cierre es solo una línea con enlace a la unidad; y el chat y la página leen lo mismo, el registro:
 * una decisión hecha fuera (aviso `estudio-changed`) sale resuelta aquí.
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
import { BorradorDeConocimientoVista } from "../components/a2ui/borrador-de-conocimiento-vista.tsx";
import { CierreDeBloqueVista } from "../components/a2ui/cierre-de-bloque-vista.tsx";
import { PropuestaDeCapacidadVista } from "../components/a2ui/propuesta-de-capacidad-vista.tsx";
import { PropuestaDeUnidadVista } from "../components/a2ui/propuesta-de-unidad-vista.tsx";
import { crearProcesador } from "../components/a2ui/procesador.ts";
import { SuperficieDeRegistro } from "../components/a2ui/superficie-de-registro.tsx";
import Superficie from "../components/a2ui/superficie.tsx";
import { borradorDeConocimiento } from "../src/core/a2ui/borrador-de-conocimiento.ts";
import { cierreDeBloque } from "../src/core/a2ui/cierre-de-bloque.ts";
import { rutaPracticar } from "../components/estudio/intento.tsx";
import { propuestaDeCapacidad } from "../src/core/a2ui/propuesta-de-capacidad.ts";
import { propuestaDeUnidad } from "../src/core/a2ui/propuesta-de-unidad.ts";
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

const CAPACIDAD = { id: "u1", revision: 3, unidad: "Regla de la cadena", capacidad: "Derivar con la regla de la cadena", criterio: "Sin mirar, a la semana" } as const;
const UNIDAD = { ...CAPACIDAD, plan: "Dominar derivadas" } as const;
const BORRADOR = { id: "d1", tipo: "hecho", resumen: "ModeloA obtiene F1 0,81 en AlphaSet.", cita: { texto: "achieves an F1 of 0.81", pagina: 7 } } as const;
const CIERRE = { id: "u1:0", unitId: "u1", unidad: "Regla de la cadena", fecha: "2026-11-20", delta: "Distingo la cadena del producto", dudas: "¿Y con tres funciones?" } as const;
const raiz = (s: A2uiCreateSurface) => s.createSurface.components[0]!;

function estudioFalso(responder: (operation: string, input: unknown) => { status?: number; body: unknown }) {
	const llamadas: { operation: string; input: unknown }[] = [];
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		assert.equal(url, "/api/estudio");
		const { operation, input } = JSON.parse(String(init?.body)) as { operation: string; input: unknown };
		llamadas.push({ operation, input });
		const r = responder(operation, input);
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
	const pulsar = async (el: Element | undefined) => {
		assert.ok(el, "el control existe");
		await act(async () => { (el as HTMLElement).click(); });
	};
	return { host, boton, pulsar };
}

async function montarSuperficie(mensaje: A2uiCreateSurface) {
	const haciaElAgente: A2uiActionMessage[] = [];
	const m = await montar(
		<Superficie mensaje={mensaje} surfaceId={mensaje.createSurface.surfaceId} activa onAction={async (a) => { haciaElAgente.push(a); return true; }} />,
	);
	return { ...m, haciaElAgente };
}

describe("plantillas", () => {
	it("la capacidad pendiente lleva aceptar y descartar con la revisión leída y abrir la unidad; resuelta, solo contenido", () => {
		const s = propuestaDeCapacidad({ ...CAPACIDAD, estado: "pendiente" });
		assert.equal(s.createSurface.surfaceId, "PropuestaDeCapacidad:u1");
		assert.deepEqual(s.createSurface.dataModel, { ocupado: false, error: "" });
		const r = raiz(s) as Record<string, unknown>;
		assert.deepEqual(r.aceptar, { functionCall: { "@call": "aceptarCapacidad", args: { id: "u1", revision: 3 } } });
		assert.deepEqual(r.descartar, { functionCall: { "@call": "descartarCapacidad", args: { id: "u1", revision: 3 } } });
		assert.deepEqual(r.abrir, { functionCall: { "@call": "abrirUnidad", args: { id: "u1" } } });
		for (const estado of ["aceptada", "descartada"] as const) {
			const resuelta = propuestaDeCapacidad({ ...CAPACIDAD, estado });
			assert.equal(resuelta.createSurface.dataModel, undefined);
			const c = raiz(resuelta) as Record<string, unknown>;
			assert.deepEqual([c.aceptar, c.descartar, c.abrir, c.ocupado], [undefined, undefined, undefined, undefined]);
		}
	});

	it("la unidad propuesta pendiente lleva aceptar y descartar con la revisión leída, abrir la unidad y su plan; resuelta, solo contenido", () => {
		const s = propuestaDeUnidad({ ...UNIDAD, estado: "pendiente" });
		assert.equal(s.createSurface.surfaceId, "PropuestaDeUnidad:u1");
		assert.deepEqual(s.createSurface.dataModel, { ocupado: false, error: "" });
		const r = raiz(s) as Record<string, unknown>;
		assert.deepEqual([r.unidad, r.capacidad, r.criterio, r.plan], ["Regla de la cadena", "Derivar con la regla de la cadena", "Sin mirar, a la semana", "Dominar derivadas"]);
		assert.deepEqual(r.aceptar, { functionCall: { "@call": "aceptarUnidad", args: { id: "u1", revision: 3 } } });
		assert.deepEqual(r.descartar, { functionCall: { "@call": "descartarUnidad", args: { id: "u1", revision: 3 } } });
		assert.deepEqual(r.abrir, { functionCall: { "@call": "abrirUnidad", args: { id: "u1" } } });
		for (const estado of ["pendiente", "aceptada", "descartada"] as const) {
			assert.ok(crearProcesador(propuestaDeUnidad({ ...UNIDAD, estado }), "PropuestaDeUnidad:u1", () => {}), estado);
			assert.ok(crearProcesador(propuestaDeUnidad({ ...CAPACIDAD, estado }), "PropuestaDeUnidad:u1", () => {}), `${estado} sin plan`);
			if (estado === "pendiente") continue;
			const c = raiz(propuestaDeUnidad({ ...UNIDAD, estado })) as Record<string, unknown>;
			assert.deepEqual([c.aceptar, c.descartar, c.abrir, c.ocupado], [undefined, undefined, undefined, undefined]);
		}
		assert.equal((raiz(propuestaDeUnidad({ ...CAPACIDAD, estado: "pendiente" })) as Record<string, unknown>).plan, undefined);
	});

	it("el borrador pendiente lleva confirmar y descartar; resuelto, solo contenido; sin formulación repetida", () => {
		const r = raiz(borradorDeConocimiento({ ...BORRADOR, estado: "pendiente", formulacion: BORRADOR.resumen })) as Record<string, unknown>;
		assert.deepEqual(r.confirmar, { functionCall: { "@call": "confirmarBorrador", args: { id: "d1" } } });
		assert.deepEqual(r.descartar, { functionCall: { "@call": "descartarBorrador", args: { id: "d1" } } });
		assert.equal(r.formulacion, undefined, "la formulación igual al resumen no se repite");
		for (const estado of ["confirmado", "descartado"] as const) {
			const c = raiz(borradorDeConocimiento({ ...BORRADOR, estado })) as Record<string, unknown>;
			assert.deepEqual([c.confirmar, c.descartar, c.ocupado], [undefined, undefined, undefined]);
		}
	});

	it("el cierre solo tiene estado resuelto: sin modelo de datos ni decisión, solo la función de abrir la unidad", () => {
		const s = cierreDeBloque(CIERRE);
		assert.equal(s.createSurface.surfaceId, "CierreDeBloque:u1:0");
		assert.equal(s.createSurface.dataModel, undefined);
		const r = raiz(s) as Record<string, unknown>;
		assert.deepEqual(r.abrir, { functionCall: { "@call": "abrirUnidad", args: { id: "u1" } } });
		assert.deepEqual([r.delta, r.dudas], ["Distingo la cadena del producto", "¿Y con tres funciones?"]);
		const sin = raiz(cierreDeBloque({ ...CIERRE, delta: undefined, dudas: undefined })) as Record<string, unknown>;
		assert.deepEqual([sin.delta, sin.dudas], [undefined, undefined]);
	});

	it("todas validan contra el catálogo `estudio` del renderer", () => {
		const todas = [
			propuestaDeCapacidad({ ...CAPACIDAD, estado: "pendiente" }), propuestaDeCapacidad({ ...CAPACIDAD, estado: "aceptada" }), propuestaDeCapacidad({ ...CAPACIDAD, estado: "descartada" }),
			borradorDeConocimiento({ ...BORRADOR, estado: "pendiente" }), borradorDeConocimiento({ ...BORRADOR, estado: "confirmado" }), borradorDeConocimiento({ ...BORRADOR, estado: "descartado" }),
			borradorDeConocimiento({ id: "d2", tipo: "pregunta", estado: "pendiente", resumen: "¿Por qué?", formulacion: "Texto de la pregunta." }),
			cierreDeBloque(CIERRE), cierreDeBloque({ ...CIERRE, delta: undefined, dudas: undefined }),
		];
		for (const s of todas) assert.ok(crearProcesador(s, s.createSurface.surfaceId, () => {}), `${raiz(s).component} ${String(raiz(s).estado)}`);
	});
});

describe("vistas", () => {
	it("PropuestaDeCapacidad pendiente: capacidad y criterio, Aceptar como botón y Descartar como enlace; «Abrir la unidad» solo con a dónde ir", () => {
		const html = renderToStaticMarkup(<PropuestaDeCapacidadVista estado="pendiente" {...CAPACIDAD} aceptar={() => {}} descartar={() => {}} abrir={() => {}} />);
		assert.match(html, /Propuesta del tutor[\s\S]*Regla de la cadena[\s\S]*Qué podrás hacer[\s\S]*Derivar con la regla de la cadena[\s\S]*Cómo lo sabrás[\s\S]*Sin mirar, a la semana[\s\S]*>Aceptar<[\s\S]*>Descartar<[\s\S]*>Abrir la unidad</);
		assert.doesNotMatch(renderToStaticMarkup(<PropuestaDeCapacidadVista estado="pendiente" {...CAPACIDAD} aceptar={() => {}} descartar={() => {}} />), /Abrir la unidad/);
	});

	it("PropuestaDeUnidad pendiente: título, capacidad, criterio y plan, Aceptar como botón y Descartar como enlace; resuelta, una línea con el estado", () => {
		const html = renderToStaticMarkup(<PropuestaDeUnidadVista estado="pendiente" {...UNIDAD} aceptar={() => {}} descartar={() => {}} abrir={() => {}} />);
		assert.match(html, /Propuesta del tutor[\s\S]*Regla de la cadena[\s\S]*Qué podrás hacer[\s\S]*Derivar con la regla de la cadena[\s\S]*Cómo lo sabrás[\s\S]*Sin mirar, a la semana[\s\S]*Plan: Dominar derivadas[\s\S]*>Aceptar<[\s\S]*>Descartar<[\s\S]*>Abrir la unidad</);
		assert.doesNotMatch(renderToStaticMarkup(<PropuestaDeUnidadVista estado="pendiente" {...CAPACIDAD} aceptar={() => {}} descartar={() => {}} />), /Plan:|Abrir la unidad/);
		for (const estado of ["aceptada", "descartada"] as const) {
			const resuelta = renderToStaticMarkup(<PropuestaDeUnidadVista estado={estado} {...UNIDAD} />);
			assert.match(resuelta, new RegExp(`Unidad propuesta ·[\\s\\S]*${estado}:[\\s\\S]*Regla de la cadena`));
			assert.doesNotMatch(resuelta, /<button[^>]*>(Aceptar|Descartar)</);
		}
	});

	it("PropuestaDeUnidad: con tema, el detalle dice «Plan: <objetivo> · Tema: <título>»; sin tema, solo el plan", () => {
		for (const estado of ["pendiente"] as const) {
			assert.match(renderToStaticMarkup(<PropuestaDeUnidadVista estado={estado} {...UNIDAD} tema="Cadena" />), /Plan: Dominar derivadas · Tema: Cadena</);
			assert.doesNotMatch(renderToStaticMarkup(<PropuestaDeUnidadVista estado={estado} {...UNIDAD} />), /Tema:/);
		}
	});

	it("PropuestaDeCapacidad resuelta: una línea con el estado y la capacidad, sin botones", () => {
		const html = renderToStaticMarkup(<PropuestaDeCapacidadVista estado="aceptada" {...CAPACIDAD} />);
		assert.match(html, /Capacidad propuesta ·[\s\S]*aceptada:[\s\S]*Derivar con la regla de la cadena/);
		assert.doesNotMatch(html, /<button[^>]*>(Aceptar|Descartar)</);
	});

	it("BorradorDeConocimiento pendiente: tipo, resumen, cita con página, Confirmar y Descartar; una pregunta lleva su texto", () => {
		const hecho = renderToStaticMarkup(<BorradorDeConocimientoVista estado="pendiente" {...BORRADOR} confirmar={() => {}} descartar={() => {}} />);
		assert.match(hecho, /Hecho para la base de conocimiento[\s\S]*ModeloA obtiene F1 0,81 en AlphaSet\.[\s\S]*«achieves an F1 of 0\.81» · p\. 7[\s\S]*>Confirmar<[\s\S]*>Descartar</);
		const pregunta = renderToStaticMarkup(<BorradorDeConocimientoVista estado="pendiente" tipo="pregunta" resumen="¿Por qué?" formulacion="Falla en BetaSet." confirmar={() => {}} descartar={() => {}} />);
		assert.match(pregunta, /Pregunta para la base de conocimiento[\s\S]*¿Por qué\?[\s\S]*Falla en BetaSet\./);
	});

	it("un borrador del tutor lo dice en la cabecera y en la línea resuelta; uno de quien estudia, no", () => {
		const tutor = renderToStaticMarkup(<BorradorDeConocimientoVista estado="pendiente" origen="tutor" {...BORRADOR} confirmar={() => {}} descartar={() => {}} />);
		assert.match(tutor, /Hecho para la base de conocimiento · del tutor/);
		assert.match(renderToStaticMarkup(<BorradorDeConocimientoVista estado="confirmado" origen="tutor" {...BORRADOR} />), /Hecho para la base, del tutor ·/);
		assert.doesNotMatch(renderToStaticMarkup(<BorradorDeConocimientoVista estado="pendiente" origen="estudiante" {...BORRADOR} />), /del tutor/);
		assert.equal((raiz(borradorDeConocimiento({ ...BORRADOR, estado: "pendiente", origen: "tutor" })) as Record<string, unknown>).origen, "tutor");
		assert.ok(crearProcesador(borradorDeConocimiento({ ...BORRADOR, estado: "pendiente", origen: "tutor" }), "BorradorDeConocimiento:d1", () => {}));
	});

	it("un borrador que reutiliza una entidad nacida en otro Espacio lo avisa junto a Confirmar y Descartar, que no cambian", () => {
		const homonimos = [{ entidad: "Modelo", espacio: "Sistemas" }];
		const s = borradorDeConocimiento({ ...BORRADOR, estado: "pendiente", homonimos });
		const r = raiz(s) as Record<string, unknown>;
		assert.deepEqual(r.homonimos, homonimos);
		assert.deepEqual(r.confirmar, { functionCall: { "@call": "confirmarBorrador", args: { id: "d1" } } });
		assert.ok(crearProcesador(s, "BorradorDeConocimiento:d1", () => {}), "el catálogo acepta el campo");
		for (const sin of [undefined, []]) assert.equal((raiz(borradorDeConocimiento({ ...BORRADOR, estado: "pendiente", homonimos: sin })) as Record<string, unknown>).homonimos, undefined);

		const html = renderToStaticMarkup(<BorradorDeConocimientoVista estado="pendiente" {...BORRADOR} homonimos={homonimos} confirmar={() => {}} descartar={() => {}} />);
		assert.match(html, /«Modelo» ya existe, nacida en Sistemas\./);
		assert.match(html, /Confirmar la reutiliza[\s\S]*descarta el borrador[\s\S]*otro nombre/);
		assert.match(html, />Confirmar<[\s\S]*>Descartar</);
		assert.doesNotMatch(renderToStaticMarkup(<BorradorDeConocimientoVista estado="pendiente" {...BORRADOR} confirmar={() => {}} descartar={() => {}} />), /ya existe/);
		assert.doesNotMatch(renderToStaticMarkup(<BorradorDeConocimientoVista estado="confirmado" {...BORRADOR} homonimos={homonimos} />), /ya existe/, "resuelto, ya no hay nada que decidir");
	});

	it("BorradorDeConocimiento resuelto: una línea con el estado y el resumen", () => {
		const html = renderToStaticMarkup(<BorradorDeConocimientoVista estado="confirmado" {...BORRADOR} />);
		assert.match(html, /Hecho para la base ·[\s\S]*confirmado:[\s\S]*ModeloA obtiene F1 0,81 en AlphaSet\./);
		assert.doesNotMatch(html, /<button[^>]*>(Confirmar|Descartar)</);
	});

	it("CierreDeBloque: en llano («Qué ha cambiado», «Te queda la duda»), la unidad es enlace solo con a dónde ir; sin nada, la fecha", () => {
		const con = renderToStaticMarkup(<CierreDeBloqueVista unidad="Regla de la cadena" fecha="2026-11-20" delta="Distingo la cadena" dudas="¿Y tres?" abrir={() => {}} />);
		assert.match(con, /Cierre ·[\s\S]*<button[^>]*>Regla de la cadena<\/button>[\s\S]*Qué ha cambiado: Distingo la cadena[\s\S]*Te queda la duda: ¿Y tres\?/);
		assert.doesNotMatch(con, /Δ|· \?/, "sin símbolos");
		for (const vacia of ["ninguna", "Ninguna.", "  ", "no"]) {
			const html = renderToStaticMarkup(<CierreDeBloqueVista unidad="Regla de la cadena" fecha="2026-11-20" delta="Distingo la cadena" dudas={vacia} />);
			assert.doesNotMatch(html, /duda/, `«${vacia}» no es una duda`);
		}
		const sin = renderToStaticMarkup(<CierreDeBloqueVista unidad="Regla de la cadena" fecha="2026-11-20" />);
		assert.match(sin, /Cierre ·[\s\S]*Regla de la cadena[\s\S]*· 20 nov 2026/);
		assert.doesNotMatch(sin, /<button|Δ|Qué ha cambiado|duda/);
	});
});

describe("las acciones son funciones locales que llaman a Estudio sin abrir turno", () => {
	it("Aceptar la capacidad llama a aceptar-sugerencia con la revisión leída; Descartar, a descartar-sugerencia", async () => {
		const llamadas = estudioFalso(() => ({ body: { result: {} } }));
		const a = await montarSuperficie(propuestaDeCapacidad({ ...CAPACIDAD, estado: "pendiente" }));
		await a.pulsar(a.boton(/^Aceptar$/));
		assert.ok(a.boton(/Un momento/)?.hasAttribute("disabled"), "bloqueada hasta que se relea");
		const d = await montarSuperficie(propuestaDeCapacidad({ ...CAPACIDAD, estado: "pendiente" }));
		await d.pulsar(d.boton(/^Descartar$/));
		assert.deepEqual(llamadas, [
			{ operation: "aceptar-sugerencia", input: { id: "u1", expectedRevision: 3 } },
			{ operation: "descartar-sugerencia", input: { id: "u1", expectedRevision: 3 } },
		]);
		assert.deepEqual([...a.haciaElAgente, ...d.haciaElAgente], []);
	});

	it("Aceptar la unidad propuesta llama a confirmar-unidad, la misma operación que «Revisar propuesta»; Descartar, a archivar-unidad", async () => {
		const llamadas = estudioFalso(() => ({ body: { result: {} } }));
		const a = await montarSuperficie(propuestaDeUnidad({ ...UNIDAD, estado: "pendiente" }));
		await a.pulsar(a.boton(/^Aceptar$/));
		const d = await montarSuperficie(propuestaDeUnidad({ ...UNIDAD, estado: "pendiente" }));
		await d.pulsar(d.boton(/^Descartar$/));
		assert.deepEqual(llamadas, [
			{ operation: "confirmar-unidad", input: { id: "u1", expectedRevision: 3 } },
			{ operation: "archivar-unidad", input: { id: "u1", expectedRevision: 3 } },
		]);
		assert.deepEqual([...a.haciaElAgente, ...d.haciaElAgente], []);
	});

	it("Confirmar el borrador llama a kb-confirmar con su id y Descartar a kb-descartar, sin turno", async () => {
		const llamadas = estudioFalso(() => ({ body: { result: {} } }));
		const a = await montarSuperficie(borradorDeConocimiento({ ...BORRADOR, estado: "pendiente" }));
		await a.pulsar(a.boton(/^Confirmar$/));
		const d = await montarSuperficie(borradorDeConocimiento({ ...BORRADOR, estado: "pendiente" }));
		await d.pulsar(d.boton(/^Descartar$/));
		assert.deepEqual(llamadas, [
			{ operation: "kb-confirmar", input: { draftIds: ["d1"] } },
			{ operation: "kb-descartar", input: { draftId: "d1" } },
		]);
		assert.deepEqual([...a.haciaElAgente, ...d.haciaElAgente], []);
	});

	it("si Estudio rechaza la confirmación, el error se ve y la superficie se desbloquea para reintentar", async () => {
		estudioFalso(() => ({ status: 500, body: { error: "La cita ya no se verifica" } }));
		const m = await montarSuperficie(borradorDeConocimiento({ ...BORRADOR, estado: "pendiente" }));
		await m.pulsar(m.boton(/^Confirmar$/));
		assert.match(m.host.querySelector('[role="alert"]')?.textContent ?? "", /ya no se verifica/);
		assert.equal(m.boton(/^Confirmar$/)?.hasAttribute("disabled"), false);
	});

	it("la unidad del cierre se abre sin llamar a Estudio ni enviar nada al agente", async () => {
		const llamadas = estudioFalso(() => ({ body: { result: null } }));
		const m = await montarSuperficie(cierreDeBloque(CIERRE));
		assert.match(m.host.textContent ?? "", /Cierre · Regla de la cadena[\s\S]*Qué ha cambiado: Distingo la cadena del producto[\s\S]*Te queda la duda: ¿Y con tres funciones\?/);
		await m.pulsar(m.boton(/Regla de la cadena/));
		assert.deepEqual([llamadas, m.haciaElAgente], [[], []]);
	});
});

describe("el chat, la unidad y «Por decidir» leen lo mismo: el registro", () => {
	function canal() {
		const manejadores = new Map<string, (raw: string) => void>();
		const fuente: NotifySource = { close() {}, onOpen() {}, onEvent(nombre, cb) { manejadores.set(nombre, cb); } };
		return { fuente, avisar: async (nombre: string) => { await act(async () => manejadores.get(nombre)!("{}")); } };
	}

	it("la capacidad leída del registro: lo decidido fuera (aviso) sale resuelto aquí", async () => {
		let estado: "pendiente" | "aceptada" = "pendiente";
		const llamadas = estudioFalso(() => ({ body: { result: { surface: propuestaDeCapacidad({ ...CAPACIDAD, estado }) } } }));
		const c = canal();
		const m = await montar(<ServerEventsProvider connect={() => c.fuente}><SuperficieDeRegistro componente="PropuestaDeCapacidad" id="u1" /></ServerEventsProvider>);
		await esperar(() => m.boton(/^Aceptar$/));
		assert.deepEqual(llamadas[0], { operation: "superficie", input: { componente: "PropuestaDeCapacidad", id: "u1" } });
		assert.equal(m.boton(/Abrir la unidad/), undefined, "en la página de la unidad no se ofrece");
		estado = "aceptada";
		await c.avisar("estudio-changed");
		await esperar(() => /aceptada:/.test(m.host.textContent ?? ""));
		assert.equal(m.boton(/^Aceptar$/), undefined);
	});

	it("tras confirmar el borrador desde la superficie se relee en el acto y sale resuelto", async () => {
		let estado: "pendiente" | "confirmado" = "pendiente";
		const llamadas = estudioFalso((operation) => {
			if (operation === "kb-confirmar") { estado = "confirmado"; return { body: { result: "abc" } }; }
			return { body: { result: { surface: borradorDeConocimiento({ ...BORRADOR, estado }) } } };
		});
		const m = await montar(<ServerEventsProvider connect={() => canal().fuente}><SuperficieDeRegistro componente="BorradorDeConocimiento" id="d1" /></ServerEventsProvider>);
		await esperar(() => m.boton(/^Confirmar$/));
		await m.pulsar(m.boton(/^Confirmar$/));
		await esperar(() => /confirmado:/.test(m.host.textContent ?? ""));
		assert.deepEqual(llamadas.map((l) => l.operation), ["superficie", "kb-confirmar", "superficie"]);
		assert.doesNotMatch(m.host.textContent ?? "", /Un momento/);
	});

	it("«Abrir la unidad» navega con el id de la unidad; el cierre y la capacidad solo lo ofrecen con `navegarUnidad`", async () => {
		const llamadas = estudioFalso((_op, input) => ({
			body: { result: { surface: (input as { componente: string }).componente === "CierreDeBloque" ? cierreDeBloque(CIERRE) : propuestaDeCapacidad({ ...CAPACIDAD, estado: "pendiente" }) } },
		}));
		const abiertas: string[] = [];
		const cap = await montar(<ServerEventsProvider connect={() => canal().fuente}><SuperficieDeRegistro componente="PropuestaDeCapacidad" id="u1" navegarUnidad={(id) => abiertas.push(id)} /></ServerEventsProvider>);
		await esperar(() => cap.boton(/Abrir la unidad/));
		await cap.pulsar(cap.boton(/Abrir la unidad/));
		const cierre = await montar(<ServerEventsProvider connect={() => canal().fuente}><SuperficieDeRegistro componente="CierreDeBloque" id="u1:0" navegarUnidad={(id) => abiertas.push(id)} /></ServerEventsProvider>);
		await esperar(() => cierre.boton(/Regla de la cadena/));
		await cierre.pulsar(cierre.boton(/Regla de la cadena/));
		assert.deepEqual(abiertas, ["u1", "u1"]);
		assert.deepEqual(llamadas.map((l) => l.operation), ["superficie", "superficie"], "navegar no llama a Estudio");
		const sin = await montar(<ServerEventsProvider connect={() => canal().fuente}><SuperficieDeRegistro componente="CierreDeBloque" id="u1:0" /></ServerEventsProvider>);
		await esperar(() => /Cierre ·/.test(sin.host.textContent ?? ""));
		assert.equal(sin.boton(/Regla de la cadena/), undefined, "sin a dónde ir, la unidad es texto");
	});

	it("CierreDeBloque: «Practicar esta unidad» solo con unidad activa y a dónde navegar, y lleva a la pantalla de práctica de la unidad", async () => {
		const vista = (practicar?: () => void) => renderToStaticMarkup(<CierreDeBloqueVista unidad="Regla de la cadena" fecha="2026-11-20" practicar={practicar} />);
		assert.match(vista(() => {}), /<button[^>]*>Practicar esta unidad<\/button>/);
		assert.doesNotMatch(vista(), /Practicar esta unidad/);

		const activa = { ...CIERRE, rutaPracticar: rutaPracticar(CIERRE.unitId) };
		assert.ok(JSON.stringify(raiz(cierreDeBloque(activa))).includes('"practicar":{"functionCall":{"@call":"abrirDestino","args":{"ruta":"/practicar/u1"}}}'), "la ruta es la de rutaPracticar");
		assert.equal((raiz(cierreDeBloque(CIERRE)) as Record<string, unknown>).practicar, undefined, "sin ruta, sin acción");

		let conRuta = true;
		estudioFalso(() => ({ body: { result: { surface: cierreDeBloque(conRuta ? activa : CIERRE) } } }));
		const rutas: string[] = [];
		const m = await montar(<ServerEventsProvider connect={() => canal().fuente}><SuperficieDeRegistro componente="CierreDeBloque" id="u1:0" navegarRuta={(r) => rutas.push(r)} /></ServerEventsProvider>);
		await esperar(() => m.boton(/Practicar esta unidad/));
		await m.pulsar(m.boton(/Practicar esta unidad/));
		assert.ok(rutas.length === 1 && rutas[0] === rutaPracticar("u1"), "navega a la práctica de la unidad: " + rutas.join(","));

		const sinDestino = await montar(<ServerEventsProvider connect={() => canal().fuente}><SuperficieDeRegistro componente="CierreDeBloque" id="u1:0" /></ServerEventsProvider>);
		await esperar(() => /Cierre ·/.test(sinDestino.host.textContent ?? ""));
		assert.equal(sinDestino.boton(/Practicar esta unidad/), undefined, "sin a dónde navegar, no se ofrece");

		conRuta = false;
		const archivada = await montar(<ServerEventsProvider connect={() => canal().fuente}><SuperficieDeRegistro componente="CierreDeBloque" id="u1:0" navegarRuta={(r) => rutas.push(r)} /></ServerEventsProvider>);
		await esperar(() => /Cierre ·/.test(archivada.host.textContent ?? ""));
		assert.equal(archivada.boton(/Practicar esta unidad/), undefined, "unidad no activa: sin botón");
	});

	it("un registro que Estudio no tiene cae a la alternativa (en el chat, la traza)", async () => {
		estudioFalso(() => ({ body: { result: null } }));
		const m = await montar(<ServerEventsProvider connect={() => canal().fuente}><SuperficieDeRegistro componente="CierreDeBloque" id="u1:7" fallback={<p id="traza">traza</p>} /></ServerEventsProvider>);
		await esperar(() => m.host.querySelector("#traza"));
		assert.equal(m.host.querySelector("#traza")?.textContent, "traza");
	});
});

async function esperar(condicion: () => unknown, intentos = 200) {
	for (let i = 0; i < intentos; i++) {
		if (condicion()) return;
		await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
	}
	assert.fail("la condición no se cumplió a tiempo");
}
