/**
 * `PropuestaDePlan` y `CambioDelPlan` (ticket 22), montados de verdad (linkedom) con el renderer A2UI y el catálogo `estudio`:
 * las plantillas validan contra el catálogo; pendiente con sus acciones (Aceptar principal, Descartar enlace) y resuelta en
 * una línea desplegable; las acciones son funciones locales que llaman a `/api/estudio` sin abrir turno (el cliente externo,
 * `fetch`, se simula); un fallo se ve y se puede reintentar; un cambio caducado solo admite descartarse; y la superficie del
 * chat y la de la página son la misma lectura: una decisión hecha fuera (aviso `estudio-changed`) sale resuelta aquí.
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
import { CambioDelPlanVista } from "../components/a2ui/cambio-del-plan-vista.tsx";
import { PropuestaDePlanVista } from "../components/a2ui/propuesta-de-plan-vista.tsx";
import { crearProcesador } from "../components/a2ui/procesador.ts";
import { SuperficieDeRegistro } from "../components/a2ui/superficie-de-registro.tsx";
import Superficie from "../components/a2ui/superficie.tsx";
import { cambioDelPlan, propuestaDePlan } from "../src/core/a2ui/propuestas-del-plan.ts";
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

const ELEMENTOS = [{ tipo: "tema", titulo: "Regla de la cadena" }, { tipo: "hito", titulo: "Parcial", fecha: "2027-01-15" }] as const;
const PLAN = { id: "plan_1", revision: 2, objetivo: "Cálculo", elementos: ELEMENTOS } as const;
const CAMBIO = { id: "prop_1", planId: "plan_1", objetivo: "Cálculo", cambios: ["Añadir la tarea «Ejercicios»"], motivo: "Práctica" } as const;
const raiz = (s: A2uiCreateSurface) => s.createSurface.components[0]!;

/** Un `fetch` que hace de Estudio: guarda lo que se le llama y contesta lo que diga `responder`. */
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

/** Una superficie montada con el renderer real; cuenta las acciones que salen hacia el agente (ninguna debe salir). */
async function montarSuperficie(mensaje: A2uiCreateSurface) {
	const haciaElAgente: A2uiActionMessage[] = [];
	const m = await montar(
		<Superficie mensaje={mensaje} surfaceId={mensaje.createSurface.surfaceId} activa onAction={async (a) => { haciaElAgente.push(a); return true; }} />,
	);
	return { ...m, haciaElAgente };
}

