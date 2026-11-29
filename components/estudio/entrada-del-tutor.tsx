"use client";

/**
 * La entrada de la Recomendación del tutor (spec, ticket 18): cuando hay una vigente que David aún no ha visto y está en la
 * página de su ancla, con su evidencia ya pintada y sin interrumpirle, monta su superficie A2UI (`RecomendacionDelTutor`, el
 * spotlight). Una sola entrada por recomendación, también tras recargar: al abrirse se anota en el registro (`mostrada-recomendacion`,
 * `mostradaEn`) y no vuelve a entrar sola; reabrirla es de la línea de la barra lateral (ticket 19). No interrumpe: espera a que
 * no haya otro diálogo modal abierto ni el foco esté en un campo editable, y se reintenta cuando eso cesa (eventos, sin sondeo).
 * Fuera de la página del ancla no hace nada todavía.
 */

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter, usePathname } from "next/navigation";
import { SuperficieDeRegistro } from "@/components/a2ui/superficie-de-registro";
import { useInteractionLayers } from "@/components/interaction-layers";
import { EVENTO_DECISION, type DetalleDeDecision } from "@/src/core";
import { llamarEstudio } from "./llamar";
import { rutaPlan } from "./plan";
import { useRecomendacionVigente } from "./recomendacion-vigente";

/** Si la página ya pintó la evidencia del ancla (carga asíncrona, o en otra pestaña de la página). */
function useEvidenciaPintada(ancla: string | null): boolean {
	const [pintada, setPintada] = useState(false);
	useEffect(() => {
		if (!ancla) { setPintada(false); return; }
		const mirar = () => setPintada(document.querySelector(`[data-evidencia-del-tutor="${ancla}"]`) !== null);
		mirar();
		const observador = new MutationObserver(mirar);
		observador.observe(document.body, { childList: true, subtree: true });
		return () => observador.disconnect();
	}, [ancla]);
	return pintada;
}

const TIPOS_SIN_TEXTO = new Set(["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "image"]);
function esCampoEditable(el: unknown): boolean {
	if (!(el instanceof HTMLElement)) return false;
	if (el.tagName === "TEXTAREA") return true;
	if (el.tagName === "INPUT") return !TIPOS_SIN_TEXTO.has((el.getAttribute("type") ?? "text").toLowerCase());
	const editable = el.closest("[contenteditable]")?.getAttribute("contenteditable");
	return editable === "" || editable === "true" || editable === "plaintext-only";
}

/** Si David está escribiendo: el foco está en un campo editable. Se actualiza con los eventos de foco. */
function useEscribiendo(): boolean {
	const [escribiendo, setEscribiendo] = useState(false);
	useEffect(() => {
		setEscribiendo(esCampoEditable(document.activeElement));
		const alEntrar = (e: FocusEvent) => setEscribiendo(esCampoEditable(e.target));
		const alSalir = (e: FocusEvent) => setEscribiendo(esCampoEditable(e.relatedTarget));
		document.addEventListener("focusin", alEntrar);
		document.addEventListener("focusout", alSalir);
		return () => { document.removeEventListener("focusin", alEntrar); document.removeEventListener("focusout", alSalir); };
	}, []);
	return escribiendo;
}

export function EntradaDelTutor() {
	const router = useRouter();
	const pathname = usePathname();
	const capas = useInteractionLayers();
	// Se relee con cada apertura o cierre de una capa.
	useSyncExternalStore(capas.subscribe, capas.getSnapshot, capas.getServerSnapshot);
	const hayModal = capas.getActiveModal() !== null;
	const escribiendo = useEscribiendo();
	const recomendacion = useRecomendacionVigente();
	// La que se abrió en esta sesión de la página y las que David acaba de decidir aquí (se retiran en el acto).
	const [abierta, setAbierta] = useState<string | null>(null);
	const [decididas, setDecididas] = useState<ReadonlySet<string>>(new Set());
	useEffect(() => {
		const alDecidir = (e: Event) => {
			const id = (e as CustomEvent<DetalleDeDecision>).detail?.id;
			if (id) setDecididas((previas) => new Set(previas).add(id));
		};
		window.addEventListener(EVENTO_DECISION, alDecidir);
		return () => window.removeEventListener(EVENTO_DECISION, alDecidir);
	}, []);
	const enSuAncla = !!recomendacion && pathname === rutaPlan(recomendacion.ancla.id);
	const evidencia = useEvidenciaPintada(enSuAncla ? recomendacion.ancla.id : null);
	const id = recomendacion?.id ?? null;
	const puedeAbrir = !!recomendacion && enSuAncla && evidencia && !recomendacion.aplazadaEn && !recomendacion.mostradaEn && !decididas.has(recomendacion.id) && !hayModal && !escribiendo;
	useEffect(() => {
		if (!puedeAbrir || !id || abierta === id) return;
		setAbierta(id);
		// Una sola entrada también tras recargar: queda en el registro. Si falla, solo se arriesga a entrar otra vez.
		void llamarEstudio("mostrada-recomendacion", { id }).catch(() => undefined);
	}, [puedeAbrir, id, abierta]);
	if (!recomendacion || abierta !== recomendacion.id || !enSuAncla || !evidencia || recomendacion.aplazadaEn || decididas.has(recomendacion.id)) return null;
	// La superficie solo pinta el diálogo (en un portal): el contenedor no ocupa sitio en el marco.
	return <div hidden><SuperficieDeRegistro componente="RecomendacionDelTutor" id={recomendacion.id} navegarRuta={(ruta) => router.push(ruta)} /></div>;
}
