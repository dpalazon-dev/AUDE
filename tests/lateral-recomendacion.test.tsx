/**
 * La Recomendación del tutor en el lateral de una conversación (ticket 25 de agente-proactivo), montada de verdad (linkedom) con la
 * columna real junto a una transcripción de mentira: aparece en el lateral y nunca dentro del hilo, sin diálogo ni penumbra ni
 * personaje; no entra con un turno en curso y sí al asentarse; no roba el foco; un único anuncio educado. Estudio (`fetch`) se simula.
 */

import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import { document, window } from "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Root } from "react-dom/client";
import { RecomendacionEnElLateral } from "../components/estudio/lateral-recomendacion.tsx";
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
/** Retiene la lectura de la recomendación hasta que el test la abre. */
let puerta: Promise<void>;

beforeEach(() => {
	vigente = { ...VIGENTE };
	llamadas = [];
	rutas = [];
	puerta = Promise.resolve();
	ventana.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		const op = (JSON.parse(String(init?.body)) as { operation?: string }).operation ?? "";
		llamadas.push(op);
		if (op === "mostrada-recomendacion" && vigente) vigente.mostradaEn = "2026-11-30T09:00:00.000Z";
		if (op === "recomendaciones") { await puerta; return Response.json({ result: vigente ? [vigente] : [] }); }
		if (op === "superficie") return Response.json({ result: { surface: SUPERFICIE } });
		return Response.json({ result: {} });
	}) as typeof fetch;
});

afterEach(async () => {
	for (const { root, host } of roots.splice(0)) { await act(async () => { root.unmount(); }); host.remove(); }
	globalThis.fetch = fetchOriginal;
});

/** La conversación como la monta `Chat`: la transcripción y, a su lado, el lateral. */
function Arnes({ ocupado }: { ocupado: boolean }) {
	return (
		<div>
			<div data-transcripcion><button data-otro>Otro control</button></div>
			<RecomendacionEnElLateral ocupado={ocupado} abrir={(r) => { rutas.push(r); }} />
		</div>
	);
}

async function montar(ocupado = false) {
	const host = document.createElement("div") as unknown as HTMLElement;
	document.body.append(host);
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(host);
	roots.push({ root, host });
	await act(async () => { root.render(<Arnes ocupado={ocupado} />); });
	return (o: boolean) => act(async () => { root.render(<Arnes ocupado={o} />); });
}

async function esperar(condicion: () => unknown, intentos = 200) {
	for (let i = 0; i < intentos; i++) {
		if (condicion()) return;
		await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
	}
	assert.fail("la condición no se cumplió a tiempo");
}
const pausa = () => act(async () => { await new Promise((r) => setTimeout(r, 150)); });
const lateral = () => document.querySelector("[data-lateral-recomendacion]");
const mostradas = () => llamadas.filter((o) => o === "mostrada-recomendacion").length;
const pildora = (texto: string) => Array.from(document.querySelectorAll("button")).find((b) => b.textContent === texto)!;

