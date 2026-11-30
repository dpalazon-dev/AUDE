/**
 * `RecomendacionDelTutor` (recomendaciones en su propia página), montada de verdad (linkedom) con el renderer A2UI y el catálogo
 * `estudio`: una tarjeta con lo que el tutor vio, lo que recomienda y una acción principal según el tipo (Aplicar o Aceptar con
 * una Propuesta, Empezar con destino, Hablarlo si no hay otra). Sin diálogo, penumbra ni personaje. Las decisiones salen por
 * `/api/estudio` y «Hablarlo» por `/api/chats` (el cliente externo, `fetch`, se simula).
 */

import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import { document, window } from "./helpers/linkedom-global.ts";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Root } from "react-dom/client";
import { SuperficieDeRegistro } from "../components/a2ui/superficie-de-registro.tsx";
import { recomendacionDelTutor, type DatosDeRecomendacionDelTutor } from "../src/core/a2ui/recomendacion-del-tutor.ts";

const DATOS: DatosDeRecomendacionDelTutor = {
	id: "r1", estado: "vigente", tipo: "planificar-tarea", titulo: "Resolver la hoja 1",
	consejo: "Plantea «Resolver la hoja 1» antes de empezar", porque: "Sigue pendiente y aún no la has planteado.",
	visto: "«Resolver la hoja 1» sigue pendiente en «Dominar álgebra» y no tiene una conversación abierta.",
	recomendado: "Te recomiendo plantearla con el tutor antes de empezar.",
};

const roots: { root: Root; host: HTMLElement }[] = [];
const fetchOriginal = globalThis.fetch;
let llamadas: { url: string; operation?: string; input?: unknown; body?: unknown }[] = [];
let responder: (operation: string) => { status?: number; body: unknown } = () => ({ body: { result: {} } });
let superficie: DatosDeRecomendacionDelTutor = DATOS;

