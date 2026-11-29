/**
 * `DibujoDelTutor` (ticket 25), montado de verdad (linkedom) con el renderer A2UI y el catálogo `estudio`: la plantilla valida
 * contra el catálogo; quitar es una función local que llama a `/api/estudio` sin abrir turno (el cliente externo, `fetch`, se
 * simula), avisa de la decisión con lo que respondió Estudio y, si falla, deja el error a la vista; y el dibujo sigue pasando por
 * el mismo saneado de siempre (`sinDirectivas`), que se comprueba en `dibujos-cuaderno-estudio`.
 */

import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import { document } from "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { Root } from "react-dom/client";
import { crearProcesador } from "../components/a2ui/procesador.ts";
import Superficie from "../components/a2ui/superficie.tsx";
import { dibujoDelTutor, idDeDibujo, partesDeDibujo } from "../src/core/a2ui/dibujo-del-tutor.ts";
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

const DATOS = { cuadernoId: "nb1", comentarioId: "c1", dibujoId: "d1", codigo: 'flowchart TD\n  A --> B', firma: "Profesor" };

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

async function montarSuperficie(mensaje: A2uiCreateSurface) {
	const haciaElAgente: A2uiActionMessage[] = [];
	const host = document.createElement("div") as unknown as HTMLElement;
	document.body.append(host);
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(host);
	roots.push({ root, host });
	await act(async () => {
		root.render(<Superficie mensaje={mensaje} surfaceId={mensaje.createSurface.surfaceId} activa onAction={async (a) => { haciaElAgente.push(a); return true; }} />);
	});
	return { host, haciaElAgente };
}

describe("plantilla", () => {
	it("el id del registro es <cuaderno>:<comentario>:<dibujo> y se deshace; lo que no tiene esa forma no es un id", () => {
		assert.equal(idDeDibujo(DATOS), "nb1:c1:d1");
		assert.deepEqual(partesDeDibujo("nb1:c1:d1"), { cuadernoId: "nb1", comentarioId: "c1", dibujoId: "d1" });
		assert.equal(partesDeDibujo("nb1:c1"), null);
		assert.equal(partesDeDibujo("nb1:c1:d1:x"), null);
	});

	it("lleva el código, la firma, ocupado/error y la función local de quitarlo con los ids del registro", () => {
		const s = dibujoDelTutor(DATOS);
		assert.equal(s.createSurface.surfaceId, "DibujoDelTutor:nb1:c1:d1");
		assert.deepEqual(s.createSurface.dataModel, { ocupado: false, error: "" });
		const r = s.createSurface.components[0] as Record<string, unknown>;
		assert.deepEqual([r.component, r.codigo, r.firma], ["DibujoDelTutor", DATOS.codigo, "Profesor"]);
		assert.deepEqual(r.quitar, { functionCall: { "@call": "quitarDibujo", args: { cuadernoId: "nb1", comentarioId: "c1", dibujoId: "d1" } } });
	});

	it("valida contra el catálogo `estudio` del renderer", () => {
		const s = dibujoDelTutor(DATOS);
		assert.ok(crearProcesador(s, s.createSurface.surfaceId, () => {}));
	});
});

describe("quitar es una función local que llama a Estudio sin abrir turno", () => {
	it("llama a quitar-dibujo con cuaderno, comentario y dibujo, avisa de la decisión con la respuesta y no envía nada al agente", async () => {
		const llamadas = estudioFalso(() => ({ body: { result: { id: "nb1", revision: 5 } } }));
		const decidida: DetalleDeDecision[] = [];
		const despues = (e: Event) => { decidida.push((e as CustomEvent<DetalleDeDecision>).detail); };
		window.addEventListener(EVENTO_DECISION, despues);
		try {
			const m = await montarSuperficie(dibujoDelTutor(DATOS));
			const boton = m.host.querySelector("[data-quitar-dibujo]");
			assert.ok(boton, "hay botón de quitar");
			await act(async () => { (boton as HTMLElement).click(); });
			await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
			assert.deepEqual(m.haciaElAgente, []);
		} finally {
			window.removeEventListener(EVENTO_DECISION, despues);
		}
		assert.deepEqual(llamadas, [{ operation: "quitar-dibujo", input: { id: "nb1", commentId: "c1", dibujoId: "d1" } }]);
		assert.deepEqual(decidida, [{ operacion: "quitar-dibujo", id: "nb1:c1:d1", resultado: { id: "nb1", revision: 5 } }]);
	});

	it("antes de quitar avisa a quien guarda la página, para que la llamada espere su turno", async () => {
		estudioFalso(() => ({ body: { result: {} } }));
		const vistos: string[] = [];
		const antes = (e: Event) => { const d = (e as CustomEvent<DetalleDeAntesDeDecidir>).detail; vistos.push(`${d.operacion}|${d.id}`); };
		window.addEventListener(EVENTO_ANTES_DE_DECIDIR, antes);
		try {
			const m = await montarSuperficie(dibujoDelTutor(DATOS));
			await act(async () => { (m.host.querySelector("[data-quitar-dibujo]") as HTMLElement).click(); });
			await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
		} finally {
			window.removeEventListener(EVENTO_ANTES_DE_DECIDIR, antes);
		}
		assert.deepEqual(vistos, ["quitar-dibujo|nb1:c1:d1"]);
	});

	it("si Estudio rechaza quitarlo, el error se ve, no hay aviso de decisión y el dibujo sigue", async () => {
		estudioFalso(() => ({ status: 500, body: { error: "El dibujo no existe" } }));
		const decidida: unknown[] = [];
		const despues = (e: Event) => { decidida.push((e as CustomEvent).detail); };
		window.addEventListener(EVENTO_DECISION, despues);
		try {
			const m = await montarSuperficie(dibujoDelTutor(DATOS));
			await act(async () => { (m.host.querySelector("[data-quitar-dibujo]") as HTMLElement).click(); });
			await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
			assert.match(m.host.querySelector('figure > [role="alert"]')?.textContent ?? "", /El dibujo no existe/);
			assert.ok(m.host.querySelector("[data-dibujo]"), "el dibujo sigue");
			assert.equal(m.host.querySelector("[data-quitar-dibujo]")?.hasAttribute("disabled"), false, "se puede reintentar");
		} finally {
			window.removeEventListener(EVENTO_DECISION, despues);
		}
		assert.deepEqual(decidida, []);
	});
});
