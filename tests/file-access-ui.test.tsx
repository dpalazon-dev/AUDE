// Fila «Acceso a archivos» de Ajustes > Agente (H1/H3): en escritorio las carpetas y el acceso amplio salen de gestos
// nativos (window.lh) y se canjean en /api/acceso-archivos; en modo navegador queda la ruta escrita de siempre.
import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { parseHTML } from "linkedom";
import { renderToStaticMarkup } from "react-dom/server";
import { InteractionLayersProvider } from "../components/interaction-layers.tsx";
import { AgentSection } from "../components/settings/agent-section.tsx";
import type { AgentSettings } from "../src/core/settings.ts";
import { installModalDom } from "./modal-dom.ts";
import { installSelectDom } from "./helpers/select-dom.ts";

let cleanup: (() => Promise<void>) | undefined;
afterEach(async () => { await cleanup?.(); cleanup = undefined; });

interface Call { url: string; method: string; body: unknown }
interface Options {
	bridge?: boolean;
	concesionesDisponibles?: boolean;
	agent?: AgentSettings;
	fileAccessUnrestricted?: boolean;
	folder?: { path: string; token: string } | null;
	confirm?: { token: string } | null;
	answer?: (call: Call) => { status: number; body: unknown };
}

async function fixture(options: Options = {}) {
	const { bridge = true, concesionesDisponibles = true, agent, fileAccessUnrestricted, folder = { path: "/curso", token: "ficha-carpeta" }, confirm = { token: "ficha-amplio" } } = options;
	const dom = parseHTML("<html><body><div id='root'></div></body></html>");
	const { window: win, document: doc } = dom;
	Object.assign(doc, { oninput: null }); // linkedom: sin esto React cae al camino de IE y no ve el evento input
	const calls: Call[] = [];
	const bridgeCalls: string[] = [];
	const changed = { sections: [] as AgentSettings[], fileAccess: 0 };
	const answer = options.answer ?? (() => ({ status: 200, body: {} }));
	const previous = new Map<string, PropertyDescriptor | undefined>();
	for (const [name, next] of Object.entries({
		React, window: win, document: doc, Node: win.Node, HTMLElement: win.HTMLElement, Element: win.Element, Event: win.Event,
		CustomEvent: win.CustomEvent, IS_REACT_ACT_ENVIRONMENT: true,
		fetch: async (input: string, init?: { method?: string; body?: string }) => {
			const url = String(input);
			if (url === "/api/acceso-archivos") return Response.json({ restricted: true, folders: [], sinRestriccion: false, concesionesDisponibles });
			if (url.startsWith("/api/acceso-archivos/")) {
				const call = { url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body) : undefined };
				calls.push(call);
				const r = answer(call);
				return Response.json(r.body, { status: r.status });
			}
			if (url === "/api/settings/prompts") return Response.json({ chat: [], prober: [], teacher: [], practice: [] });
			if (url === "/api/models") return Response.json({ models: [], slots: {}, providers: [] });
			if (url === "/api/search") return Response.json({ available: false, engine: null, reason: "" });
			if (url === "/api/keys") return Response.json({ keys: [], providers: [] });
			return Response.json({});
		},
	})) {
		previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
		Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: next });
	}
	// El Select de Radix y los interruptores piden al navegador lo que linkedom no trae.
	const restoreModalDom = installModalDom(dom);
	const restoreSelectDom = installSelectDom(dom);
	Object.defineProperty(win, "lh", {
		configurable: true,
		value: bridge ? {
			elegirCarpetaPermitida: async () => { bridgeCalls.push("carpeta"); return folder; },
			confirmarAccesoAmplio: async () => { bridgeCalls.push("amplio"); return confirm; },
		} : undefined,
	});
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(doc.getElementById("root")!);
	await act(async () => {
		root.render(<InteractionLayersProvider><AgentSection
			agent={agent} fileAccessUnrestricted={fileAccessUnrestricted} models={undefined} graph={undefined} compaction={undefined}
			onSectionChange={(next) => { changed.sections.push(next); return true; }} onModelsChange={() => {}} onCompactionChange={() => true}
			onFileAccessChange={() => { changed.fileAccess++; }} /></InteractionLayersProvider>);
	});
	cleanup = async () => {
		await act(async () => { root.unmount(); });
		restoreSelectDom();
		restoreModalDom();
		for (const [name, descriptor] of previous) {
			if (descriptor) Object.defineProperty(globalThis, name, descriptor);
			else delete (globalThis as Record<string, unknown>)[name];
		}
	};
	const byTest = (id: string) => doc.querySelector<HTMLElement>(`[data-testid="${id}"]`);
	const toggle = () => doc.querySelector<HTMLElement>('[aria-label="Limitar a las carpetas de la lista"]')!;
	return {
		doc, calls, bridgeCalls, changed, byTest, toggle,
		async click(element: HTMLElement | null) { assert.ok(element, "elemento ausente"); await act(async () => { element.click(); }); },
	};
}