describe("plantillas", () => {
	it("pendiente: contenido, estado vacío de la interacción y las dos funciones con la revisión leída; el surfaceId es componente:id", () => {
		const s = propuestaDePlan({ ...PLAN, estado: "pendiente" });
		assert.equal(s.createSurface.surfaceId, "PropuestaDePlan:plan_1");
		assert.deepEqual(s.createSurface.dataModel, { ocupado: false, error: "" });
		const r = raiz(s) as Record<string, unknown>;
		assert.deepEqual(r.aceptar, { functionCall: { "@call": "aceptarPlan", args: { id: "plan_1", revision: 2 } } });
		assert.deepEqual(r.descartar, { functionCall: { "@call": "descartarPlan", args: { id: "plan_1", revision: 2 } } });
	});

	it("resuelta: solo contenido y estado, sin acciones ni modelo de datos", () => {
		for (const estado of ["aceptado", "descartado"] as const) {
			const s = propuestaDePlan({ ...PLAN, estado });
			assert.equal(s.createSurface.dataModel, undefined);
			assert.equal((raiz(s) as Record<string, unknown>).aceptar, undefined);
			assert.equal((raiz(s) as Record<string, unknown>).descartar, undefined);
		}
		for (const estado of ["aplicado", "descartado", "caducado"] as const) {
			const r = raiz(cambioDelPlan({ ...CAMBIO, estado })) as Record<string, unknown>;
			assert.deepEqual([r.aplicar, r.descartar, r.ocupado], [undefined, undefined, undefined]);
		}
	});

	it("un cambio pendiente caducado no lleva la acción de aplicar; uno vigente, las dos", () => {
		const caducado = raiz(cambioDelPlan({ ...CAMBIO, estado: "pendiente", caducado: "el plan cambió" })) as Record<string, unknown>;
		assert.equal(caducado.aplicar, undefined);
		assert.ok(caducado.descartar);
		assert.equal(caducado.caducado, "el plan cambió");
		const vigente = raiz(cambioDelPlan({ ...CAMBIO, estado: "pendiente", caducado: null })) as Record<string, unknown>;
		assert.ok(vigente.aplicar && vigente.descartar);
		assert.equal(vigente.caducado, undefined);
	});

	it("pendiente lleva la función local de abrir el plan (la del cambio, con el id de su plan); resuelta no", () => {
		const p = raiz(propuestaDePlan({ ...PLAN, estado: "pendiente" })) as Record<string, unknown>;
		assert.deepEqual(p.abrir, { functionCall: { "@call": "abrirPlan", args: { id: "plan_1" } } });
		const c = raiz(cambioDelPlan({ ...CAMBIO, estado: "pendiente", caducado: "x" })) as Record<string, unknown>;
		assert.deepEqual(c.abrir, { functionCall: { "@call": "abrirPlan", args: { id: "plan_1" } } });
		assert.equal(c.planId, "plan_1");
		assert.equal((raiz(propuestaDePlan({ ...PLAN, estado: "aceptado" })) as Record<string, unknown>).abrir, undefined);
		assert.equal((raiz(cambioDelPlan({ ...CAMBIO, estado: "aplicado" })) as Record<string, unknown>).abrir, undefined);
	});

	it("todas validan contra el catálogo `estudio` del renderer", () => {
		const todas = [
			propuestaDePlan({ ...PLAN, estado: "pendiente" }), propuestaDePlan({ ...PLAN, estado: "aceptado" }), propuestaDePlan({ ...PLAN, estado: "descartado" }),
			cambioDelPlan({ ...CAMBIO, estado: "pendiente" }), cambioDelPlan({ ...CAMBIO, estado: "pendiente", caducado: "x" }),
			cambioDelPlan({ ...CAMBIO, estado: "aplicado" }), cambioDelPlan({ ...CAMBIO, estado: "descartado" }), cambioDelPlan({ ...CAMBIO, estado: "caducado" }),
		];
		for (const s of todas) assert.ok(crearProcesador(s, s.createSurface.surfaceId, () => {}), `${raiz(s).component} ${String(raiz(s).estado)}`);
	});
});

describe("vistas", () => {
	const noop = () => {};
	it("PropuestaDePlan pendiente: objetivo y elementos en orden, Aceptar como botón y Descartar como enlace de texto", () => {
		const html = renderToStaticMarkup(<PropuestaDePlanVista estado="pendiente" objetivo="Cálculo" elementos={ELEMENTOS} aceptar={noop} descartar={noop} />);
		assert.match(html, /Cálculo[\s\S]*Regla de la cadena[\s\S]*Parcial[\s\S]*15 ene 2027/);
		assert.match(html, /<button[^>]*data-variant="default"[^>]*>Aceptar<\/button>/);
		assert.match(html, /<button[^>]*data-variant="link"[^>]*>Descartar<\/button>/);
	});

	it("PropuestaDePlan resuelta: una línea con el estado y el objetivo, y la lista dentro del desplegable", () => {
		const html = renderToStaticMarkup(<PropuestaDePlanVista estado="aceptado" objetivo="Cálculo" elementos={ELEMENTOS} />);
		assert.match(html, /Plan propuesto ·[\s\S]*aceptado:[\s\S]*Cálculo/);
		assert.doesNotMatch(html, />Aceptar<|>Descartar</);
		assert.match(html, /data-estado="aceptado"/);
	});

	it("CambioDelPlan pendiente: qué cambia, el motivo y Aplicar + Descartar", () => {
		const html = renderToStaticMarkup(<CambioDelPlanVista estado="pendiente" objetivo="Cálculo" cambios={["Añadir la tarea «Ejercicios»", "Quitar el tema «X»"]} motivo="Práctica" aplicar={noop} descartar={noop} />);
		assert.match(html, /Cambio del plan · Cálculo[\s\S]*Añadir la tarea[\s\S]*Quitar el tema[\s\S]*Práctica[\s\S]*>Aplicar<[\s\S]*>Descartar</);
	});

	it("CambioDelPlan caducado: lo dice y solo ofrece Descartar, aunque llegara una acción de aplicar", () => {
		const html = renderToStaticMarkup(<CambioDelPlanVista estado="pendiente" objetivo="Cálculo" cambios={["Quitar el tema «X»"]} caducado="el plan cambió" aplicar={noop} descartar={noop} />);
		assert.match(html, /Ya no se puede aplicar: el plan cambió\./);
		assert.doesNotMatch(html, />Aplicar</);
		assert.match(html, />Descartar</);
	});

	it("CambioDelPlan resuelto: una línea con su estado (aplicado, descartado, caducado)", () => {
		for (const estado of ["aplicado", "descartado", "caducado"] as const) {
			const html = renderToStaticMarkup(<CambioDelPlanVista estado={estado} objetivo="Cálculo" cambios={["Añadir la tarea «Ejercicios»", "Quitar «X»"]} motivo="Práctica" />);
			assert.match(html, new RegExp(`Cambio del plan ·[\\s\\S]*${estado}[\\s\\S]*Añadir la tarea «Ejercicios» y 1 más`));
			assert.doesNotMatch(html, />Aplicar<|>Descartar<|Ya no se puede aplicar/);
		}
	});
});

