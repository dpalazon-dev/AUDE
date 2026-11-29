"use client";

/**
 * La entrada de la Recomendación del tutor (spec, ticket 18): cuando hay una vigente que David aún no ha visto, con su evidencia
 * ya pintada y sin interrumpirle, monta su superficie A2UI (`RecomendacionDelTutor`, el spotlight). Una sola entrada por
 * recomendación, también tras recargar: al abrirse se anota en el registro (`mostrada-recomendacion`, `mostradaEn`) y no vuelve a
 * entrar sola. Reabrirla es de la línea de la barra lateral (ticket 19, `EVENTO_REABRIR_RECOMENDACION`), que reutiliza este mismo
 * spotlight. No interrumpe: espera a que no haya otro diálogo modal abierto ni el foco esté en un campo editable, y se reintenta
 * cuando eso cesa (eventos, sin sondeo).
 *
 * En la página del ancla ilumina su evidencia. Fuera de ella (con barra lateral) entra igual, pero ilumina la línea de la barra, que
 * ya está pintada porque la anotación `mostradaEn` es lo que la hace aparecer, y añade «Ver <objeto>» (`contexto-del-tutor.ts`).
 * En cuadernos y conversaciones espera a que David salga (hasta que el margen del cuaderno y el lateral del hilo lo acojan,
 * tickets 24 y 25), y tras la última edición de un cuaderno guarda los ocho segundos de pausa del modo proactivo. Una reapertura
 * desde la línea es un acto de David: no espera a nada.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter, usePathname } from "next/navigation";
import { ContextoDelTutorReact } from "@/components/a2ui/contexto-del-tutor";
import { SuperficieDeRegistro } from "@/components/a2ui/superficie-de-registro";
import { useInteractionLayers } from "@/components/interaction-layers";
import { EVENTO_DECISION, type DetalleDeDecision } from "@/src/core";
import { sinBarraLateral } from "./barra-lateral";
import { RUTA_CUADERNOS } from "./cuadernos";
import { llamarEstudio } from "./llamar";
import { CONFIG_PROACTIVA } from "./proactivo";
import { EVENTO_REABRIR_RECOMENDACION, EVENTO_VER_INTENTOS, rutaDelAncla, useRecomendacionVigente, type DetalleDeReabrirRecomendacion } from "./recomendacion-vigente";

/** Si la página ya pintó la evidencia (carga asíncrona, o en otra pestaña de la página). */
function useEvidenciaPintada(selector: string | null): boolean {
	const [pintada, setPintada] = useState(false);
	useEffect(() => {
		if (!selector) { setPintada(false); return; }
		const mirar = () => setPintada(document.querySelector(selector) !== null);
		mirar();
		const observador = new MutationObserver(mirar);
		observador.observe(document.body, { childList: true, subtree: true });
		return () => observador.disconnect();
	}, [selector]);
	return pintada;
}

/** Donde el tutor no entra mientras David esté: un cuaderno o una conversación. */
const esperaASalir = (ruta: string) => ruta.startsWith(`${RUTA_CUADERNOS}/`) || ruta.startsWith("/chat/");