describe("la recomendación en el lateral de la conversación", () => {
	it("aparece en el lateral, fuera de la transcripción, con su contenido y sin diálogo, penumbra ni personaje", async () => {
		await montar();
		await esperar(() => lateral()?.querySelector("[data-mensaje=recomendado]"));
		assert.ok(document.querySelector("[data-transcripcion] [data-recomendacion-del-tutor]") === null, "no va en la transcripción");
		assert.ok(!document.querySelector("[data-transcripcion]")!.contains(lateral()), "el lateral no cuelga de la transcripción");
		assert.ok(document.querySelector("[role=dialog]") === null, "sin diálogo");
		assert.ok(document.querySelector("[data-penumbra]") === null, "sin penumbra");
		assert.ok(document.querySelector("img[src='/tutor/profesor-cuerpo.png']") === null, "sin personaje");
		assert.match(lateral()!.textContent ?? "", /He visto «Hoja 1»\.Te recomiendo plantearla\./);
		for (const texto of ["Hablarlo", "Ver Dominar grafos", "Más tarde", "Descartar"]) {
			assert.ok(Array.from(lateral()!.querySelectorAll("button")).some((b) => b.textContent === texto || b.getAttribute("aria-label") === texto), texto);
		}
		assert.equal(mostradas(), 1);
	});

	it("con un turno en curso no aparece ni se anota; al asentarse, entra", async () => {
		const cambiar = await montar(true);
		await pausa();
		assert.ok(lateral() === null, "no debería estar");
		assert.equal(mostradas(), 0);
		await cambiar(false);
		await esperar(lateral);
		assert.equal(mostradas(), 1);
	});

	it("mientras David escribe en el compositor no entra: guarda los ocho segundos de pausa tras teclear", async () => {
		const original = globalThis.setTimeout;
		const pausas: (() => void)[] = [];
		globalThis.setTimeout = ((f: () => void, ms?: number, ...a: unknown[]) => {
			if (ms === 8000) { pausas.push(f); return 0 as never; }
			return original(f, ms, ...a);
		}) as typeof setTimeout;
		// La lectura espera a que David haya tecleado: la columna no puede haber entrado antes.
		let abrir!: () => void;
		puerta = new Promise<void>((r) => { abrir = r; });
		try {
			await montar();
			await act(async () => { document.dispatchEvent(new window.Event("input", { bubbles: true })); });
			abrir();
			assert.equal(pausas.length, 1);
			await pausa();
			assert.ok(lateral() === null, "no debería estar");
			assert.equal(mostradas(), 0);
			await act(async () => { pausas[0]!(); });
		} finally { globalThis.setTimeout = original; }
		await esperar(lateral);
		assert.equal(mostradas(), 1);
	});

	it("una vez mostrada no se retira al seguir tecleando", async () => {
		await montar();
		await esperar(lateral);
		await act(async () => { document.dispatchEvent(new window.Event("input", { bubbles: true })); });
		await pausa();
		assert.ok(lateral() !== null, "sigue");
	});

	it("una vez mostrada no se retira al empezar otro turno", async () => {
		const cambiar = await montar(false);
		await esperar(lateral);
		await cambiar(true);
		await pausa();
		assert.ok(lateral() !== null, "sigue");
		assert.equal(mostradas(), 1);
	});

	it("no roba el foco: el foco se queda donde estaba", async () => {
		await montar();
		const otro = document.querySelector<HTMLElement>("[data-otro]")!;
		otro.focus();
		await esperar(() => lateral()?.querySelector("[data-mensaje]"));
		await pausa();
		assert.ok(document.activeElement === otro, "el foco sigue en el otro control");
	});

	it("un único anuncio educado: una región polite con una frase", async () => {
		await montar();
		await esperar(() => lateral()?.querySelector("[data-anuncio]")?.textContent);
		const vivas = Array.from(document.querySelectorAll("[aria-live], [role=status], [role=alert]")).filter((e) => lateral()!.contains(e));
		assert.equal(vivas.length, 1);
		assert.equal(vivas[0]!.getAttribute("aria-live"), "polite");
		assert.equal(vivas[0]!.textContent, "El tutor tiene una recomendación");
	});

	it("«Ver <objeto>» abre el ancla", async () => {
		await montar();
		await esperar(() => lateral()?.querySelector("[data-accion=ver]"));
		await act(async () => { (lateral()!.querySelector("[data-accion=ver]") as HTMLElement).click(); });
		assert.deepEqual(rutas, ["/plan/p1"]);
	});

	it("«Más tarde» la retira del lateral (queda en la línea de la barra)", async () => {
		await montar();
		await esperar(() => lateral()?.querySelector("[data-accion=mas-tarde]"));
		await act(async () => { pildora("Más tarde").click(); });
		await esperar(() => lateral() === null);
		assert.ok(llamadas.includes("aplazar-recomendacion"));
	});

	it("aplazada, o ya mostrada antes de abrir la conversación, no entra", async () => {
		vigente!.aplazadaEn = "2026-11-30T08:00:00.000Z";
		await montar();
		await pausa();
		assert.ok(lateral() === null, "no debería estar");
		vigente = { ...VIGENTE, mostradaEn: "2026-11-30T08:00:00.000Z" };
		await montar();
		await pausa();
		assert.ok(lateral() === null, "no debería estar");
		assert.equal(mostradas(), 0);
	});

	it("si David la reabre desde la línea, el spotlight toma el relevo y el lateral se retira", async () => {
		await montar();
		await esperar(lateral);
		await act(async () => { window.dispatchEvent(new window.CustomEvent(EVENTO_REABRIR_RECOMENDACION, { detail: { id: "r1" } })); });
		assert.ok(lateral() === null, "no debería estar");
	});

	it("sin recomendación no hay lateral", async () => {
		vigente = null;
		await montar();
		await pausa();
		assert.ok(lateral() === null, "no debería estar");
	});
});
