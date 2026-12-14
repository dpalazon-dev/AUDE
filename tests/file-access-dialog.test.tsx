// Ajustes completo: el aviso de acceso amplio sale de GET /api/settings (fileAccessUnrestricted) y, tras cambiar el acceso
// por /api/acceso-archivos, el dialogo relee los ajustes (si no, el siguiente PUT de la seccion partiria de un registro viejo).
import React, { act } from "react";
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import { InteractionLayersProvider } from "../components/interaction-layers.tsx";
import { SettingsDialogProvider, useSettingsDialog } from "../components/settings/settings-dialog.tsx";
import { installModalDom } from "./modal-dom.ts";

let root: Root | undefined;
let restore: (() => void) | undefined;
const originalFetch = globalThis.fetch;
afterEach(async () => {
	await act(async () => root?.unmount()); root = undefined;
	await new Promise((resolve) => setTimeout(resolve, 5));
	restore?.(); restore = undefined; globalThis.fetch = originalFetch;
});

it("tras «Limitar» el dialogo relee los ajustes: el aviso desaparece y el registro local queda restringido", async () => {
	const dom = parseHTML("<html><head></head><body><div id='root'></div></body></html>");
	const globals = { React, window: dom.window, document: dom.document, Element: dom.window.Element, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true };
	const saved = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
	Object.assign(globalThis, globals);
	const restoreModal = installModalDom(dom);
	restore = () => {
		restoreModal();
		for (const [key, descriptor] of saved) {
			if (descriptor) Object.defineProperty(globalThis, key, descriptor);
			else Reflect.deleteProperty(globalThis, key);
		}
	};
	let amplio = true;
	const llamadas: string[] = [];
	globalThis.fetch = async (input, init) => {
		const url = String(input);
		llamadas.push(`${init?.method ?? "GET"} ${url}`);
		if (url === "/api/settings") return Response.json({ settings: { version: 1, agent: { fileAccess: { restricted: !amplio, folders: [] } } }, ...(amplio ? { fileAccessUnrestricted: true } : {}) });
		if (url === "/api/acceso-archivos/restringir") { amplio = false; return Response.json({ restricted: true, folders: [], sinRestriccion: false, concesionesDisponibles: false }); }
		if (url === "/api/acceso-archivos") return Response.json({ restricted: !amplio, folders: [], sinRestriccion: amplio, concesionesDisponibles: false });
		if (url === "/api/settings/prompts") return Response.json({ chat: [], prober: [], teacher: [], practice: [] });
		if (url === "/api/models") return Response.json({ models: [], slots: {}, providers: [] });
		if (url === "/api/search") return Response.json({ available: false });
		if (url === "/api/keys") return Response.json({ keys: [], providers: [] });
		return Response.json({});
	};
	let settings!: ReturnType<typeof useSettingsDialog>;
	function Harness() { settings = useSettingsDialog(); return null; }
	root = createRoot(document.querySelector("#root")!);
	await act(async () => root!.render(<InteractionLayersProvider><SettingsDialogProvider><Harness /></SettingsDialogProvider></InteractionLayersProvider>));
	await act(async () => settings.open("agent"));
	const aviso = () => document.querySelector<HTMLElement>('[data-testid="file-access-warning"]');
	assert.ok(aviso(), "el aviso permanente sale de fileAccessUnrestricted");
	assert.equal(document.querySelector('[aria-label="Limitar a las carpetas de la lista"]')!.getAttribute("aria-checked"), "false");
	await act(async () => { document.querySelector<HTMLElement>('[data-testid="file-access-limit"]')!.click(); });
	await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
	assert.equal(aviso(), null);
	assert.equal(document.querySelector('[aria-label="Limitar a las carpetas de la lista"]')!.getAttribute("aria-checked"), "true");
	assert.deepEqual(llamadas.filter((l) => l.includes("acceso-archivos/restringir") || l === "GET /api/settings"), ["GET /api/settings", "POST /api/acceso-archivos/restringir", "GET /api/settings"]);
});
