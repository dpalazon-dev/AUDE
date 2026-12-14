/**
 * Crear un plan en Planes (linkedom): el plan se crea en segundo plano y solo se abre si sigues en Planes cuando responde; si te
 * fuiste, queda creado y no hay navegación que pise la tuya. El cliente externo, `fetch`, se simula.
 */

import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import { document, window } from "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Root } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime.js";
import { installModalDom } from "./modal-dom.ts";
import { ServerEventsProvider, type NotifySource } from "../components/server-events.tsx";
import { PaginaPlanes } from "../components/estudio/planes-pagina.tsx";

// Foco y escritura observables sobre linkedom, como en las demás pruebas de pantallas con campos.
installModalDom({ document, window } as unknown as Parameters<typeof installModalDom>[0]);
// Sin atributo, el tipo de un campo es «text», como en el navegador; React solo vigila los cambios de los de texto.
Object.defineProperty(window.HTMLInputElement.prototype, "type", { configurable: true, get(this: HTMLInputElement) { return this.getAttribute("type") ?? "text"; } });

Object.assign(window, { getSelection: () => ({ anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0 }) });

const fetchOriginal = globalThis.fetch;
let operaciones: string[] = [];
let responderCrear: () => void = () => {};
let empujes: string[] = [];
let montado: { root: Root; host: HTMLElement } | null = null;

beforeEach(() => {
	operaciones = [];
	empujes = [];
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		const { operation } = JSON.parse(String(init?.body)) as { operation: string };
		operaciones.push(operation);
		if (operation === "crear-plan") {
			await new Promise<void>((resolver) => { responderCrear = resolver; });
			return Response.json({ result: { id: "p-nuevo" } });
		}
		return Response.json({ result: { planes: [], sinPlan: [] } });
	}) as typeof fetch;
});

afterEach(async () => {
	if (montado) {
		await act(async () => { montado!.root.unmount(); });
		montado.host.remove();
		montado = null;
	}
	globalThis.fetch = fetchOriginal;
});

async function montar(ruta: string) {
	const fuente: NotifySource = { close() {}, onOpen() {}, onEvent() {} };
	const router = { bfcacheId: "x", back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push: (r: string) => { empujes.push(r); }, replace() {}, async prefetch() {} };
	const host = document.createElement("div") as unknown as HTMLElement;
	document.body.append(host);
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(host);
	montado = { root, host };
	const pagina = (pathname: string) => (
		<AppRouterContext.Provider value={router}><PathnameContext.Provider value={pathname}><ServerEventsProvider connect={() => fuente}><PaginaPlanes /></ServerEventsProvider></PathnameContext.Provider></AppRouterContext.Provider>
	);
	await act(async () => { root.render(pagina(ruta)); });
	return { irA: async (pathname: string) => { await act(async () => { root.render(pagina(pathname)); }); } };
}

/** Escribe el objetivo y envía el formulario, como lo hace quien crea un plan. */
async function crearPlan(objetivo: string) {
	await act(async () => { (document.querySelector('[data-testid="nuevo-plan"]') as HTMLElement).click(); });
	const campo = document.querySelector('[data-testid="objetivo-plan-nuevo"]') as HTMLInputElement;
	assert.ok(campo, "el campo del objetivo aparece");
	// React sigue el campo activo por `focusin` para detectar lo que se escribe: sobre linkedom hay que darle el foco.
	await act(async () => { campo.focus(); });
	await act(async () => {
		// El setter del prototipo, no el de la instancia, que React vigila: así ve el cambio.
		Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!.call(campo, objetivo);
		campo.dispatchEvent(new window.Event("input", { bubbles: true }));
		// Sobre linkedom, React detecta el cambio al soltar la tecla.
		campo.dispatchEvent(Object.assign(new window.Event("keyup", { bubbles: true }), { key: "N" }));
	});
	await act(async () => { campo.closest("form")!.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })); });
	assert.ok(operaciones.includes("crear-plan"), "la creación se pidió");
}

const responder = async () => { await act(async () => { responderCrear(); await new Promise((r) => setTimeout(r, 20)); }); };

describe("PaginaPlanes: crear un plan", () => {
	it("si sigues en Planes cuando responde, abre el plan", async () => {
		await montar("/planes");
		await crearPlan("Entender las GNN");
		await responder();
		assert.deepEqual(empujes, ["/plan/p-nuevo"]);
	});

	it("si la página se desmonta antes de que responda, el plan queda creado y no hay navegación", async () => {
		await montar("/planes");
		await crearPlan("Entender las GNN");
		await act(async () => { montado!.root.unmount(); });
		montado!.host.remove();
		montado = null;
		await act(async () => { responderCrear(); await new Promise((r) => setTimeout(r, 20)); });
		assert.deepEqual(empujes, []);
	});

	it("si ya no estás en /planes cuando responde, tampoco navega", async () => {
		const m = await montar("/planes");
		await crearPlan("Entender las GNN");
		await m.irA("/");
		await responder();
		assert.deepEqual(empujes, []);
	});
});

describe("PaginaPlanes: navegar mientras se crea el plan", () => {
	/** Un control fuera de Planes, como los de la barra lateral: navega con su propio `router.push`, que aquí no existe. */
	function controlFuera(etiqueta: string) {
		const boton = document.createElement("button") as unknown as HTMLElement;
		boton.textContent = etiqueta;
		document.body.append(boton);
		return boton;
	}

	it("si pulsas un control de fuera (la barra lateral) antes de que responda, el plan queda creado y no hay salto", async () => {
		await montar("/planes");
		const inicio = controlFuera("Inicio");
		await crearPlan("Entender las GNN");
		await act(async () => { inicio.click(); });
		await responder();
		inicio.remove();
		assert.deepEqual(empujes, []);
	});

	it("si pulsas un enlace de fuera antes de que responda, tampoco salta", async () => {
		await montar("/planes");
		const enlace = document.createElement("a") as unknown as HTMLElement;
		enlace.setAttribute("href", "/");
		document.body.append(enlace);
		await crearPlan("Entender las GNN");
		await act(async () => { enlace.click(); });
		await responder();
		enlace.remove();
		assert.deepEqual(empujes, []);
	});

	it("una pulsación anterior a la creación no la cancela", async () => {
		await montar("/planes");
		const inicio = controlFuera("Inicio");
		await act(async () => { inicio.click(); });
		await crearPlan("Entender las GNN");
		await responder();
		inicio.remove();
		assert.deepEqual(empujes, ["/plan/p-nuevo"]);
	});
});