describe("fila de acceso a archivos en escritorio (gesto nativo)", () => {
	it("muestra «Añadir carpeta…» y no la ruta escrita; elegir una carpeta canjea su ficha y relee los ajustes", async () => {
		const f = await fixture();
		assert.equal(f.byTest("file-access-add"), null, "sin campo de ruta escrita");
		assert.equal(f.byTest("file-access-add-native")!.textContent, "Añadir carpeta…");
		await f.click(f.byTest("file-access-add-native"));
		assert.deepEqual(f.bridgeCalls, ["carpeta"]);
		assert.deepEqual(f.calls, [{ url: "/api/acceso-archivos/carpetas", method: "POST", body: { token: "ficha-carpeta" } }]);
		assert.equal(f.changed.fileAccess, 1);
		assert.deepEqual(f.changed.sections, [], "no se escribe la seccion agent por el PUT generico");
	});

	it("cancelar el dialogo nativo no llama al servidor", async () => {
		const f = await fixture({ folder: null });
		await f.click(f.byTest("file-access-add-native"));
		assert.deepEqual(f.calls, []);
		assert.equal(f.changed.fileAccess, 0);
	});

	it("si el servidor rechaza la ficha (caducada) lo dice en español y no relee", async () => {
		const f = await fixture({ answer: () => ({ status: 403, body: { code: "caducada" } }) });
		await f.click(f.byTest("file-access-add-native"));
		assert.match(f.byTest("file-access-native-error")!.textContent!, /caducó o ya se usó/);
		assert.equal(f.changed.fileAccess, 0);
	});

	it("quitar una carpeta es DELETE sin ficha", async () => {
		const f = await fixture({ agent: { fileAccess: { restricted: true, folders: ["/curso"] } } });
		await f.click(f.byTest("file-access-remove"));
		assert.deepEqual(f.calls, [{ url: "/api/acceso-archivos/carpetas", method: "DELETE", body: { carpeta: "/curso" } }]);
		assert.equal(f.changed.fileAccess, 1);
		assert.deepEqual(f.changed.sections, []);
	});

	it("apagar la restriccion pide la confirmacion nativa y canjea su ficha en /amplio", async () => {
		const f = await fixture({ agent: { fileAccess: { restricted: true, folders: [] } } });
		await f.click(f.toggle());
		assert.deepEqual(f.bridgeCalls, ["amplio"]);
		assert.deepEqual(f.calls, [{ url: "/api/acceso-archivos/amplio", method: "POST", body: { token: "ficha-amplio" } }]);
		assert.equal(f.changed.fileAccess, 1);
		assert.deepEqual(f.changed.sections, []);
	});

	it("cancelar la confirmacion nativa deja la restriccion como esta y no llama al servidor", async () => {
		const f = await fixture({ agent: { fileAccess: { restricted: true, folders: [] } }, confirm: null });
		await f.click(f.toggle());
		assert.deepEqual(f.calls, []);
		assert.equal(f.toggle().getAttribute("aria-checked"), "true");
	});

	it("encender la restriccion es POST /restringir sin ficha ni dialogo", async () => {
		const f = await fixture({ agent: { fileAccess: { restricted: false, folders: [] } }, fileAccessUnrestricted: true });
		await f.click(f.toggle());
		assert.deepEqual(f.bridgeCalls, []);
		assert.deepEqual(f.calls, [{ url: "/api/acceso-archivos/restringir", method: "POST", body: undefined }]);
	});

	it("con acceso amplio guardado muestra un aviso permanente con «Limitar» de un clic", async () => {
		const f = await fixture({ agent: { fileAccess: { restricted: false, folders: [] } }, fileAccessUnrestricted: true });
		const aviso = f.byTest("file-access-warning")!;
		assert.match(aviso.textContent!, /cualquier archivo de tu usuario/);
		assert.match(aviso.textContent!, /proveedor del modelo/);
		await f.click(f.byTest("file-access-limit"));
		assert.deepEqual(f.calls, [{ url: "/api/acceso-archivos/restringir", method: "POST", body: undefined }]);
		assert.equal(f.changed.fileAccess, 1);
	});

	it("sin acceso amplio no hay aviso", async () => {
		for (const options of [{}, { agent: { fileAccess: { restricted: true, folders: ["/curso"] } } }, { fileAccessUnrestricted: false }] as Options[]) {
			const f = await fixture(options);
			assert.equal(f.byTest("file-access-warning"), null);
			await cleanup!(); cleanup = undefined;
		}
	});
});