describe("las acciones son funciones locales que llaman a Estudio sin abrir turno", () => {
	it("Aceptar llama a aceptar-plan con la revisión leída, bloquea la superficie y no envía nada al agente", async () => {
		const llamadas = estudioFalso(() => ({ body: { result: {} } }));
		const m = await montarSuperficie(propuestaDePlan({ ...PLAN, estado: "pendiente" }));
		await m.pulsar(m.boton(/^Aceptar$/));
		assert.deepEqual(llamadas, [{ operation: "aceptar-plan", input: { id: "plan_1", expectedRevision: 2 } }]);
		assert.deepEqual(m.haciaElAgente, [], "ninguna acción sale hacia el agente: no hay turno");
		// Hasta que Estudio avisa y la superficie se vuelve a leer, queda bloqueada: no se decide dos veces.
		assert.ok(m.boton(/Un momento/)?.hasAttribute("disabled"));
		assert.ok(m.boton(/^Descartar$/)?.hasAttribute("disabled"));
	});

	it("Descartar el plan llama a descartar-plan", async () => {
		const llamadas = estudioFalso(() => ({ body: { result: null } }));
		const m = await montarSuperficie(propuestaDePlan({ ...PLAN, estado: "pendiente" }));
		await m.pulsar(m.boton(/^Descartar$/));
		assert.deepEqual(llamadas, [{ operation: "descartar-plan", input: { id: "plan_1", expectedRevision: 2 } }]);
		assert.deepEqual(m.haciaElAgente, []);
	});

	it("Aplicar llama a aplicar-propuesta y Descartar un cambio, a rechazar-propuesta", async () => {
		const llamadas = estudioFalso(() => ({ body: { result: null } }));
		const a = await montarSuperficie(cambioDelPlan({ ...CAMBIO, estado: "pendiente" }));
		await a.pulsar(a.boton(/^Aplicar$/));
		const d = await montarSuperficie(cambioDelPlan({ ...CAMBIO, estado: "pendiente" }));
		await d.pulsar(d.boton(/^Descartar$/));
		assert.deepEqual(llamadas, [{ operation: "aplicar-propuesta", input: { id: "prop_1" } }, { operation: "rechazar-propuesta", input: { id: "prop_1" } }]);
		assert.deepEqual([...a.haciaElAgente, ...d.haciaElAgente], []);
	});

	it("un cambio caducado solo se puede descartar: no hay botón de aplicar", async () => {
		const llamadas = estudioFalso(() => ({ body: { result: null } }));
		const m = await montarSuperficie(cambioDelPlan({ ...CAMBIO, estado: "pendiente", caducado: "otro cambio ya tocó el tema" }));
		assert.equal(m.boton(/Aplicar/), undefined);
		assert.match(m.host.textContent ?? "", /Ya no se puede aplicar: otro cambio ya tocó el tema\./);
		await m.pulsar(m.boton(/^Descartar$/));
		assert.deepEqual(llamadas.map((l) => l.operation), ["rechazar-propuesta"]);
	});

	it("un segundo clic mientras la primera decisión está en vuelo no lanza otra", async () => {
		const llamadas = estudioFalso(() => ({ body: { result: {} } }));
		const m = await montarSuperficie(propuestaDePlan({ ...PLAN, estado: "pendiente" }));
		const aceptar = m.boton(/^Aceptar$/) as HTMLElement;
		await act(async () => { aceptar.click(); aceptar.click(); });
		assert.deepEqual(llamadas.map((l) => l.operation), ["aceptar-plan"]);
	});

	it("si Estudio rechaza la decisión, el error se ve, la superficie se desbloquea y se puede reintentar", async () => {
		let n = 0;
		const llamadas = estudioFalso(() => (++n === 1 ? { status: 500, body: { error: "Esto cambió mientras tanto: vuelve a cargarlo e inténtalo de nuevo" } } : { body: { result: {} } }));
		const m = await montarSuperficie(propuestaDePlan({ ...PLAN, estado: "pendiente" }));
		await m.pulsar(m.boton(/^Aceptar$/));
		assert.match(m.host.querySelector('[role="alert"]')?.textContent ?? "", /cambió mientras tanto/);
		assert.equal(m.boton(/^Aceptar$/)?.hasAttribute("disabled"), false);
		await m.pulsar(m.boton(/^Aceptar$/));
		assert.equal(llamadas.length, 2);
		assert.equal(m.host.querySelector('[role="alert"]'), null, "el reintento limpia el error");
	});
});

