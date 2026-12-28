/**
 * La página de recomendaciones conectada (linkedom): al abrirla anota «mostrada» una vez por cada vigente sin ver, y un fallo de
 * esa anotación (porque ya no está vigente) no se dice en la página. El cliente externo, `fetch`, se simula.
 */

import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import { document } from "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Root } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { ServerEventsProvider, type NotifySource } from "../components/server-events.tsx";
import { BLOQUES, PaginaRecomendaciones } from "../components/estudio/recomendaciones-pagina.tsx";
import { TIPOS_DE_RECOMENDACION, recomendacionDelTutor } from "../src/core/a2ui/recomendacion-del-tutor.ts";

const vigente = (id: string, mostradaEn: string | null) =>
	({ id, tipo: "planificar-tarea", ancla: { tipo: "plan", id: "p1" }, elementoId: "t1", mostradaEn, titulo: `Tarea ${id}`, objeto: "Dominar álgebra" });

const roots: { root: Root; host: HTMLElement }[] = [];
const fetchOriginal = globalThis.fetch;
let operaciones: { operation: string; input: unknown }[] = [];
let lista: ReturnType<typeof vigente>[] = [];
let mostradaFalla = false;

beforeEach(() => {
	operaciones = [];
	mostradaFalla = false;
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		const { operation, input } = JSON.parse(String(init?.body)) as { operation: string; input: { id?: string } };
		operaciones.push({ operation, input });
		if (operation === "recomendaciones") return Response.json({ result: lista });
		if (operation === "superficie") return Response.json({ result: { surface: recomendacionDelTutor({ id: input.id!, estado: "vigente", tipo: "planificar-tarea", titulo: `Tarea ${input.id}`, consejo: `Plantea «Tarea ${input.id}» antes de empezar`, porque: "Sigue pendiente.", visto: "Visto.", recomendado: "Recomendado." }) } });
		if (operation === "mostrada-recomendacion" && mostradaFalla) return Response.json({ error: "Esta recomendación ya no está vigente." }, { status: 409 });
		if (operation === "por-decidir") return Response.json({ result: { planes: [], cambios: [], sugerencias: [], borradores: [] } });
		return Response.json({ result: {} });
	}) as typeof fetch;
});

afterEach(async () => {
	for (const { root, host } of roots.splice(0)) {
		await act(async () => { root.unmount(); });
		host.remove();
	}
	globalThis.fetch = fetchOriginal;
});

async function esperar(condicion: () => unknown, intentos = 200) {
	for (let i = 0; i < intentos; i++) {
		if (condicion()) return;
		await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
	}
	assert.fail("la condición no se cumplió a tiempo");
}

async function montar() {
	const manejadores = new Map<string, (raw: string) => void>();
	const fuente: NotifySource = { close() {}, onOpen() {}, onEvent(nombre, cb) { manejadores.set(nombre, cb); } };
	const router = { bfcacheId: "x", back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, async prefetch() {} };
	const host = document.createElement("div") as unknown as HTMLElement;
	document.body.append(host);
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(host);
	roots.push({ root, host });
	await act(async () => {
		root.render(<AppRouterContext.Provider value={router}><ServerEventsProvider connect={() => fuente}><PaginaRecomendaciones /></ServerEventsProvider></AppRouterContext.Provider>);
	});
	return { avisar: async () => { await act(async () => manejadores.get("estudio-changed")!("{}")); } };
}

const mostradas = () => operaciones.filter((o) => o.operation === "mostrada-recomendacion").map((o) => (o.input as { id: string }).id);

describe("PaginaRecomendaciones", () => {
	it("al abrir, anota «mostrada» una vez por cada una sin ver, y no las ya vistas", async () => {
		lista = [vigente("r1", null), vigente("r2", "2026-11-30T10:00:00.000Z"), vigente("r3", null)];
		const m = await montar();
		await esperar(() => mostradas().length >= 2);
		assert.deepEqual(mostradas().sort(), ["r1", "r3"]);
		// Una relectura con las mismas sin ver no repite la anotación.
		await m.avisar();
		await esperar(() => operaciones.filter((o) => o.operation === "recomendaciones").length >= 2);
		await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
		assert.deepEqual(mostradas().sort(), ["r1", "r3"]);
	});

	it("si «mostrada» falla porque ya no está vigente, la página no muestra error", async () => {
		lista = [vigente("r1", null)];
		mostradaFalla = true;
		await montar();
		await esperar(() => mostradas().length === 1);
		await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
		assert.equal(document.querySelector("[role=alert]"), null);
		assert.ok(document.querySelector("[data-recomendacion=r1]") !== null, "la recomendación sigue en la página");
	});
});

describe("BLOQUES de la página", () => {
	it("cada tipo de recomendación pertenece a algún bloque, o su tarjeta no se vería", () => {
		const enBloques = BLOQUES.flatMap((b) => [...b.tipos]) as string[];
		for (const tipo of TIPOS_DE_RECOMENDACION) assert.ok(enBloques.includes(tipo), `el tipo «${tipo}» no está en ningún bloque`);
	});
});