beforeEach(() => {
	llamadas = [];
	superficie = DATOS;
	responder = () => ({ body: { result: {} } });
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		const cuerpo = JSON.parse(String(init?.body)) as { operation?: string; input?: unknown; title?: string; studyContext?: unknown };
		llamadas.push({ url, operation: cuerpo.operation, input: cuerpo.input, body: url === "/api/chats" ? cuerpo : undefined });
		if (url === "/api/chats") return Response.json({ id: "c9", title: cuerpo.title });
		if (cuerpo.operation === "superficie") return Response.json({ result: { surface: recomendacionDelTutor(superficie) } });
		const r = responder(cuerpo.operation!);
		return Response.json(r.body, { status: r.status ?? 200 });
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

/** La superficie de la recomendación, montada; `rutas` recoge a dónde navega «Empezar» y «Hablarlo». */
async function montar() {
	const rutas: string[] = [];
	const host = document.createElement("div") as unknown as HTMLElement;
	document.body.append(host);
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(host);
	roots.push({ root, host });
	await act(async () => { root.render(<SuperficieDeRegistro componente="RecomendacionDelTutor" id="r1" navegarRuta={(r) => rutas.push(r)} />); });
	await esperar(() => llamadas.some((l) => l.operation === "superficie"));
	await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
	return { rutas };
}

const tarjeta = () => document.querySelector<HTMLElement>("section[aria-label^='Recomendación del tutor']");
const boton = (accion: string) => document.querySelector<HTMLElement>(`button[data-accion=${accion}]`);
const textoBoton = (accion: string) => boton(accion)?.textContent?.trim();
const desplegable = () => document.querySelector<HTMLElement>("button[data-desplegable]");
const acciones = () => Array.from(document.querySelectorAll<HTMLElement>("button[data-accion]")).map((b) => b.dataset.accion);
const operaciones = () => llamadas.filter((l) => l.operation && l.operation !== "superficie");

async function evento(destino: Element, tipo: string) {
	await act(async () => {
		const e = new window.Event(tipo, { bubbles: true, cancelable: true });
		Object.assign(e, { pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, detail: 1 });
		destino.dispatchEvent(e);
	});
}
const clic = async (destino: Element) => { for (const tipo of ["pointerdown", "pointerup", "click"]) await evento(destino, tipo); };
const desplegar = async () => { await clic(desplegable()!); };

describe("la tarjeta", () => {
	it("vigente es una tarjeta: el consejo como título y una sola línea de porqué; sin diálogo, penumbra ni personaje", async () => {
		await montar();
		const t = tarjeta();
		assert.ok(t !== null, "hay una tarjeta");
		assert.equal(t!.getAttribute("aria-label"), "Recomendación del tutor: Plantea «Resolver la hoja 1» antes de empezar");
		assert.equal(t!.querySelector("h3")!.textContent, DATOS.consejo);
		assert.equal(t!.querySelector("[data-mensaje=porque]")!.textContent, DATOS.porque);
		for (const selector of ["[role=dialog]", "[data-penumbra]", "img", "video"]) assert.equal(document.querySelector(selector), null, `sin ${selector}`);
	});

	it("«Por qué te lo digo» está plegado por defecto y se despliega con lo visto (con la evidencia resaltada) y lo recomendado", async () => {
		await montar();
		assert.equal(desplegable()!.textContent!.trim(), "Por qué te lo digo");
		assert.equal(desplegable()!.getAttribute("aria-expanded"), "false");
		assert.equal(document.querySelector("[data-mensaje=visto]"), null, "lo visto no se ve plegado");
		assert.equal(document.querySelector("[data-mensaje=recomendado]"), null, "lo recomendado no se ve plegado");
		await desplegar();
		assert.equal(desplegable()!.getAttribute("aria-expanded"), "true");
		assert.equal(document.querySelector("[data-mensaje=visto]")!.textContent, DATOS.visto);
		assert.equal(document.querySelector("[data-mensaje=recomendado]")!.textContent, DATOS.recomendado);
		assert.deepEqual(Array.from(document.querySelectorAll("mark[data-evidencia]")).map((m) => m.textContent), ["«Resolver la hoja 1»", "«Dominar álgebra»"]);
		await desplegar();
		assert.equal(document.querySelector("[data-mensaje=visto]"), null, "se pliega de nuevo");
	});

	it("cada tipo lleva su icono", async () => {
		const iconos = new Set<string>();
		for (const tipo of ["plan-en-riesgo", "priorizar-area", "tema-abandonado", "cambiar-enfoque", "preparar-hito", "planificar-tarea"] as const) {
			superficie = { ...DATOS, tipo };
			await montar();
			const icono = tarjeta()!.querySelector("svg[data-icono]");
			assert.ok(icono !== null, `icono de ${tipo}`);
			assert.equal(icono!.getAttribute("aria-hidden"), "true");
			iconos.add(icono!.getAttribute("data-icono")!);
			for (const { root, host } of roots.splice(0)) { await act(async () => { root.unmount(); }); host.remove(); }
		}
		assert.equal(iconos.size, 6, "un icono distinto por tipo");
	});

	it("con Propuesta de plan: vista previa con sus líneas; «Aplicar» llama a aplicar-propuesta; «Hablarlo» y «Descartar» secundarias; sin «Empezar»", async () => {
		const lineas = ["Añadir la tarea «Repasar Vectores» en la posición 3", "Mover el tema «Matrices» a la posición 1"];
		superficie = { ...DATOS, propuesta: { id: "c1", lineas } };
		await montar();
		assert.equal(document.querySelector("[data-mensaje=propuesta] p")!.textContent, "Cambio propuesto en el plan");
		assert.deepEqual(Array.from(document.querySelectorAll("[data-mensaje=propuesta] li")).map((li) => li.textContent), lineas);
		assert.deepEqual(acciones(), ["aplicar", "hablar", "descartar"]);
		assert.equal(textoBoton("aplicar"), "Aplicar al plan");
		await clic(boton("aplicar")!);
		assert.deepEqual(operaciones().map((o) => [o.operation, o.input]), [["aplicar-propuesta", { id: "c1" }]]);
	});

	it("con Propuesta y destino, la principal es Aplicar y no hay «Empezar»", async () => {
		superficie = { ...DATOS, propuesta: { id: "c1", lineas: ["Mover el tema «Matrices» a la posición 1"] }, empezar: { ruta: "/practicar/u1" } };
		await montar();
		assert.equal(boton("empezar"), null);
		assert.ok(boton("aplicar") !== null);
	});

	it("con capacidad y criterio: «Aceptar» llama a aceptar-sugerencia con su revisión", async () => {
		const capacidad = ["Capacidad: Distinguir un vector de un escalar.", "Criterio: Clasifica cinco magnitudes sin error."];
		superficie = { ...DATOS, propuesta: { id: "u1", lineas: capacidad, capacidad: { revision: 4 } } };
		await montar();
		assert.equal(document.querySelector("[data-mensaje=propuesta] p")!.textContent, "Capacidad y criterio propuestos");
		assert.deepEqual(Array.from(document.querySelectorAll("[data-mensaje=propuesta] li")).map((li) => li.textContent), capacidad);
		assert.equal(textoBoton("aplicar"), "Aceptar la definición");
		await clic(boton("aplicar")!);
		assert.deepEqual(operaciones().map((o) => [o.operation, o.input]), [["aceptar-sugerencia", { id: "u1", expectedRevision: 4 }]]);
	});

	it("con destino de unidad, la principal es «Ir a la unidad»", async () => {
		superficie = { ...DATOS, tipo: "cambiar-enfoque", empezar: { ruta: "/unidad/u1" } };
		await montar();
		assert.equal(textoBoton("empezar"), "Ir a la unidad");
	});

	it("«Empezar» navega (navegarRuta recibe /practicar/u1) sin llamar a Estudio", async () => {
		superficie = { ...DATOS, empezar: { ruta: "/practicar/u1" } };
		const m = await montar();
		assert.deepEqual(acciones(), ["empezar", "hablar", "descartar"]);
		assert.deepEqual(["Empezar práctica", "Hablarlo", "Descartar"], [textoBoton("empezar"), textoBoton("hablar"), textoBoton("descartar")]);
		await clic(boton("empezar")!);
		assert.deepEqual(m.rutas, ["/practicar/u1"]);
		assert.deepEqual(operaciones(), []);
	});

	it("sin Propuesta ni Empezar, «Hablarlo» es la principal", async () => {
		await montar();
		assert.deepEqual(acciones(), ["hablar", "descartar"]);
		assert.equal(document.querySelector("[data-mensaje=propuesta]"), null);
		assert.ok(boton("hablar")!.className.includes("bg-primary"), "Hablarlo es la principal");
	});

	it("Hablarlo abre una conversación con el contexto de la recomendación y va a ella", async () => {
		const m = await montar();
		await clic(boton("hablar")!);
		await esperar(() => m.rutas.length > 0);
		assert.deepEqual(llamadas.find((l) => l.url === "/api/chats")!.body, { title: "Resolver la hoja 1", studyContext: { tipo: "recomendacion", recomendacionId: "r1" } });
		assert.deepEqual(m.rutas, ["/chat/c9"]);
		assert.deepEqual(operaciones(), [], "no pasa por ninguna operación de decisión: el contexto marca la aceptada");
	});

	it("Descartar llama a descartar-recomendacion", async () => {
		await montar();
		await clic(boton("descartar")!);
		assert.deepEqual(operaciones().map((o) => [o.operation, o.input]), [["descartar-recomendacion", { id: "r1" }]]);
	});

	it("ni «Más tarde» ni «Ver»", async () => {
		superficie = { ...DATOS, empezar: { ruta: "/unidad/u1" } };
		await montar();
		const textos = Array.from(document.querySelectorAll("button")).map((b) => b.textContent);
		assert.ok(!textos.some((x) => /Más tarde|^Ver /.test(x ?? "")), `botones: ${textos.join(", ")}`);
		assert.equal(boton("mas-tarde"), null);
		assert.equal(boton("ver"), null);
	});

	describe("los pasos", () => {
		const PASOS = ["Lee el enunciado y subraya qué se pide.", "Divide la hoja en ejercicios.", "Resuelve el más fácil primero.", "Comprueba cada resultado contra el criterio."];
		it("lista numerada de como mucho cuatro, dentro de «Por qué te lo digo»", async () => {
			superficie = { ...DATOS, pasos: [...PASOS, "Un quinto que no cabe."] };
			await montar();
			assert.equal(document.querySelector("[data-mensaje=pasos]"), null, "plegada");
			await desplegar();
			assert.ok(document.querySelector("ol[data-mensaje=pasos]") !== null, "una lista ordenada");
			assert.deepEqual(Array.from(document.querySelectorAll("[data-mensaje=pasos] li")).map((li) => li.textContent), PASOS);
		});

		it("sin pasos no hay lista", async () => {
			await montar();
			assert.equal(document.querySelector("[data-mensaje=pasos]"), null);
		});
	});

	it("un fallo se dice en la tarjeta y deja volver a decidir", async () => {
		responder = () => ({ status: 500, body: { error: "Estudio no responde." } });
		await montar();
		await clic(boton("descartar")!);
		await esperar(() => document.querySelector("[role=alert]"));
		assert.equal(document.querySelector("[role=alert]")!.textContent, "Estudio no responde.");
		responder = () => ({ body: { result: {} } });
		await clic(boton("descartar")!);
		await esperar(() => operaciones().length === 2);
	});

	for (const estado of ["aceptada", "descartada", "caducada"] as const) {
		it(`cerrada (${estado}) no pinta nada`, async () => {
			superficie = { ...DATOS, estado };
			await montar();
			assert.equal(tarjeta(), null);
			assert.equal(document.querySelector("button"), null);
		});
	}
});
