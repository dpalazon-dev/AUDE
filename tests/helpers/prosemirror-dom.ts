/**
 * Lo mínimo de un navegador que ProseMirror necesita para montarse sobre linkedom (no hay jsdom): observador de mutaciones,
 * `getComputedStyle`, `getSelection` y `createRange`. No maqueta ni mueve el foco: sirve para montar los editores de Markdown, leer su
 * documento y mandarles teclas con `view.someProp("handleKeyDown", …)`, no para comprobar cómo se ven.
 */
import type { Editor } from "@tiptap/core";

interface Dom { window: object; document: object }

/** Parchea la ventana y el documento de linkedom y devuelve los globales que hay que publicar junto a `window` y `document`. */
export function instalarProseMirror(dom: Dom): Record<string, unknown> {
	class Observador { observe() {} disconnect() {} unobserve() {} takeRecords() { return []; } }
	const estilo = () => ({ getPropertyValue: () => "" });
	const seleccion = {
		rangeCount: 0, anchorNode: null, focusNode: null, anchorOffset: 0, focusOffset: 0, isCollapsed: true,
		removeAllRanges() {}, addRange() {}, collapse() {}, extend() {}, getRangeAt() { return null; }, setBaseAndExtent() {},
	};
	const rango = () => ({
		setStart() {}, setEnd() {}, collapse() {}, selectNode() {}, selectNodeContents() {}, getClientRects: () => [],
		getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }), commonAncestorContainer: null,
	});
	Object.assign(dom.window, { MutationObserver: Observador, getComputedStyle: estilo, getSelection: () => seleccion });
	Object.assign(dom.document, { getSelection: () => seleccion, createRange: rango });
	return { MutationObserver: Observador, getComputedStyle: estilo };
}

/** El editor de TipTap de un campo (TipTap lo cuelga de su elemento editable). */
export const editorDe = (el: Element | null | undefined): Editor => {
	const ed = (el as (Element & { editor?: Editor }) | null | undefined)?.editor;
	if (!ed) throw new Error("ese elemento no es un editor de TipTap");
	return ed;
};

/** El elemento editable de un campo de la página: `bloque` es el id del bloque y `campo` el nombre del campo (`texto`, `wrong`…). */
export const cajaDe = (doc: ParentNode, bloque: string, campo = "texto"): HTMLElement => {
	const li = [...doc.querySelectorAll<HTMLElement>("[data-block-id]")].find(x => x.dataset.blockId === bloque);
	const el = li && [...li.querySelectorAll<HTMLElement>("[data-campo]")].find(x => x.dataset.campo === campo)?.querySelector<HTMLElement>(".ProseMirror");
	if (!el) throw new Error(`no hay campo ${campo} en el bloque ${bloque}`);
	return el;
};

/** Una tecla para el manejador de teclas de un editor, como la recibe ProseMirror. Devuelve si alguien la atendió y si se evitó su efecto. */
export function pulsar(ed: Editor, key: string, extra: Record<string, unknown> = {}): { atendida: boolean; evitada: boolean } {
	let evitada = false;
	const evento = { key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, preventDefault() { evitada = true; }, ...extra } as unknown as KeyboardEvent;
	const atendida = !!ed.view.someProp("handleKeyDown", f => f(ed.view, evento));
	return { atendida, evitada };
}
