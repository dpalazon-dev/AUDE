"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useNotifyHub } from "@/components/server-events";
import { llamarEstudio } from "./llamar";
import { CONFIG_PROACTIVA } from "./proactivo";

/** Lo que el cliente lee de la Recomendación del tutor vigente del espacio activo (la primera de la operación `recomendaciones` de Estudio). */
export interface RecomendacionVigente {
	id: string;
	tipo: string;
	ancla: { tipo: "plan" | "unidad"; id: string };
	elementoId: string | null;
	/** Cuándo David la dejó para más tarde (la primera vez); null si aún no hubo entrada. */
	aplazadaEn: string | null;
	/** Cuándo se abrió el spotlight (la primera vez); null si nunca. */
	mostradaEn: string | null;
	/** De qué habla: la tarea (o, si ya no está, el plan), o la unidad. */
	titulo: string;
	/** El objeto al que se ancla (el plan o la unidad): «Ver <objeto>». */
	objeto: string;
}

/** La página del objeto al que se ancla la recomendación. */
export const rutaDelAncla = (ancla: RecomendacionVigente["ancla"]) => (ancla.tipo === "unidad" ? `/unidad/${ancla.id}` : `/plan/${ancla.id}`);

/** El spotlight de «Cambiar de enfoque» pide a la página de la unidad que abra la pestaña de sus intentos («Mantener y usar»). */
export const EVENTO_VER_INTENTOS = "estudio-ver-intentos";

/** La línea de la barra lateral pide reabrir el spotlight de la recomendación (detalle: `{ id }`). */
export const EVENTO_REABRIR_RECOMENDACION = "estudio-reabrir-recomendacion";
export interface DetalleDeReabrirRecomendacion { id: string }

/** La recomendación vigente, releída con cada aviso `estudio-changed` y al reconectar. Una lectura que falla deja la anterior. */
export function useRecomendacionVigente(): RecomendacionVigente | null {
	const hub = useNotifyHub();
	const [vigente, setVigente] = useState<RecomendacionVigente | null>(null);
	const ultima = useRef(0);
	const leer = useCallback(async () => {
		const esta = ++ultima.current;
		try {
			const r = await llamarEstudio<RecomendacionVigente[]>("recomendaciones");
			if (esta === ultima.current) setVigente(r[0] ?? null);
		} catch { /* se queda la lectura anterior */ }
	}, []);
	useEffect(() => { void leer(); }, [leer]);
	useEffect(() => {
		if (!hub) return;
		const sin = [hub.subscribe("estudio-changed", () => void leer()), hub.onResync(() => void leer())];
		return () => { for (const f of sin) f(); };
	}, [hub, leer]);
	return vigente;
}

/**
 * Si David acaba de editar un cuaderno (en los últimos ocho segundos de `CONFIG_PROACTIVA`): se mira cada edición de la ventana, no
 * el editor. `cuenta` dice si ahora las ediciones valen (en la entrada, mientras la ruta es un cuaderno); la pausa sigue tras salir.
 */
export function useEdicionReciente(cuenta: boolean): boolean {
	const [reciente, setReciente] = useState(false);
	const vale = useRef(cuenta);
	useEffect(() => { vale.current = cuenta; }, [cuenta]);
	useEffect(() => {
		let temporizador: ReturnType<typeof setTimeout> | undefined;
		const alEditar = () => {
			if (!vale.current) return;
			setReciente(true);
			clearTimeout(temporizador);
			temporizador = setTimeout(() => setReciente(false), CONFIG_PROACTIVA.pausaMs);
		};
		document.addEventListener("input", alEditar, true);
		return () => { document.removeEventListener("input", alEditar, true); clearTimeout(temporizador); };
	}, []);
	return reciente;
}
