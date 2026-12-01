/**
 * Encontrar y medir el elemento que resalta un paso. Todo se lee del DOM vivo: la interfaz cambia de pantalla, de
 * tamaño y de zoom, y las anclas aparecen y desaparecen con cada paso del usuario.
 */
import type { Ancla } from "./pasos";

export interface AnclaEncontrada { ancla: Ancla; el: HTMLElement; rect: DOMRect }

/** Lo que mide: algo con tamaño y a la vista (no `display: none`, no de ancho cero). */
export function medir(el: Element): DOMRect | null {
	const r = el.getBoundingClientRect();
	if (r.width < 1 || r.height < 1) return null;
	const estilo = getComputedStyle(el);
	if (estilo.visibility === "hidden" || estilo.display === "none") return null;
	return r;
}

/** La primera fase cuya ancla está en pantalla; las fases van de la más avanzada a la menos. */
export function buscarAncla(anclas: readonly Ancla[] | undefined): AnclaEncontrada | null {
	for (const ancla of anclas ?? []) {
		for (const el of document.querySelectorAll<HTMLElement>(ancla.selector)) {
			const rect = medir(el);
			if (rect) return { ancla, el, rect };
		}
	}
	return null;
}

/** ¿Se ve el elemento, o hay algo delante (el fondo de un cuadro, un menú)? Se mira en su centro. */
export function descubierto(el: HTMLElement, rect: DOMRect): boolean {
	const x = Math.min(Math.max(rect.left + rect.width / 2, 0), window.innerWidth - 1);
	const y = Math.min(Math.max(rect.top + rect.height / 2, 0), window.innerHeight - 1);
	const arriba = document.elementFromPoint(x, y);
	if (!arriba) return false;
	return el.contains(arriba) || arriba.contains(el) || !!arriba.closest("[data-tutorial-ui]");
}

/** El cuadro modal o el menú abierto ahora mismo, si lo hay (el propio tutorial no cuenta). */
export function capaAbierta(): HTMLElement | null {
	const capas = document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"], [role="menu"]');
	for (const capa of capas) if (!capa.closest("[data-tutorial-ui]") && medir(capa)) return capa;
	return null;
}
