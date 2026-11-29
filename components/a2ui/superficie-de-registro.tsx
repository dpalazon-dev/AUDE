"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useNotifyHub } from "@/components/server-events";
import { llamarEstudio } from "@/components/estudio/llamar";
import type { A2uiCreateSurface, ComponenteDeRegistro } from "@/src/core";
import { surfaceIdDeRegistro } from "@/src/core";
import { AnfitrionDeSuperficies, EsqueletoDeSuperficie } from "./anfitrion-de-superficies";

/**
 * Una superficie del catálogo `estudio` que es la proyección de un registro de dominio de Estudio (spec, decisión de
 * cierre 5, ADR 0008): el mismo componente en el chat y en la página del plan. La superficie no viaja en ningún mensaje: se
 * lee de Estudio por el id del registro (`superficie`) y se vuelve a leer con cada aviso `estudio-changed` y al reconectar
 * (aviso y lectura), así que una decisión tomada en el otro sitio, o sin turno, sale resuelta aquí también.
 *
 * Mientras no hay lectura, una línea atenuada; si Estudio no tiene ese registro o no responde y no hay lectura anterior,
 * `fallback` (en el chat, la traza de la herramienta). Una lectura que falla después de otra buena deja la buena.
 */
export function SuperficieDeRegistro({ componente, id, fallback = null }: { componente: ComponenteDeRegistro; id: string; fallback?: ReactNode }) {
	const hub = useNotifyHub();
	// undefined = leyendo; null = Estudio no tiene ese registro.
	const [mensaje, setMensaje] = useState<A2uiCreateSurface | null | undefined>(undefined);
	const ultima = useRef(0);
	const leer = useCallback(async () => {
		const esta = ++ultima.current;
		try {
			const r = await llamarEstudio<{ surface: A2uiCreateSurface } | null>("superficie", { componente, id });
			if (esta === ultima.current) setMensaje(r?.surface ?? null);
		} catch {
			if (esta === ultima.current) setMensaje((previo) => previo ?? null);
		}
	}, [componente, id]);
	useEffect(() => { void leer(); }, [leer]);
	useEffect(() => {
		if (!hub) return;
		const sin = [hub.subscribe("estudio-changed", () => void leer()), hub.onResync(() => void leer())];
		return () => { for (const f of sin) f(); };
	}, [hub, leer]);

	if (mensaje === undefined) return <EsqueletoDeSuperficie />;
	if (mensaje === null) return <>{fallback}</>;
	return (
		<AnfitrionDeSuperficies
			mensaje={mensaje}
			surfaceId={surfaceIdDeRegistro(componente, id)}
			activa
			// Sus acciones son funciones de dominio locales: nunca un `event` hacia el agente.
			onAction={() => Promise.resolve(false)}
			fallback={fallback}
		/>
	);
}
