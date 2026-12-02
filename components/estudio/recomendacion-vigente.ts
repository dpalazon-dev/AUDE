"use client";

/**
 * Las Recomendaciones del tutor vigentes del espacio activo, como las lee el cliente (operación `recomendaciones` de Estudio):
 * las pinta su página y la barra lateral cuenta las que quien estudia aún no ha visto.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerEvent, useServerResync } from "@/components/server-events";
import { llamarEstudio } from "./llamar";

export interface RecomendacionVigente {
	id: string;
	tipo: string;
	ancla: { tipo: "plan" | "unidad"; id: string };
	elementoId: string | null;
	/** Cuándo quien estudia abrió la página con ella (la primera vez); null si aún no la ha visto. */
	mostradaEn: string | null;
	/** De qué habla: la tarea (o, si ya no está, el plan), o la unidad. */
	titulo: string;
	/** El objeto al que se ancla (el plan o la unidad). */
	objeto: string;
}

export const RUTA_RECOMENDACIONES = "/recomendaciones";

/** Cuántas vigentes aún no se han mostrado; sin lectura, ninguna. */
export const contarNuevas = (lista: readonly Pick<RecomendacionVigente, "mostradaEn">[] | null): number =>
	lista ? lista.filter(r => r.mostradaEn === null).length : 0;

/** Las vigentes del espacio activo, en el orden de Estudio; null mientras se leen por primera vez. Se vuelven a leer con
 * `estudio-changed` y al reconectar; si una lectura falla, se queda la anterior. */
export function useRecomendaciones(): RecomendacionVigente[] | null {
	const [lista, setLista] = useState<RecomendacionVigente[] | null>(null);
	const ultima = useRef(0);
	const leer = useCallback(async () => {
		const esta = ++ultima.current;
		try {
			const l = await llamarEstudio<RecomendacionVigente[]>("recomendaciones");
			if (esta === ultima.current) setLista(l);
		} catch {
			// Mejor la lectura anterior que nada.
		}
	}, []);
	useEffect(() => { void leer(); }, [leer]);
	useServerEvent("estudio-changed", () => { void leer(); });
	useServerResync(() => void leer());
	return lista;
}
