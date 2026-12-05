/**
 * Aviso de «investigar en internet» en una conversacion con datos privados (H1): solo aparece si el tutor leyo
 * archivos; «Permitir…» abre el dialogo nativo (window.lh.permitirInvestigar, solo el id del chat) y canjea su
 * ficha por POST; cancelar no cambia nada; «Quitar» es DELETE sin ficha. Modo navegador: POST sin ficha.
 * Sin red ni Electron: fetch y el puente son dobles; linkedom como en composer-attach.test.tsx.
 */
import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { parseHTML } from "linkedom";
import { EstadoDeDivulgacion } from "../components/aviso-divulgacion.tsx";
import { INVESTIGACION_BLOQUEADA_PREFIJO } from "../src/core/contracts.ts";
import { INVESTIGACION_BLOQUEADA } from "../src/agent/tools/divulgacion.ts";

let cleanup: (() => Promise<void>) | undefined;
afterEach(async () => { await cleanup?.(); cleanup = undefined; });

interface Llamada { url: string; method: string; body: unknown }
type Estado = { datosPrivados: boolean; concedida?: string; gestoNativo: boolean };

async function fixture({ estado, puente }: { estado: Estado; puente?: "confirma" | "cancela" | "ausente" }) {
	const { window: win, document: doc } = parseHTML("<html><body><div id='root'></div></body></html>");
	let actual: Estado = estado;
	const llamadas: Llamada[] = [];
	const dialogos: unknown[][] = [];
	let respuestaPost: { ok: boolean; body: unknown } | null = null;
	const previo = new Map<string, PropertyDescriptor | undefined>();
	for (const [name, valor] of Object.entries({
		React, window: win, document: doc, Node: win.Node, HTMLElement: win.HTMLElement, Element: win.Element,
		Event: win.Event, CustomEvent: win.CustomEvent, IS_REACT_ACT_ENVIRONMENT: true,
		fetch: async (url: string, init?: { method?: string; body?: string }) => {
			const llamada = { url: String(url), method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body) : undefined };
			llamadas.push(llamada);
			if (llamada.method === "POST") {
				if (respuestaPost) return { ok: respuestaPost.ok, json: async () => respuestaPost!.body, clone() { return this; } };
				actual = { datosPrivados: true, concedida: "2026-12-05T10:00:00.000Z", gestoNativo: actual.gestoNativo };
			}
			if (llamada.method === "DELETE") actual = { datosPrivados: true, gestoNativo: actual.gestoNativo };
			return { ok: true, json: async () => actual, clone() { return this; } };
		},
	})) {
		previo.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
		Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: valor });
	}
	Object.defineProperty(win, "lh", {
		configurable: true,
		value: puente === "confirma" || puente === "cancela" ? {
			permitirInvestigar: async (...args: unknown[]) => { dialogos.push(args); return puente === "confirma" ? { token: "ficha-de-prueba" } : null; },
		} : undefined,
	});
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(doc.getElementById("root")!);
	await act(async () => { root.render(<EstadoDeDivulgacion chatId="chat-3" />); });
	cleanup = async () => {
		await act(async () => { root.unmount(); });
		for (const [name, descriptor] of previo) {
			if (descriptor) Object.defineProperty(globalThis, name, descriptor);
			else delete (globalThis as Record<string, unknown>)[name];
		}
	};
	return {
		doc, llamadas, dialogos,
		aviso: () => doc.querySelector('[data-testid="aviso-divulgacion"]'),
		alerta: () => doc.querySelector('[role="alert"]'),
		boton: (texto: string) => Array.from(doc.querySelectorAll("button")).find((b) => b.textContent === texto),
		pulsar: async (texto: string) => { await act(async () => { Array.from(doc.querySelectorAll("button")).find((b) => b.textContent === texto)!.click(); }); },
		fallaElPost(respuesta: { ok: boolean; body: unknown }) { respuestaPost = respuesta; },
	};
}

