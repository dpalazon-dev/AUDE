"use client";

/**
 * La entrada de la Recomendación del tutor (spec, ticket 18): cuando hay una vigente que David aún no ha dejado para más tarde
 * y está en la página de su ancla, con su evidencia ya pintada, monta su superficie A2UI (`RecomendacionDelTutor`, el spotlight).
 * Una sola entrada por recomendación: «Más tarde» deja anotado `aplazadaEn` y no vuelve a entrar sola (reabrirla es de la línea
 * de la barra lateral, ticket 19). Fuera de la página del ancla no hace nada todavía.
 */

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { SuperficieDeRegistro } from "@/components/a2ui/superficie-de-registro";
import { EVENTO_DECISION, type DetalleDeDecision } from "@/src/core";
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

export function EntradaDelTutor() {
	const router = useRouter();
	const pathname = usePathname();
	const recomendacion = useRecomendacionVigente();
	// Las que David acaba de decidir aquí: se retiran en el acto, sin esperar a la relectura.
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
	if (!recomendacion || !enSuAncla || !evidencia || recomendacion.aplazadaEn || decididas.has(recomendacion.id)) return null;
	// La superficie solo pinta el diálogo (en un portal): el contenedor no ocupa sitio en el marco.
	return <div hidden><SuperficieDeRegistro componente="RecomendacionDelTutor" id={recomendacion.id} navegarRuta={(ruta) => router.push(ruta)} /></div>;
}
