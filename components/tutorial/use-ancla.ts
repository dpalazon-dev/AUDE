"use client";
/**
 * Sigue el ancla de un paso fotograma a fotograma: la interfaz se mueve (barra lateral que se pliega, zoom, rutas que
 * cargan, menús que se abren) y un observador de mutaciones no cubre los cambios de tamaño ni de posición. Medir un
 * puñado de rectángulos por fotograma es barato y no deja casos sin cubrir.
 */
import { useEffect, useState } from "react";
import { buscarAncla, capaAbierta, descubierto, type AnclaEncontrada } from "./ancla";
import type { PasoTutorial } from "./pasos";

export interface EstadoAncla {
	/** El paso al que pertenece esta lectura: la del paso anterior no vale para el nuevo. */
	paso?: string;
	/** `buscando`: aún dentro de la espera; `perdido`: pasó la espera sin ancla; `visible`: hay ancla (puede estar tapada). */
	fase: "buscando" | "visible" | "perdido";
	encontrada: AnclaEncontrada | null;
	/** El ancla está a la vista, no tapada por un cuadro. */
	libre: boolean;
	/** Un cuadro modal o un menú abierto delante, si lo hay. */
	capa: HTMLElement | null;
	capaRect: DOMRect | null;
}

const SIN_ANCLA: EstadoAncla = { fase: "buscando", encontrada: null, libre: false, capa: null, capaRect: null };

const mismoRect = (a: DOMRect | null, b: DOMRect | null) =>
	a === b || (!!a && !!b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height);

/**
 * `reintento` cambia para reiniciar la espera (el usuario pulsó «Reintentar»). Con `activo` falso no se mide nada. La espera
 * solo corre mientras `enRuta`: antes de llegar a la pantalla del paso no se da el ancla por perdida.
 */
export function useAncla(paso: PasoTutorial | null, activo: boolean, enRuta: boolean, reintento: number): EstadoAncla {
	const [estado, setEstado] = useState<EstadoAncla>(SIN_ANCLA);
	useEffect(() => {
		if (!paso || !activo || !paso.anclas?.length) { setEstado(SIN_ANCLA); return; }
		let desde = performance.now();
		let marco = 0;
		let previo: EstadoAncla = SIN_ANCLA;
		setEstado(SIN_ANCLA);
		const tic = () => {
			marco = requestAnimationFrame(tic);
			const encontrada = buscarAncla(paso.anclas);
			// La espera cuenta desde la última vez que el ancla estuvo a la vista (o desde que se llegó a la pantalla).
			if (!enRuta || encontrada) desde = performance.now();
			const capa = capaAbierta();
			const capaRect = capa?.getBoundingClientRect() ?? null;
			const libre = !!encontrada && descubierto(encontrada.el, encontrada.rect);
			const fase: EstadoAncla["fase"] = encontrada ? "visible" : performance.now() - desde > paso.esperaMs ? "perdido" : "buscando";
			const igual = previo.fase === fase && previo.libre === libre && previo.capa === capa
				&& previo.encontrada?.el === encontrada?.el && previo.encontrada?.ancla === encontrada?.ancla
				&& mismoRect(previo.encontrada?.rect ?? null, encontrada?.rect ?? null) && mismoRect(previo.capaRect, capaRect);
			if (igual) return;
			previo = { paso: paso.id, fase, encontrada, libre, capa, capaRect };
			setEstado(previo);
		};
		marco = requestAnimationFrame(tic);
		return () => cancelAnimationFrame(marco);
	}, [paso, activo, enRuta, reintento]);
	return estado.paso === paso?.id ? estado : SIN_ANCLA;
}
