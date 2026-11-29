"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useNotifyHub } from "@/components/server-events";
import { llamarEstudio } from "./llamar";

/** Lo que el cliente lee de la Recomendación del tutor vigente del espacio activo (operación `recomendacion` de Estudio). */
export interface RecomendacionVigente {
	id: string;
	tipo: string;
	ancla: { tipo: "plan"; id: string };
	elementoId: string | null;
	/** Cuándo David la dejó para más tarde (la primera vez); null si aún no hubo entrada. */
	aplazadaEn: string | null;
	/** Cuándo se abrió el spotlight (la primera vez); null si nunca. */
	mostradaEn: string | null;
	/** De qué habla: la tarea (o, si ya no está, el plan). */
	titulo: string;
	/** El objeto al que se ancla (el plan): «Ver <objeto>». */
	objeto: string;
}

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
			const r = await llamarEstudio<RecomendacionVigente | null>("recomendacion");
			if (esta === ultima.current) setVigente(r ?? null);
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
