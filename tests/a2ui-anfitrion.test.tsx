/**
 * El anfitrión de superficies: el esqueleto de carga, el límite de error, la alternativa de una superficie que no
 * se pudo pintar, el respaldo mínimo de una pendiente rota y qué herramientas pintan su pregunta en el hilo.
 * `<A2uiSurface>` no se renderiza en servidor, así que el límite se monta sobre linkedom, como otros tests de DOM.
 */

import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { parseHTML } from "linkedom";
import type { Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { AnfitrionDeSuperficies } from "../components/a2ui/anfitrion-de-superficies.tsx";
import { LimiteDeSuperficie } from "../components/a2ui/limite-de-superficie.tsx";
import Superficie from "../components/a2ui/superficie.tsx";
import { esHerramientaDeSuperficie } from "../src/core/a2ui/propietarios.ts";
import { preguntaPendiente } from "../src/core/a2ui/pregunta.ts";
import { PreguntaRota } from "../components/a2ui/pregunta-rota.tsx";
import type { A2uiCreateSurface } from "../src/core/a2ui/protocolo.ts";
import { crearProcesador } from "../components/a2ui/procesador.ts";

const { window, document } = parseHTML("<html><body></body></html>");
Object.assign(globalThis, { window, document, Element: window.Element, HTMLElement: window.HTMLElement, Event: window.Event });

const QUIZ = {
	question: "¿Cuál es la capital de Francia?",
	options: [{ label: "París" }, { label: "Roma" }],
	correctAnswer: "París",
	explanation: "París.",
	type: "check",
	nodeId: "n",
};

const roots: { root: Root; host: HTMLElement }[] = [];
async function montar(element: React.ReactElement) {
	const host = document.createElement("div") as unknown as HTMLElement;
	document.body.append(host);
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(host);
	roots.push({ root, host });
	await act(async () => { root.render(element); });
	return host;
}
afterEach(async () => {
	for (const { root, host } of roots.splice(0)) {
		await act(async () => { root.unmount(); });
		host.remove();
	}
});

function Rota(): React.ReactElement {
	throw new Error("el renderer falló");
}
async function sinRuidoDeConsola<T>(f: () => Promise<T>): Promise<T> {
	const original = console.error;
	console.error = () => {};
	try { return await f(); } finally { console.error = original; }
}

describe("esqueleto de carga", () => {
	it("mientras baja el chunk diferido, el anfitrión muestra una línea atenuada, no una pregunta", () => {
		const mensaje = preguntaPendiente("quiz", "call-1", QUIZ)!;
		const html = renderToStaticMarkup(<AnfitrionDeSuperficies mensaje={mensaje} surfaceId="call-1" activa onAction={async () => true} />);
		assert.match(html, /data-a2ui-esqueleto/);
		assert.match(html, /bg-muted/);
		assert.equal(html.includes("París"), false, "aún no hay pregunta");
	});
});

describe("límite de error de la superficie", () => {
	it("un renderer que lanza cae a la alternativa", async () => {
		const host = await sinRuidoDeConsola(() =>
			montar(
				<LimiteDeSuperficie fallback={<p id="alternativa">alternativa</p>}>
					<Rota />
				</LimiteDeSuperficie>,
			),
		);
		assert.match(host.innerHTML, /alternativa/);
	});

	it("sin fallo, pinta a sus hijos", async () => {
		const host = await montar(
			<LimiteDeSuperficie fallback={<p>alternativa</p>}>
				<p>contenido</p>
			</LimiteDeSuperficie>,
		);
		assert.match(host.innerHTML, /contenido/);
	});
});

describe("identificadores de catálogo anteriores al cambio de nombre", () => {
	it("una superficie guardada con el identificador antiguo valida igual que con el actual", () => {
		const actual = preguntaPendiente("quiz", "call-1", QUIZ)!;
		assert.equal(actual.createSurface.catalogId, "aude.app:nucleo/v1");
		const antigua: A2uiCreateSurface = { ...actual, createSurface: { ...actual.createSurface, catalogId: "harnessacademico.app:nucleo/v1" } };
		assert.ok(crearProcesador(actual, "call-1", () => {}));
		assert.ok(crearProcesador(antigua, "call-1", () => {}));
	});
});

describe("una superficie que no valida", () => {
	it("pinta la alternativa", async () => {
		const corrupta: A2uiCreateSurface = {
			version: "1.0",
			createSurface: { surfaceId: "call-1", catalogId: "aude.app:nucleo/v1", components: [{ id: "root", component: "Pregunta" }] },
		};
		const host = await sinRuidoDeConsola(() =>
			montar(<Superficie mensaje={corrupta} surfaceId="call-1" activa onAction={async () => true} fallback={<p>alternativa</p>} />),
		);
		assert.match(host.innerHTML, /alternativa/);
	});
});

describe("respaldo de una pendiente que no se puede pintar", () => {
	it("el enunciado en texto plano y la opción de descartar", async () => {
		let descartes = 0;
		const host = await montar(<PreguntaRota input={{ question: "¿Qué es **x**?", options: [] }} onDescartar={() => { descartes++; }} />);
		assert.match(host.textContent ?? "", /¿Qué es \*\*x\*\*\?/, "texto plano, sin Markdown");
		const boton = host.querySelector("button") as unknown as HTMLElement;
		assert.match(boton.textContent ?? "", /Descartar/);
		await act(async () => { boton.click(); });
		assert.equal(descartes, 1);
	});

	it("una superficie pendiente que no valida cae al respaldo y se puede descartar", async () => {
		const corrupta: A2uiCreateSurface = {
			version: "1.0",
			createSurface: { surfaceId: "call-1", catalogId: "aude.app:nucleo/v1", components: [{ id: "root", component: "Pregunta" }] },
		};
		let descartes = 0;
		const host = await sinRuidoDeConsola(() =>
			montar(<Superficie mensaje={corrupta} surfaceId="call-1" activa onAction={async () => true} fallback={<PreguntaRota input={{ question: "¿Cuál es la capital?" }} onDescartar={() => { descartes++; }} />} />),
		);
		assert.match(host.textContent ?? "", /¿Cuál es la capital\?/);
		await act(async () => { (host.querySelector("button") as unknown as HTMLElement).click(); });
		assert.equal(descartes, 1);
	});

	it("sin enunciado legible dice que no se puede mostrar, y sigue pudiéndose descartar", async () => {
		const host = await montar(<PreguntaRota input={null} onDescartar={() => {}} />);
		assert.match(host.textContent ?? "", /no se puede mostrar/);
		assert.ok(host.querySelector("button"));
	});
});

describe("qué herramientas pintan su pregunta en el hilo", () => {
	it("quiz, probe, ask_user_question, explain y recall sí; las demás no", () => {
		for (const tool of ["quiz", "probe", "ask_user_question", "explain", "recall"]) assert.equal(esHerramientaDeSuperficie(tool), true, tool);
		for (const tool of ["problem", "toString"]) assert.equal(esHerramientaDeSuperficie(tool), false, tool);
	});
});