/** Si David acaba de editar un cuaderno (en los últimos ocho segundos): se mira cada edición de la ventana, no el editor. */
function useEdicionReciente(pathname: string): boolean {
	const [reciente, setReciente] = useState(false);
	const ruta = useRef(pathname);
	useEffect(() => { ruta.current = pathname; }, [pathname]);
	useEffect(() => {
		let temporizador: ReturnType<typeof setTimeout> | undefined;
		const alEditar = () => {
			if (!ruta.current.startsWith(`${RUTA_CUADERNOS}/`)) return;
			setReciente(true);
			clearTimeout(temporizador);
			temporizador = setTimeout(() => setReciente(false), CONFIG_PROACTIVA.pausaMs);
		};
		document.addEventListener("input", alEditar, true);
		return () => { document.removeEventListener("input", alEditar, true); clearTimeout(temporizador); };
	}, []);
	return reciente;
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
	const edicionReciente = useEdicionReciente(pathname);
	const recomendacion = useRecomendacionVigente();
	// La que se abrió en esta sesión de la página (`reabierta`: a petición de David, aunque ya la hubiera aplazado) y las que
	// David acaba de decidir o dejar para ir al ancla (se retiran en el acto).
	const [abierta, setAbierta] = useState<{ id: string; reabierta: boolean } | null>(null);
	const [retiradas, setRetiradas] = useState<ReadonlySet<string>>(new Set());
	useEffect(() => {
		const alDecidir = (e: Event) => {
			const id = (e as CustomEvent<DetalleDeDecision>).detail?.id;
			if (id) setRetiradas((previas) => new Set(previas).add(id));
		};
		const alReabrir = (e: Event) => {
			const id = (e as CustomEvent<DetalleDeReabrirRecomendacion>).detail?.id;
			if (!id) return;
			setRetiradas((previas) => { const siguiente = new Set(previas); siguiente.delete(id); return siguiente; });
			setAbierta({ id, reabierta: true });
		};
		window.addEventListener(EVENTO_DECISION, alDecidir);
		window.addEventListener(EVENTO_REABRIR_RECOMENDACION, alReabrir);
		return () => { window.removeEventListener(EVENTO_DECISION, alDecidir); window.removeEventListener(EVENTO_REABRIR_RECOMENDACION, alReabrir); };
	}, []);
	const enSuAncla = !!recomendacion && pathname === rutaDelAncla(recomendacion.ancla);
	const evidencia = useEvidenciaPintada(enSuAncla ? `[data-evidencia-del-tutor="${recomendacion.ancla.id}"]` : null);
	// Sin evidencia a la vista (otra página, o otra pestaña de la del ancla), el spotlight ilumina la línea de la barra lateral.
	const enLinea = !(enSuAncla && evidencia);
	// En la página de una unidad (en otra pestaña que sus intentos) basta con que la página esté pintada: el spotlight ofrece «Ver intentos».
	const enUnidad = enSuAncla && recomendacion?.ancla.tipo === "unidad";
	const paginaPintada = useEvidenciaPintada(enUnidad ? "[data-pestana]" : null);
	const id = recomendacion?.id ?? null;
	const rutaDeAncla = recomendacion ? rutaDelAncla(recomendacion.ancla) : null;
	const objeto = recomendacion?.objeto || "el plan";
	// En la página del ancla espera a su evidencia; en otra necesita barra lateral (la línea es lo que ilumina). No se anota
	// «mostrada» antes de poder mostrarla.
	const sitioListo = enSuAncla ? evidencia || (enUnidad && paginaPintada) : !sinBarraLateral(pathname);
	const puedeAbrir = !!recomendacion && sitioListo && !esperaASalir(pathname) && !edicionReciente && !recomendacion.aplazadaEn && !recomendacion.mostradaEn && !retiradas.has(recomendacion.id) && !hayModal && !escribiendo;
	const anotando = useRef<string | null>(null);
	useEffect(() => {
		if (!puedeAbrir || !id || abierta?.id === id || anotando.current === id) return;
		anotando.current = id;
		// Una sola entrada también tras recargar: queda en el registro (y es lo que pinta la línea de la barra). Solo entra si la
		// anotación sale bien; si falla, se reintenta con la siguiente lectura de la recomendación.
		llamarEstudio("mostrada-recomendacion", { id }).then(
			() => setAbierta((previa) => previa?.id === id ? previa : { id, reabierta: false }),
			() => { anotando.current = null; },
		);
	}, [puedeAbrir, id, abierta, recomendacion]);
	// Fuera de la página del ancla, la línea llega con la relectura que trae `mostradaEn`: hasta entonces no hay nada que iluminar.
	const lineaPintada = useEvidenciaPintada(abierta ? "[data-linea-del-tutor]" : null);
	const reabierta = abierta?.reabierta ?? false;
	const contexto = useMemo(() => enLinea
		? { enLinea: true, reabierta, ver: enUnidad ? { objeto: "intentos", ir: () => window.dispatchEvent(new CustomEvent(EVENTO_VER_INTENTOS)) } : enSuAncla ? undefined : { objeto, ir: () => { if (id && rutaDeAncla) { setRetiradas((previas) => new Set(previas).add(id)); router.push(rutaDeAncla); } } } }
		: { enLinea: false, reabierta }, [enLinea, enSuAncla, enUnidad, reabierta, objeto, id, rutaDeAncla, router]);
	if (!recomendacion || abierta?.id !== recomendacion.id || retiradas.has(recomendacion.id)) return null;
	if (recomendacion.aplazadaEn && !abierta.reabierta) return null;
	if (enLinea && !lineaPintada) return null;
	// La superficie solo pinta el diálogo (en un portal): el contenedor no ocupa sitio en el marco.
	return <div hidden><ContextoDelTutorReact.Provider value={contexto}><SuperficieDeRegistro componente="RecomendacionDelTutor" id={recomendacion.id} navegarRuta={(ruta) => router.push(ruta)} /></ContextoDelTutorReact.Provider></div>;
}