describe("aviso de investigar en internet", () => {
	it("sin datos privados no muestra nada", async () => {
		const f = await fixture({ estado: { datosPrivados: false, gestoNativo: true }, puente: "confirma" });
		assert.equal(f.aviso(), null);
		assert.deepEqual(f.llamadas.map((l) => [l.method, l.url]), [["GET", "/api/chats/chat-3/divulgacion"]]);
	});

	it("marcada y sin permiso: texto de bloqueo y «Permitir…»", async () => {
		const f = await fixture({ estado: { datosPrivados: true, gestoNativo: true }, puente: "confirma" });
		assert.equal(f.aviso()!.getAttribute("data-estado"), "bloqueada");
		// El espacio alrededor del punto medio lo pone el gap del flex, no el texto.
		assert.match(f.aviso()!.textContent!, /^Investigación en internet bloqueada en esta conversación porque el tutor ha leído tus archivos\s*·\s*Permitir…$/);
		assert.equal(f.boton("Quitar"), undefined);
	});

	it("«Permitir…» pide el dialogo nativo con solo el id del chat, canjea la ficha por POST y pasa a «permitida · Quitar»", async () => {
		const f = await fixture({ estado: { datosPrivados: true, gestoNativo: true }, puente: "confirma" });
		await f.pulsar("Permitir…");
		assert.deepEqual(f.dialogos, [["chat-3"]]);
		assert.deepEqual(f.llamadas.filter((l) => l.method === "POST"), [{ url: "/api/chats/chat-3/divulgacion", method: "POST", body: { token: "ficha-de-prueba" } }]);
		assert.equal(f.aviso()!.getAttribute("data-estado"), "permitida");
		assert.match(f.aviso()!.textContent!, /Investigación en internet permitida/);
		assert.ok(f.boton("Quitar"));
	});

	it("cancelar el dialogo nativo no llama al servidor ni cambia el estado", async () => {
		const f = await fixture({ estado: { datosPrivados: true, gestoNativo: true }, puente: "cancela" });
		await f.pulsar("Permitir…");
		assert.equal(f.dialogos.length, 1);
		assert.equal(f.llamadas.filter((l) => l.method === "POST").length, 0);
		assert.equal(f.aviso()!.getAttribute("data-estado"), "bloqueada");
		assert.equal(f.alerta(), null);
	});

	it("«Quitar» es DELETE sin ficha y vuelve a bloqueada", async () => {
		const f = await fixture({ estado: { datosPrivados: true, concedida: "2026-12-05T10:00:00.000Z", gestoNativo: true }, puente: "confirma" });
		assert.equal(f.aviso()!.getAttribute("data-estado"), "permitida");
		await f.pulsar("Quitar");
		assert.deepEqual(f.llamadas.filter((l) => l.method === "DELETE").map((l) => [l.url, l.body]), [["/api/chats/chat-3/divulgacion", undefined]]);
		assert.equal(f.dialogos.length, 0, "estrechar no pide gesto nativo");
		assert.equal(f.aviso()!.getAttribute("data-estado"), "bloqueada");
	});

	it("modo navegador (sin puente, sin gesto nativo): POST sin ficha", async () => {
		const f = await fixture({ estado: { datosPrivados: true, gestoNativo: false }, puente: "ausente" });
		await f.pulsar("Permitir…");
		assert.deepEqual(f.llamadas.filter((l) => l.method === "POST").map((l) => l.body), [{}]);
		assert.equal(f.aviso()!.getAttribute("data-estado"), "permitida");
	});

	it("servidor de escritorio sin puente: explica y no llama al servidor", async () => {
		const f = await fixture({ estado: { datosPrivados: true, gestoNativo: true }, puente: "ausente" });
		await f.pulsar("Permitir…");
		assert.equal(f.llamadas.filter((l) => l.method === "POST").length, 0);
		assert.match(f.alerta()!.textContent!, /aplicación de escritorio/);
	});

	it("una ficha caducada o un fallo del servidor se explican y el estado no cambia", async () => {
		const f = await fixture({ estado: { datosPrivados: true, gestoNativo: true }, puente: "confirma" });
		f.fallaElPost({ ok: false, body: { code: "caducada" } });
		await f.pulsar("Permitir…");
		assert.match(f.alerta()!.textContent!, /caducó/);
		assert.equal(f.aviso()!.getAttribute("data-estado"), "bloqueada");
		f.fallaElPost({ ok: false, body: {} });
		await f.pulsar("Permitir…");
		assert.match(f.alerta()!.textContent!, /No se pudo permitir la investigación/);
	});
});

describe("el error de research que reconoce la interfaz", () => {
	it("el mensaje que recibe el modelo empieza por el prefijo que reconoce la interfaz", () => {
		assert.ok(INVESTIGACION_BLOQUEADA.startsWith(INVESTIGACION_BLOQUEADA_PREFIJO));
	});

	it("el hilo lo muestra como el aviso con «Permitir…» antes de la linea generica de reintento", () => {
		const chat = readFileSync(new URL("../components/chat.tsx", import.meta.url), "utf8");
		const aviso = chat.indexOf('part.type === "tool-research" && part.state === "output-error" && part.errorText?.startsWith(INVESTIGACION_BLOQUEADA_PREFIJO)');
		assert.ok(aviso > 0, "rama del aviso");
		assert.ok(chat.indexOf("<EstadoDeDivulgacion chatId={chatId} />", aviso) > aviso);
		assert.ok(chat.indexOf('testId="tool-retry"') > aviso, "va antes de «Reintentando…»");
	});
});
