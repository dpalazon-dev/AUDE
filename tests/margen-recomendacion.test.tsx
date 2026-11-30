/**
 * La Recomendación del tutor en el margen del cuaderno (ticket 24 de agente-proactivo), montada de verdad (linkedom) con el
 * `Margen` real: aparece como una tarjeta más, la primera, sin diálogo ni penumbra ni robar el foco; guarda los ocho segundos tras
 * la última edición; no entra en «Solo escucha» y entra al salir del modo; «Lee y comenta solo» no la afecta; un único anuncio
 * educado; sus píldoras entran en el recorrido de teclado del margen. Estudio (`fetch`) se simula.
 */

import React, { act, useRef } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import { document, window } from "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Root } from "react-dom/client";
import { Margen } from "../components/estudio/margen-cuaderno.tsx";
import { useRecomendacionDelMargen } from "../components/estudio/margen-recomendacion.tsx";
import { SOLO_ESCUCHA } from "../components/estudio/cuadernos.ts";
import { EVENTO_REABRIR_RECOMENDACION } from "../components/estudio/recomendacion-vigente.ts";
import { recomendacionDelTutor } from "../src/core/a2ui/recomendacion-del-tutor.ts";
import { installModalDom } from "./modal-dom.ts";

const restaurarDom = installModalDom({ window, document } as unknown as Parameters<typeof installModalDom>[0]);
process.on("exit", restaurarDom);

const ventana = window as unknown as { matchMedia?: unknown };
const VIGENTE = { id: "r1", tipo: "planificar-tarea", ancla: { tipo: "plan", id: "p1" }, elementoId: "e1", aplazadaEn: null as string | null, mostradaEn: null as string | null, titulo: "Hoja 1", objeto: "Dominar grafos" };
const SUPERFICIE = recomendacionDelTutor({ id: "r1", estado: "vigente", ancla: "p1", elementos: ["e1"], titulo: "Hoja 1", visto: "He visto «Hoja 1».", recomendado: "Te recomiendo plantearla." });

const roots: { root: Root; host: HTMLElement }[] = [];
const fetchOriginal = globalThis.fetch;
let vigente: typeof VIGENTE | null;
let llamadas: string[];
let rutas: string[];
let puerta: Promise<void> | null;

beforeEach(() => {
	vigente = { ...VIGENTE };
	llamadas = [];
	rutas = [];
	puerta = null;
	ventana.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
	(globalThis as Record<string, unknown>).ResizeObserver = class { observe() {} disconnect() {} };
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		const op = (JSON.parse(String(init?.body)) as { operation?: string }).operation ?? "";
		llamadas.push(op);
		if (op === "mostrada-recomendacion" && vigente) vigente.mostradaEn = "2026-11-30T09:00:00.000Z";
		if (op === "recomendaciones" && puerta) await puerta;
		if (op === "recomendaciones") return Response.json({ result: vigente ? [vigente] : [] });
		if (op === "superficie") return Response.json({ result: { surface: SUPERFICIE } });
		return Response.json({ result: {} });
	}) as typeof fetch;
});

afterEach(async () => {
	for (const { root, host } of roots.splice(0)) { await act(async () => { root.unmount(); }); host.remove(); }
	globalThis.fetch = fetchOriginal;
});

/** El margen como lo monta el editor: la recomendación que dice el hook, en la columna, sin comentarios. */
function Arnes({ proposito }: { proposito?: string }) {
	const recomendacion = useRecomendacionDelMargen(proposito);
	const lista = useRef<HTMLOListElement>(null);
	return (
		<div>
			<ol ref={lista} />
			<button data-recorrido data-otro>Otro control</button>
			{recomendacion && <Margen puestos={[]} lista={lista} resaltado={null} resaltar={() => {}} quitar={() => {}} recomendacion={{ vigente: recomendacion, abrir: (r) => { rutas.push(r); } }} />}
		</div>
	);
}

