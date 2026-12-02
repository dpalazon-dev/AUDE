export type AtajoDibujo = "alternar" | "lapiz-goma" | "mano" | "deshacer" | "cerrar";
interface Tecla { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }

/** Atajos fijos y sin reasignación (decisión de quien estudia, 2026-11-28): Ctrl/Cmd+Mayús+D abre y cierra, Ctrl/Cmd+Z deshace,
 * Ctrl/Cmd+Mayús+E alterna lápiz y goma, Ctrl/Cmd+Mayús+H elige la mano, Esc cierra sin enviar. */
export function atajoDeTecla(e: Tecla): AtajoDibujo | null {
	if (e.key === "Escape") return e.ctrlKey || e.metaKey || e.shiftKey || e.altKey ? null : "cerrar";
	if (e.altKey || e.ctrlKey === e.metaKey) return null;
	const tecla = e.key.toLowerCase();
	if (!e.shiftKey) return tecla === "z" ? "deshacer" : null;
	return tecla === "d" ? "alternar" : tecla === "e" ? "lapiz-goma" : tecla === "h" ? "mano" : null;
}
/** Los campos de texto conservan su propio deshacer. */
export function esCampoDeTexto(objetivo: EventTarget | null): boolean {
	return typeof HTMLElement !== "undefined" && objetivo instanceof HTMLElement &&
		(objetivo.isContentEditable || !!objetivo.closest("input,textarea,select,[role=\"textbox\"],[role=\"combobox\"]"));
}
