/**
 * El anfitrión de superficies: el esqueleto de carga, el límite de error, el aviso de que una superficie no se pudo
 * pintar y qué pregunta pendiente se responde en el hilo (y cuál vuelve al dock de siempre). `<A2uiSurface>` no se
 * renderiza en servidor, así que el límite y el aviso se montan sobre linkedom, como otros tests de DOM.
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
import { pendienteSeRespondeEnElHilo } from "../src/core/a2ui/propietarios.ts";
import { preguntaPendiente } from "../src/core/a2ui/pregunta.ts";
import type { A2uiCreateSurface } from "../src/core/a2ui/protocolo.ts";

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
	it("un renderer que lanza cae a la alternativa y avisa una vez", async () => {
		let avisos = 0;
		const host = await sinRuidoDeConsola(() =>
			montar(
				<LimiteDeSuperficie fallback={<p id="alternativa">alternativa</p>} onFallo={() => { avisos++; }}>
					<Rota />
				</LimiteDeSuperficie>,
			),
		);
		assert.match(host.innerHTML, /alternativa/);
		assert.equal(avisos, 1);
	});

	it("sin fallo, pinta a sus hijos y no avisa", async () => {
		let avisos = 0;
		const host = await montar(
			<LimiteDeSuperficie fallback={<p>alternativa</p>} onFallo={() => { avisos++; }}>
				<p>contenido</p>
			</LimiteDeSuperficie>,
		);
		assert.match(host.innerHTML, /contenido/);
		assert.equal(avisos, 0);
	});
});

describe("una superficie que no valida", () => {
	it("pinta la alternativa y avisa, para que quien la aloja ofrezca otra vía", async () => {
		const corrupta: A2uiCreateSurface = {
			version: "1.0",
			createSurface: { surfaceId: "call-1", catalogId: "harnessacademico.app:nucleo/v1", components: [{ id: "root", component: "Pregunta" }] },
		};
		let avisos = 0;
		const host = await sinRuidoDeConsola(() =>
			montar(<Superficie mensaje={corrupta} surfaceId="call-1" activa onAction={async () => true} fallback={<p>alternativa</p>} onFallo={() => { avisos++; }} />),
		);
		assert.match(host.innerHTML, /alternativa/);
		assert.equal(avisos, 1);
	});
});

describe("qué pregunta pendiente se responde en el hilo", () => {
	const pending = (tool: string, input: unknown = QUIZ) => ({ tool, toolCallId: "call-1", input });

	it("una pintable se responde en el hilo", () => {
		assert.equal(pendienteSeRespondeEnElHilo(pending("quiz"), new Set()), true);
		assert.equal(pendienteSeRespondeEnElHilo(pending("probe", { ...QUIZ, type: undefined, nodeId: undefined }), new Set()), true);
		assert.equal(pendienteSeRespondeEnElHilo(pending("ask_user_question", { question: "¿?", options: [{ label: "a" }, { label: "b" }] }), new Set()), true);
		assert.equal(pendienteSeRespondeEnElHilo(pending("ask_user_question", { question: "¿Algo más?" }), new Set()), true, "texto libre");
	});

	it("sin pendiente, sin dueña o con una llamada que no se puede pintar, no", () => {
		assert.equal(pendienteSeRespondeEnElHilo(null, new Set()), false);
		assert.equal(pendienteSeRespondeEnElHilo(pending("recall", { question: "¿?", correctAnswer: "x" }), new Set()), false);
		assert.equal(pendienteSeRespondeEnElHilo(pending("quiz", { question: "sin opciones" }), new Set()), false);
	});

	it("una cuya superficie ya falló vuelve al dock de siempre", () => {
		assert.equal(pendienteSeRespondeEnElHilo(pending("quiz"), new Set(["call-1"])), false);
		assert.equal(pendienteSeRespondeEnElHilo(pending("quiz"), new Set(["otra"])), true);
	});
});