async function montar(proposito?: string) {
	const host = document.createElement("div") as unknown as HTMLElement;
	document.body.append(host);
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(host);
	roots.push({ root, host });
	const render = (p?: string) => root.render(<Arnes proposito={p} />);
	await act(async () => { render(proposito); });
	return (p?: string) => act(async () => { render(p); });
}

async function esperar(condicion: () => unknown, intentos = 200) {
	for (let i = 0; i < intentos; i++) {
		if (condicion()) return;
		await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
	}
	assert.fail("la condición no se cumplió a tiempo");
}
const pausa = () => act(async () => { await new Promise((r) => setTimeout(r, 150)); });
const tarjeta = () => document.querySelector("[data-margen] [data-recomendacion-del-tutor]");
const mostradas = () => llamadas.filter((o) => o === "mostrada-recomendacion").length;
const pildora = (texto: string) => Array.from(document.querySelectorAll("button")).find((b) => b.textContent === texto)!;

describe("la recomendación en el margen del cuaderno", () => {
	it("aparece como una tarjeta más, arriba del margen, con el mismo contenido y sin diálogo ni penumbra", async () => {
		await montar();
		await esperar(tarjeta);
		await esperar(() => tarjeta()!.querySelector("[data-mensaje=recomendado]"));
		assert.ok(document.querySelector("[role=dialog]") === null, "no debería estar");
		assert.ok(document.querySelector("[data-penumbra]") === null, "no debería estar");
		assert.ok(document.querySelector("img[src='/tutor/profesor-cuerpo.png']") === null, "no debería estar");
		assert.ok(document.querySelector("[data-margen]")!.firstElementChild === tarjeta(), "es la primera del margen");
		assert.match(tarjeta()!.textContent ?? "", /He visto «Hoja 1»\.Te recomiendo plantearla\./);
		for (const texto of ["Hablarlo", "Ver Dominar grafos", "Más tarde", "Descartar"]) {
			assert.ok(Array.from(tarjeta()!.querySelectorAll("button")).some((b) => b.textContent === texto || b.getAttribute("aria-label") === texto), texto);
		}
		assert.equal(mostradas(), 1);
	});

	it("no roba el foco: el foco se queda donde estaba", async () => {
		await montar();
		const otro = document.querySelector<HTMLElement>("[data-otro]")!;
		otro.focus();
		await esperar(() => tarjeta()?.querySelector("[data-mensaje]"));
		await pausa();
		assert.ok(document.activeElement === otro, "el foco sigue en el otro control");
	});

	it("un único anuncio educado: una región polite con una frase, y el contenido no es una región viva", async () => {
		await montar();
		await esperar(() => tarjeta()?.querySelector("[data-anuncio]")?.textContent);
		const vivas = Array.from(document.querySelectorAll("[aria-live], [role=status], [role=alert]")).filter((e) => tarjeta()!.contains(e));
		assert.equal(vivas.length, 1);
		assert.equal(vivas[0]!.getAttribute("aria-live"), "polite");
		assert.equal(vivas[0]!.textContent, "El tutor tiene una recomendación");
	});

	it("sus píldoras entran en el recorrido del teclado del margen, sin diálogo ni foco propio", async () => {
		await montar();
		await esperar(() => tarjeta()?.querySelector("[data-accion]"));
		const botones = Array.from(tarjeta()!.querySelectorAll("button"));
		assert.ok(botones.length >= 4);
		for (const b of botones) assert.ok(b.hasAttribute("data-recorrido"), b.textContent ?? "");
		assert.ok(tarjeta()!.querySelector("[role=dialog], [tabindex='-1']") === null, "no debería estar");
	});

	it("«Ver <objeto>» abre el ancla", async () => {
		await montar();
		await esperar(() => tarjeta()?.querySelector("[data-accion=ver]"));
		await act(async () => { (tarjeta()!.querySelector("[data-accion=ver]") as HTMLElement).click(); });
		assert.deepEqual(rutas, ["/plan/p1"]);
	});

	it("tras editar guarda los ocho segundos de pausa antes de entrar", async () => {
		const original = globalThis.setTimeout;
		const pausas: (() => void)[] = [];
		globalThis.setTimeout = ((f: () => void, ms?: number, ...a: unknown[]) => {
			if (ms === 8000) { pausas.push(f); return 0 as never; }
			return original(f, ms, ...a);
		}) as typeof setTimeout;
		// La lectura espera a que David haya editado: la tarjeta no puede haber entrado antes de la edición.
		let abrir!: () => void;
		puerta = new Promise<void>((r) => { abrir = r; });
		try {
			await montar();
			await act(async () => { document.dispatchEvent(new window.Event("input", { bubbles: true })); });
			abrir();
			assert.equal(pausas.length, 1);
			await pausa();
			assert.ok(tarjeta() === null, "no debería estar");
			assert.equal(mostradas(), 0);
			await act(async () => { pausas[0]!(); });
		} finally { globalThis.setTimeout = original; }
		await esperar(tarjeta);
	});

	it("una vez mostrada no se retira al seguir editando", async () => {
		await montar();
		await esperar(tarjeta);
		await act(async () => { document.dispatchEvent(new window.Event("input", { bubbles: true })); });
		await pausa();
		assert.ok(tarjeta());
	});

	it("en «Solo escucha» no aparece ni se anota; al salir del modo hace su entrada", async () => {
		const cambiar = await montar(SOLO_ESCUCHA);
		await pausa();
		assert.ok(tarjeta() === null, "no debería estar");
		assert.equal(mostradas(), 0);
		await cambiar("Busca mis errores");
		await esperar(tarjeta);
		assert.equal(mostradas(), 1);
	});

	it("si ya estaba y David elige «Solo escucha», se calla; al salir vuelve sin anotarla otra vez", async () => {
		const cambiar = await montar();
		await esperar(tarjeta);
		await cambiar(SOLO_ESCUCHA);
		assert.ok(tarjeta() === null, "no debería estar");
		await cambiar(undefined);
		await esperar(tarjeta);
		assert.equal(mostradas(), 1);
	});

	it("«Lee y comenta solo» (el modo) no la afecta: el margen solo mira el propósito del cuaderno", async () => {
		await montar("Pregúntame antes del examen");
		await esperar(tarjeta);
	});

	it("aplazada, o ya mostrada antes de abrir el cuaderno, no entra", async () => {
		vigente!.aplazadaEn = "2026-11-30T08:00:00.000Z";
		await montar();
		await pausa();
		assert.ok(tarjeta() === null, "no debería estar");
		vigente = { ...VIGENTE, mostradaEn: "2026-11-30T08:00:00.000Z" };
		await montar();
		await pausa();
		assert.ok(tarjeta() === null, "no debería estar");
		assert.equal(mostradas(), 0);
	});

	it("«Más tarde» la retira de la tarjeta (queda en la línea de la barra)", async () => {
		await montar();
		await esperar(() => tarjeta()?.querySelector("[data-accion=mas-tarde]"));
		await act(async () => { pildora("Más tarde").click(); });
		await esperar(() => tarjeta() === null);
		assert.ok(llamadas.includes("aplazar-recomendacion"));
	});

	it("si David la reabre desde la línea, el spotlight toma el relevo y la tarjeta se retira", async () => {
		await montar();
		await esperar(tarjeta);
		await act(async () => { window.dispatchEvent(new window.CustomEvent(EVENTO_REABRIR_RECOMENDACION, { detail: { id: "r1" } })); });
		assert.ok(tarjeta() === null, "no debería estar");
	});

	it("sin recomendación no hay margen", async () => {
		vigente = null;
		await montar();
		await pausa();
		assert.ok(document.querySelector("[data-margen]") === null, "no debería estar");
	});
});
