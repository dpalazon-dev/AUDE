/**
 * The composer's attach button (issue #285): the picker's twin of a file
 * drop. Picked files become quoted path chips at the caret through the
 * desktop bridge; the browser build explains instead. Same linkedom
 * shims as file-path-drop-zone.test.tsx (no native Selection there).
 */
import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { parseHTML } from "linkedom";
import { renderToStaticMarkup } from "react-dom/server";
import { Composer } from "../components/composer.tsx";
import { attachmentPopupPlacement } from "../components/attach-files-button.tsx";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime.js";
import { restorePathSelection } from "../components/path-input-dom.ts";
import { quoteFilePath } from "../src/core/file-paths.ts";
import { ESTADO_INICIAL } from "../components/dibujar/estado.ts";
import type { Dibujo } from "../components/dibujar/use-dibujo.ts";
import { InteractionLayersProvider, useInteractionLayers, type InteractionLayersController } from "../components/interaction-layers.tsx";

let cleanup: (() => Promise<void>) | undefined;
afterEach(async () => { await cleanup?.(); cleanup = undefined; });

interface FetchCall { url: string; method: string; body: unknown }
async function fixture({ desktop = true, chatId = null as string | null, dibujo = undefined as Dibujo | undefined } = {}) {
	const { window: win, document: doc } = parseHTML("<html><body><div id='root'></div></body></html>");
	let active: Element = doc.body;
	Object.defineProperty(doc, "activeElement", { get: () => active });
	const selection = {
		anchorNode: null as Node | null, anchorOffset: 0, focusNode: null as Node | null, focusOffset: 0,
		setBaseAndExtent(anchorNode: Node, anchorOffset: number, focusNode: Node, focusOffset: number) {
			Object.assign(this, { anchorNode, anchorOffset, focusNode, focusOffset });
		},
	};
	Object.assign(doc, { getSelection: () => selection, oninput: null });
	win.HTMLElement.prototype.focus = function () { active = this; };
	win.HTMLElement.prototype.getBoundingClientRect = () => ({ x: 200, y: 600, left: 200, right: 240, top: 600, bottom: 640, width: 40, height: 40, toJSON() {} });
	const backingPaths = new Map<File, string>();
	let pickerClicks = 0;
	let folderCalls = 0;
	let folderResult: string | null | Error = null;
	let byteReads = 0;
	let sends = 0;
	let value = "readthis";
	const concederCalls: File[][] = [];
	const fetchCalls: FetchCall[] = [];
	let fetchResponder: (call: FetchCall) => { ok: boolean; body: unknown } = () => ({ ok: true, body: { concesiones: [] } });
	const previous = new Map<string, PropertyDescriptor | undefined>();
	for (const [name, next] of Object.entries({
		React, window: win, document: doc, Node: win.Node, HTMLElement: win.HTMLElement, Element: win.Element,
		Event: win.Event, CustomEvent: win.CustomEvent, IS_REACT_ACT_ENVIRONMENT: true, innerWidth: 1000, innerHeight: 800,
		fetch: async (url: string, init?: { method?: string; body?: string }) => {
			const call = { url: String(url), method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body) : undefined };
			fetchCalls.push(call);
			const r = fetchResponder(call);
			return { ok: r.ok, json: async () => r.body };
		},
	})) {
		previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
		Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: next });
	}
	Object.defineProperty(win, "lh", {
		configurable: true,
		value: desktop ? {
			// Como el preload + main: sin ruta de sistema (o no absoluta) el File se descarta; el resto recibe una ficha.
			concederArchivos: async (files: File[]) => {
				concederCalls.push(files);
				return files.map((file) => backingPaths.get(file) ?? "").filter((path) => path.startsWith("/")).map((path) => ({ path, token: `ficha:${path}` }));
			},
			chooseAttachmentFolder: async () => { folderCalls++; if (folderResult instanceof Error) throw folderResult; return folderResult === null ? null : { path: folderResult, token: `ficha:${folderResult}` }; },
		} : undefined,
	});
	const { createRoot } = await import("react-dom/client");
	const root = createRoot(doc.getElementById("root")!);
	let controller!: InteractionLayersController;
	function Harness() {
		controller = useInteractionLayers();
		return <div data-testid="clipping-dock" data-attachment-composer="" style={{ overflow: "hidden" }}><Composer busy={false} value={value} onChange={(next) => { value = next; draw(); }} onSend={() => { sends++; }} onStop={() => {}} canSend {...(dibujo ? { dibujo } : {})} /></div>;
	}
	function draw() { root.render(<PathnameContext.Provider value={chatId ? `/chat/${chatId}` : "/chat/new"}><InteractionLayersProvider><Harness /></InteractionLayersProvider></PathnameContext.Provider>); }
	await act(async () => { draw(); });
	const picker = doc.querySelector<HTMLInputElement>('[data-testid="attach-files-input"]')!;
	picker.click = () => { pickerClicks++; };
	cleanup = async () => {
		await act(async () => { root.unmount(); });
		for (const [name, descriptor] of previous) {
			if (descriptor) Object.defineProperty(globalThis, name, descriptor);
			else delete (globalThis as Record<string, unknown>)[name];
		}
	};
	const editor = doc.querySelector<HTMLElement>("[data-file-path-input]")!;
	return {
		button: doc.querySelector<HTMLButtonElement>('[data-testid="attach-files"]')!,
		get value() { return value; },
		doc,
		controller,
		get pickerClicks() { return pickerClicks; },
		get folderCalls() { return folderCalls; },
		get sends() { return sends; },
		concederCalls, fetchCalls,
		respondWith(responder: typeof fetchResponder) { fetchResponder = responder; },
		setFolderResult(result: typeof folderResult) { folderResult = result; },
		async choice(label: string) {
			await act(async () => { Array.from(doc.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find((button) => button.textContent === label)!.click(); });
		},
		async resize() { await act(async () => { win.dispatchEvent(new win.Event("resize")); }); },
		async key(key: string) {
			const event = Object.assign(new win.Event("keydown", { bubbles: true, cancelable: true }), { key });
			await act(async () => { controller.captureKeyDown(event as KeyboardEvent); doc.activeElement!.dispatchEvent(event); });
			return event;
		},
		get byteReads() { return byteReads; },
		file(name: string, path?: string) {
			const result = new File(["synthetic bytes must never be read"], name, { type: "application/pdf" });
			for (const method of ["text", "arrayBuffer", "stream"] as const) {
				Object.defineProperty(result, method, { value: () => { byteReads++; throw new Error("No file content reads"); } });
			}
			if (path !== undefined) backingPaths.set(result, path);
			return result;
		},
		caret(offset: number) {
			editor.focus();
			restorePathSelection(editor, { anchor: offset, focus: offset });
			doc.dispatchEvent(new win.Event("selectionchange"));
		},
		async pick(files: File[]) {
			Object.defineProperty(picker, "files", { configurable: true, value: files });
			await act(async () => { picker.dispatchEvent(new win.Event("change", { bubbles: true })); });
		},
	};
}