describe("el chat y la página leen lo mismo: el registro", () => {
	function canal() {
		const manejadores = new Map<string, (raw: string) => void>();
		const fuente: NotifySource = { close() {}, onOpen() {}, onEvent(nombre, cb) { manejadores.set(nombre, cb); } };
		return { fuente, avisar: async (nombre: string) => { await act(async () => manejadores.get(nombre)!("{}")); } };
	}

	it("lee la superficie por el id del registro y, tras un aviso de Estudio, la vuelve a leer: lo decidido fuera sale resuelto", async () => {
		let estado: "pendiente" | "aceptado" = "pendiente";
		const llamadas = estudioFalso(() => ({ body: { result: { surface: propuestaDePlan({ ...PLAN, estado }) } } }));
		const c = canal();
		const m = await montar(<ServerEventsProvider connect={() => c.fuente}><SuperficieDeRegistro componente="PropuestaDePlan" id="plan_1" /></ServerEventsProvider>);
		// El renderer se carga bajo demanda (next/dynamic): se espera a que pinte.
		await esperar(() => m.boton(/^Aceptar$/));
		assert.deepEqual(llamadas[0], { operation: "superficie", input: { componente: "PropuestaDePlan", id: "plan_1" } });
		assert.match(m.host.textContent ?? "", /Plan propuesto/);

		// Quien estudia lo acepta en la página del plan, sin turno: el registro cambia y Estudio avisa.
		estado = "aceptado";
		await c.avisar("estudio-changed");
		await esperar(() => /aceptado:/.test(m.host.textContent ?? ""));
		assert.equal(m.boton(/^Aceptar$/), undefined);
		assert.equal(llamadas.length, 2);
	});

	it("tras aceptar desde la superficie se relee en el acto, sin esperar al aviso: sale resuelta y nunca se queda en «Un momento…»", async () => {
		let estado: "pendiente" | "aceptado" = "pendiente";
		const llamadas = estudioFalso((operation) => {
			if (operation === "aceptar-plan") { estado = "aceptado"; return { body: { result: {} } }; }
			return { body: { result: { surface: propuestaDePlan({ ...PLAN, estado }) } } };
		});
		const m = await montar(<ServerEventsProvider connect={() => canal().fuente}><SuperficieDeRegistro componente="PropuestaDePlan" id="plan_1" /></ServerEventsProvider>);
		await esperar(() => m.boton(/^Aceptar$/));
		await m.pulsar(m.boton(/^Aceptar$/));
		await esperar(() => /aceptado:/.test(m.host.textContent ?? ""));
		assert.deepEqual(llamadas.map((l) => l.operation), ["superficie", "aceptar-plan", "superficie"]);
		assert.doesNotMatch(m.host.textContent ?? "", /Un momento/);
	});

	it("si la acción falla no se relee: la superficie vuelve a su estado con el error visible", async () => {
		const llamadas = estudioFalso((operation) => operation === "aplicar-propuesta"
			? { status: 500, body: { error: "Este cambio del plan ya no encaja" } }
			: { body: { result: { surface: cambioDelPlan({ ...CAMBIO, estado: "pendiente" }) } } });
		const m = await montar(<ServerEventsProvider connect={() => canal().fuente}><SuperficieDeRegistro componente="CambioDelPlan" id="prop_1" /></ServerEventsProvider>);
		await esperar(() => m.boton(/^Aplicar$/));
		await m.pulsar(m.boton(/^Aplicar$/));
		assert.deepEqual(llamadas.map((l) => l.operation), ["superficie", "aplicar-propuesta"]);
		assert.match(m.host.querySelector('[role="alert"]')?.textContent ?? "", /ya no encaja/);
		assert.equal(m.boton(/^Aplicar$/)?.hasAttribute("disabled"), false);
	});

	it("«Abrir el plan» navega al plan sin abrir turno ni llamar a Estudio; sin `navegar` (la página del plan) no se ofrece", async () => {
		const llamadas = estudioFalso(() => ({ body: { result: { surface: cambioDelPlan({ ...CAMBIO, estado: "pendiente" }) } } }));
		const abiertos: string[] = [];
		const m = await montar(<ServerEventsProvider connect={() => canal().fuente}><SuperficieDeRegistro componente="CambioDelPlan" id="prop_1" navegar={(id) => abiertos.push(id)} /></ServerEventsProvider>);
		await esperar(() => m.boton(/Abrir el plan/));
		await m.pulsar(m.boton(/Abrir el plan/));
		assert.deepEqual(abiertos, ["plan_1"]);
		assert.deepEqual(llamadas.map((l) => l.operation), ["superficie"]);
		const sola = await montar(<ServerEventsProvider connect={() => canal().fuente}><SuperficieDeRegistro componente="CambioDelPlan" id="prop_1" /></ServerEventsProvider>);
		await esperar(() => sola.boton(/^Aplicar$/));
		assert.equal(sola.boton(/Abrir el plan/), undefined);
	});

	it("un registro que Estudio no tiene cae a la alternativa (en el chat, la traza)", async () => {
		estudioFalso(() => ({ body: { result: null } }));
		const m = await montar(<ServerEventsProvider connect={() => canal().fuente}><SuperficieDeRegistro componente="CambioDelPlan" id="nada" fallback={<p id="traza">traza</p>} /></ServerEventsProvider>);
		await esperar(() => m.host.querySelector("#traza"));
		assert.equal(m.host.querySelector("#traza")?.textContent, "traza");
	});

	it("una lectura que falla después de otra buena deja la buena en pantalla", async () => {
		let fallar = false;
		estudioFalso(() => (fallar ? { status: 500, body: { error: "no" } } : { body: { result: { surface: cambioDelPlan({ ...CAMBIO, estado: "pendiente" }) } } }));
		const c = canal();
		const m = await montar(<ServerEventsProvider connect={() => c.fuente}><SuperficieDeRegistro componente="CambioDelPlan" id="prop_1" /></ServerEventsProvider>);
		await esperar(() => m.boton(/^Aplicar$/));
		fallar = true;
		await c.avisar("estudio-changed");
		assert.ok(m.boton(/^Aplicar$/));
	});
});

async function esperar(condicion: () => unknown, intentos = 200) {
	for (let i = 0; i < intentos; i++) {
		if (condicion()) return;
		await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
	}
	assert.fail("la condición no se cumplió a tiempo");
}