describe("fila de acceso a archivos en modo navegador (sin puente nativo)", () => {
	it("conserva la ruta escrita y el PUT de la seccion; no hay boton nativo", async () => {
		const f = await fixture({ bridge: false, agent: { fileAccess: { restricted: true, folders: [] } } });
		assert.equal(f.byTest("file-access-add-native"), null);
		const input = f.byTest("file-access-add") as unknown as HTMLInputElement;
		assert.ok(input);
		const win = f.doc.defaultView as unknown as { Event: typeof Event };
		input.setAttribute("type", "text"); // linkedom no da type por defecto y React no trata el campo como de texto
		await act(async () => {
			Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")!.set!.call(input, "~/Study");
			input.dispatchEvent(new win.Event("input", { bubbles: true }));
		});
		await f.click(f.byTest("file-access-add-button"));
		assert.deepEqual(f.changed.sections.map((s) => s.fileAccess), [{ restricted: true, folders: ["~/Study"] }]);
		assert.deepEqual(f.calls, []);
	});

	it("con puente pero sin concesiones en el servidor (servidor de desarrollo externo) tambien usa la ruta escrita", async () => {
		const f = await fixture({ bridge: true, concesionesDisponibles: false });
		assert.ok(f.byTest("file-access-add"));
		assert.equal(f.byTest("file-access-add-native"), null);
	});

	it("quitar una carpeta sigue siendo el PUT de la seccion", async () => {
		const f = await fixture({ bridge: false, agent: { fileAccess: { restricted: true, folders: ["/curso"] } } });
		await f.click(f.byTest("file-access-remove"));
		assert.deepEqual(f.changed.sections.map((s) => s.fileAccess), [{ restricted: true, folders: [] }]);
		assert.deepEqual(f.calls, []);
	});
});

describe("textos y valor por defecto", () => {
	const render = (agent?: AgentSettings) => renderToStaticMarkup(<InteractionLayersProvider><AgentSection agent={agent} models={undefined} graph={undefined} compaction={undefined}
		onSectionChange={() => true} onModelsChange={() => {}} onCompactionChange={() => true} /></InteractionLayersProvider>);
	it("sin ajuste guardado el acceso es restringido y el texto explica que hay que añadir una carpeta o adjuntar archivos", () => {
		const html = render();
		assert.match(html, /aria-checked="true"[^>]*aria-label="Limitar a las carpetas de la lista"/);
		assert.match(html, /Por defecto el agente no lee ningún archivo de tu equipo/);
		assert.match(html, /adjunta archivos a una conversación/);
		assert.doesNotMatch(html, /Acceso amplio a los archivos del equipo/);
		assert.doesNotMatch(html, /file-access-warning/);
	});
	it("con carpetas la pista menciona lo que se adjunta a una conversacion; el acceso amplio explicito se anuncia", () => {
		assert.match(render({ fileAccess: { restricted: true, folders: ["/curso"] } }), /más lo que adjuntes a una conversación/);
		const wide = render({ fileAccess: { restricted: false, folders: [] } });
		assert.match(wide, /Acceso amplio a los archivos del equipo/);
		assert.match(wide, /file-access-warning/, "el aviso permanente tambien se deduce del registro si el servidor no lo envio");
	});
});