describe("attachment popup placement", () => {
	it("centers content-sized choices over the paperclip and leaves 4px above the entire short/multiline composer", () => {
		for (const top of [540, 420]) {
			const placed = attachmentPopupPlacement({ left: 680, right: 720 }, { top }, 58, { width: 1000, height: 800 });
			assert.equal(placed.left + 58 / 2, 700);
			assert.equal(800 - placed.bottom, top - 4);
		}
	});
	it("contains choices and wider error notices at both viewport edges", () => {
		for (const width of [58, 256]) {
			for (const left of [0, 980]) {
				const placed = attachmentPopupPlacement({ left, right: left + 40 }, { top: 540 }, width, { width: 1000, height: 800 });
				assert.ok(placed.left >= 8 && placed.left + width <= 992);
			}
		}
	});
	it("caps to the room above the composer instead of flipping across it", () => {
		const placed = attachmentPopupPlacement({ left: 120, right: 160 }, { top: 70 }, 58, { width: 300, height: 800 });
		assert.equal(placed.maxHeight, 58);
		assert.equal(placed.bottom, 734);
		assert.equal(placed.maxWidth, 284);
	});
});

describe("composer attach button", () => {
	it("the choice menu owns one Escape; a newer modal covers it without dismissing it or submitting the composer", async () => {
		const f = await fixture();
		await act(async () => f.button.click());
		assert.equal(f.controller.getTopLayer()?.kind, "popup");
		const menu = f.doc.querySelector<HTMLElement>('[role="menu"]')!;
		const modal = f.doc.createElement("div"); f.doc.body.append(modal);
		let closed = 0;
		let retire!: () => void;
		await act(async () => { retire = f.controller.register({ id: "newer-modal", kind: "modal", ownerId: null, rootRef: { current: modal }, onClose: () => { closed++; retire(); return "closed"; } }); });
		assert.equal(f.controller.isElementEligible(menu), false);
		await act(async () => modal.dispatchEvent(new window.Event("pointerdown", { bubbles: true })));
		assert.equal(f.doc.querySelector('[role="menu"]') !== null, true, "outside events belonging to a covering modal leave the lower popup intact");
		await f.key("Escape");
		assert.equal(closed, 1);
		assert.equal(f.doc.querySelector('[role="menu"]') !== null, true, "the same Escape cannot close both owners");
		const escape = await f.key("Escape");
		assert.equal(escape.defaultPrevented, true);
		assert.equal(f.doc.querySelector('[role="menu"]'), null);
		assert.equal(f.doc.activeElement === f.button, true);
		assert.equal(f.sends, 0);
		modal.remove();
	});

	it("server render is the browser case: a «+» before the input, never greyed out", () => {
		const html = renderToStaticMarkup(<Composer busy={false} value="" onChange={() => {}} onSend={() => {}} onStop={() => {}} canSend={false} />);
		assert.doesNotMatch(html.match(/<button[^>]*data-testid="attach-files"[^>]*>/)![0], /aria-disabled/);
		const editor = html.indexOf("data-file-path-input");
		const attach = html.indexOf('data-testid="attach-files"');
		const send = html.indexOf('aria-label="Enviar"');
		assert.ok(editor >= 0 && attach >= 0 && attach < editor && editor < send, "the «+» leads the pill, before the input; Send closes it");
		assert.ok(html.includes('type="file"') && !html.includes("accept="), "any file type");
	});

	it("con el lienzo disponible, el mismo «+» ofrece Dibujar y lo abre", async () => {
		let alternado = 0;
		const dibujo: Dibujo = { abierto: false, estado: ESTADO_INICIAL, tiene: false, botonRef: { current: null }, alternar() { alternado++; }, cerrar() {}, despachar() {},
			instantanea: () => [], descartarSiIgual() {}, tieneAhora: () => false, exportar: () => { throw new Error("sin dibujo"); } };
		const f = await fixture({ dibujo });
		await act(async () => { f.button.click(); });
		assert.deepEqual(Array.from(f.doc.querySelectorAll('[role="menuitem"]')).map((item) => item.textContent), ["Archivos", "Carpeta", "Dibujar"]);
		await f.choice("Dibujar");
		assert.equal(alternado, 1);
		assert.equal(f.doc.querySelector('[role="menu"]'), null, "choosing closes the menu");
	});

	it("desktop: the button offers Files/Folder, and Files keeps multi-file any-type chips at the caret", async () => {
		const f = await fixture();
		assert.equal(f.button.getAttribute("aria-disabled"), null);
		f.caret(4);
		await act(async () => { f.button.click(); });
		assert.equal(f.pickerClicks, 0);
		assert.deepEqual(Array.from(f.doc.querySelectorAll('[role="menuitem"]')).map((item) => item.textContent), ["Archivos", "Carpeta"]);
		await f.choice("Archivos");
		assert.equal(f.pickerClicks, 1);
		const paths = ["/course/week 3.pdf", "/photos/board.jpg"];
		await f.pick([f.file("week 3.pdf", paths[0]), f.file("board.jpg", paths[1]), f.file("virtual.pdf")]);
		assert.equal(f.value, `read ${paths.map(quoteFilePath).join(" ")} this`);
		assert.equal(f.byteReads, 0, "paths only — file contents are never read");
	});

	it("con conversacion abierta: canjea las fichas en /api/chats/<id>/concesiones y SOLO entonces inserta las rutas", async () => {
		const f = await fixture({ chatId: "chat-1" });
		f.caret(4);
		await f.pick([f.file("a.pdf", "/course/a.pdf"), f.file("virtual.pdf")]);
		assert.deepEqual(f.fetchCalls, [{ url: "/api/chats/chat-1/concesiones", method: "POST", body: { tokens: ["ficha:/course/a.pdf"] } }]);
		assert.equal(f.concederCalls.length, 1);
		assert.equal(f.value, `read ${quoteFilePath("/course/a.pdf")} this`);
	});

	it("si el canje falla (ficha caducada o usada) no se inserta nada y se avisa de que hay que adjuntar de nuevo", async () => {
		const f = await fixture({ chatId: "chat-1" });
		f.respondWith(() => ({ ok: false, body: { code: "caducada" } }));
		await f.pick([f.file("a.pdf", "/course/a.pdf")]);
		assert.equal(f.value, "readthis");
		assert.match(f.doc.querySelector('[role="status"]')!.textContent!, /Adjúntalos de nuevo/);
	});

	it("una carpeta tambien se canjea antes de insertarse", async () => {
		const f = await fixture({ chatId: "chat-1" });
		f.caret(4);
		f.setFolderResult("/course/empty folder");
		await act(async () => { f.button.click(); });
		await f.choice("Carpeta");
		assert.deepEqual(f.fetchCalls.filter((c) => c.method === "POST").map((c) => c.body), [{ tokens: ["ficha:/course/empty folder"] }]);
		assert.equal(f.value, "read `/course/empty folder/` this");
	});

	it("sin conversacion (borrador) no hay red: las fichas esperan al canje del primer envio y la ruta se inserta igualmente", async () => {
		const f = await fixture({ chatId: null });
		f.caret(4);
		await f.pick([f.file("a.pdf", "/course/draft-a.pdf")]);
		assert.equal(f.fetchCalls.length, 0);
		assert.equal(f.value, `read ${quoteFilePath("/course/draft-a.pdf")} this`);
		const { canjearFichasPendientes } = await import("../components/concesiones-cliente.ts");
		await canjearFichasPendientes("chat-9", f.value, fetch);
		assert.equal(f.fetchCalls.length, 1);
		assert.deepEqual(f.fetchCalls[0]!.body, { tokens: ["ficha:/course/draft-a.pdf"] });
	});

	it("el menu muestra el estado de investigar solo si el tutor ha leido archivos, y permite o quita sin salir del menu", async () => {
		const f = await fixture({ chatId: "chat-7" });
		let estado: Record<string, unknown> = { datosPrivados: false, gestoNativo: false };
		f.respondWith((call) => call.url.endsWith("/divulgacion")
			? { ok: true, body: call.method === "DELETE" ? { datosPrivados: true, gestoNativo: false } : call.method === "POST" ? (estado = { datosPrivados: true, concedida: "2026-12-05T10:00:00.000Z", gestoNativo: false }) : estado }
			: { ok: true, body: { concesiones: [] } });
		await act(async () => { f.button.click(); });
		assert.equal(f.doc.querySelector('[data-testid="aviso-divulgacion"]'), null, "sin datos privados no hay aviso");
		await act(async () => { f.button.click(); });
		estado = { datosPrivados: true, gestoNativo: false };
		await act(async () => { f.button.click(); });
		const aviso = f.doc.querySelector('[data-testid="aviso-divulgacion"]')!;
		assert.equal(aviso.getAttribute("data-estado"), "bloqueada");
		assert.match(aviso.textContent!, /Investigación en internet bloqueada en esta conversación porque el tutor ha leído tus archivos/);
		const permitir = Array.from(aviso.querySelectorAll("button")).find((b) => b.textContent === "Permitir…")!;
		await act(async () => { permitir.click(); });
		assert.deepEqual(f.fetchCalls.filter((c) => c.method === "POST" && c.url.endsWith("/divulgacion")).map((c) => c.body), [{}], "modo navegador: sin ficha");
		assert.equal(f.doc.querySelector('[data-testid="aviso-divulgacion"]')!.getAttribute("data-estado"), "permitida");
	});

	it("el menu lista los archivos permitidos de la conversacion y «Quitar» revoca por DELETE sin ficha", async () => {
		const f = await fixture({ chatId: "chat-1" });
		let lista = [{ ruta: "/course/a.pdf", tipo: "archivo", concedida: "2026-12-05T10:00:00.000Z" }, { ruta: "/course/dir", tipo: "carpeta", concedida: "2026-12-05T10:01:00.000Z" }];
		f.respondWith((call) => {
			if (call.method === "DELETE") lista = lista.filter((c) => c.ruta !== (call.body as { ruta: string }).ruta);
			return { ok: true, body: { concesiones: lista } };
		});
		await act(async () => { f.button.click(); });
		const grupo = f.doc.querySelector('[role="group"]')!;
		assert.match(grupo.getAttribute("aria-label")!, /Archivos permitidos en esta conversación/);
		// El menu tambien pregunta por el estado de investigar (otra ruta); aqui solo importan las concesiones.
		const deConcesiones = () => f.fetchCalls.filter((c) => c.url.endsWith("/concesiones"));
		assert.deepEqual(deConcesiones().map((c) => [c.method, c.url]), [["GET", "/api/chats/chat-1/concesiones"]]);
		assert.ok(grupo.textContent!.includes("/course/a.pdf"));
		const quitar = f.doc.querySelector<HTMLButtonElement>('button[aria-label="Quitar /course/a.pdf"]')!;
		await act(async () => { quitar.click(); });
		assert.deepEqual(deConcesiones()[1], { url: "/api/chats/chat-1/concesiones", method: "DELETE", body: { ruta: "/course/a.pdf" } });
		assert.equal(f.doc.querySelector('button[aria-label="Quitar /course/a.pdf"]'), null);
		assert.ok(f.doc.querySelector('button[aria-label="Quitar /course/dir"]'));
	});

	it("sin conversacion el menu no consulta ni lista concesiones", async () => {
		const f = await fixture({ chatId: null });
		await act(async () => { f.button.click(); });
		assert.deepEqual(f.fetchCalls, []);
		assert.equal(f.doc.querySelector('[role="group"]'), null);
	});

	it("Folder inserts exactly one directory path (including empty folders) at the saved caret, without file selection or submits", async () => {
		const f = await fixture();
		f.caret(4);
		f.setFolderResult("/course/empty folder");
		await act(async () => { f.button.click(); });
		await f.choice("Carpeta");
		assert.equal(f.value, "read `/course/empty folder/` this");
		assert.ok(f.doc.querySelector(".lucide-folder"));
		assert.equal(f.folderCalls, 1);
		assert.equal(f.pickerClicks, 0);
		assert.equal(f.byteReads, 0);
		assert.equal(f.sends, 0);
		assert.equal(f.doc.querySelector('[role="menu"]'), null);
		assert.equal(f.doc.querySelector("[webkitdirectory]"), null);
	});

	for (const result of [null, "relative/folder", new Error("cancel/failure")]) it(`folder cancellation or error preserves the draft (${String(result)})`, async () => {
		const f = await fixture();
		f.caret(4);
		f.setFolderResult(result);
		await act(async () => { f.button.click(); });
		await f.choice("Carpeta");
		assert.equal(f.value, "readthis");
		assert.equal(f.sends, 0);
		assert.equal(f.pickerClicks, 0);
		assert.equal(f.doc.querySelector('[role="status"]') !== null, result !== null);
	});

	it("choices and errors portal outside the dock's clipping boundary, without removing dock clipping", async () => {
		const f = await fixture();
		const dock = f.doc.querySelector('[data-testid="clipping-dock"]')!;
		await act(async () => { f.button.click(); });
		const menu = f.doc.querySelector<HTMLElement>('[role="menu"]')!;
		assert.equal(menu.parentElement, f.doc.body);
		assert.equal(dock.contains(menu), false);
		assert.equal(menu.style.position, "fixed");
		assert.equal(menu.style.bottom, "204px");
		assert.notEqual(menu.style.visibility, "hidden");
		f.setFolderResult(new Error("fixture failure"));
		await f.choice("Carpeta");
		const notice = f.doc.querySelector<HTMLElement>('[role="status"]')!;
		assert.equal(notice.parentElement, f.doc.body);
		assert.equal(dock.contains(notice), false);
		assert.equal(notice.style.position, "fixed");
		assert.equal((dock as HTMLElement).style.overflow, "hidden");
		assert.equal(f.value, "readthis");
	});

	it("reanchors above the marked composer when its multiline boundary moves, not above the button", async () => {
		const f = await fixture();
		await act(async () => { f.button.click(); });
		const dock = f.doc.querySelector<HTMLElement>('[data-testid="clipping-dock"]')!;
		dock.getBoundingClientRect = () => ({ x: 100, y: 450, left: 100, right: 800, top: 450, bottom: 650, width: 700, height: 200, toJSON() {} });
		await f.resize();
		assert.equal(f.doc.querySelector<HTMLElement>('[role="menu"]')!.style.bottom, "354px");
	});

	it("paperclip menu focuses choices, supports arrows/Escape, and never submits a draft", async () => {
		const f = await fixture();
		f.caret(4);
		await act(async () => { f.button.click(); });
		assert.equal(f.doc.activeElement!.textContent, "Archivos");
		assert.equal((await f.key("ArrowDown")).defaultPrevented, true);
		assert.equal(f.doc.activeElement!.textContent, "Carpeta");
		await f.key("ArrowDown");
		assert.equal(f.doc.activeElement!.textContent, "Archivos");
		await f.key("End");
		assert.equal(f.doc.activeElement!.textContent, "Carpeta");
		await f.key("Home");
		assert.equal(f.doc.activeElement!.textContent, "Archivos");
		assert.equal((await f.key("Escape")).defaultPrevented, true);
		assert.equal(f.doc.activeElement, f.button);
		assert.equal(f.doc.querySelector('[role="menu"]'), null);
		assert.equal(f.button.getAttribute("aria-expanded"), "false");
		assert.equal(f.value, "readthis");
		assert.equal(f.sends, 0);
	});

	it("cancelled Files selection preserves draft and opens no folder chooser", async () => {
		const f = await fixture();
		await act(async () => { f.button.click(); });
		await f.choice("Archivos");
		await f.pick([]);
		assert.equal(f.value, "readthis");
		assert.equal(f.folderCalls, 0);
		assert.equal(f.sends, 0);
	});

	it("browser: the menu still lists Archivos and Carpeta, disabled and saying why; the picker never opens", async () => {
		const f = await fixture({ desktop: false });
		await act(async () => { f.button.click(); });
		const items = Array.from(f.doc.querySelectorAll('[role="menuitem"]'));
		assert.deepEqual(items.map((item) => [item.textContent, item.getAttribute("aria-disabled")]), [["Archivos", "true"], ["Carpeta", "true"]]);
		assert.match(f.doc.querySelector('[role="menu"]')!.textContent!, /solo se pueden adjuntar en la aplicación de escritorio/);
		await f.choice("Archivos");
		await f.choice("Carpeta");
		assert.equal(f.folderCalls, 0);
		assert.equal(f.pickerClicks, 0);
		await f.pick([f.file("a.pdf", "/a.pdf")]);
		assert.equal(f.value, "readthis");
	});
});
