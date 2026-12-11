"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useNotifyHub } from "@/components/server-events";
import { llamarEstudio } from "@/components/estudio/llamar";
import type { A2uiCreateSurface, ComponenteDeRegistro } from "@/src/core";
import {
	EVENTO_ABRIR_PLAN, EVENTO_ABRIR_RUTA, EVENTO_ABRIR_UNIDAD, EVENTO_DECISION, surfaceIdDeRegistro,
	type DetalleDeAbrirPlan, type DetalleDeAbrirRuta, type DetalleDeAbrirUnidad, type DetalleDeDecision,
} from "@/src/core";
import { AnfitrionDeSuperficies, EsqueletoDeSuperficie } from "./anfitrion-de-superficies";

/** Los componentes cuyo enlace «abrir» lleva a una unidad (los demás, al plan). */
const ENLAZAN_A_UNIDAD: ReadonlySet<ComponenteDeRegistro> = new Set(["PropuestaDeCapacidad", "PropuestaDeUnidad", "CierreDeBloque"]);

/**
 * Una superficie del catálogo `estudio` que es la proyección de un registro de dominio de Estudio (spec, decisión de
 * cierre 5, ADR 0008): el mismo componente en el chat y en la página del plan. La superficie no viaja en ningún mensaje: se
 * lee de Estudio por el id del registro (`superficie`) y se vuelve a leer con cada aviso `estudio-changed` y al reconectar
 * (aviso y lectura), así que una decisión tomada en el otro sitio, o sin turno, sale resuelta aquí también.
 *
 * Mientras no hay lectura, una línea atenuada; si Estudio no tiene ese registro o no responde y no hay lectura anterior,
 * `fallback` (en el chat, la traza de la herramienta). Una lectura que falla después de otra buena deja la buena.
 */
export function SuperficieDeRegistro({ componente, id, fallback = null, navegar, navegarUnidad, navegarRuta }: {
	componente: ComponenteDeRegistro;
	id: string;
	fallback?: ReactNode;
	/** Abre la página del plan (recibe su id), para retocarlo antes de decidir. Sin ella, la superficie no ofrece «Abrir el plan»:
	 *  es lo que hace la propia página del plan. */
	navegar?: (planId: string) => void;
	/** Lo mismo con la unidad (recibe su id): «Abrir la unidad» de la capacidad propuesta y la unidad del cierre. Sin ella no se ofrece
	 *  (la página de la unidad). */
	navegarUnidad?: (unitId: string) => void;
	/** Lo mismo con una ruta de la app: el destino de una conexión del margen. Sin ella no se ofrece abrirla. */
	navegarRuta?: (ruta: string) => void;
}) {
	const hub = useNotifyHub();
	// undefined = leyendo; null = Estudio no tiene ese registro.
	const [mensaje, setMensaje] = useState<A2uiCreateSurface | null | undefined>(undefined);
	// Cada lectura tras una decisión propia rehace la superficie (nace sin bloqueo), cambie o no su contenido.
	const [version, setVersion] = useState(0);
	const ultima = useRef(0);
	const leer = useCallback(async (tras = false) => {
		const esta = ++ultima.current;
		try {
			const r = await llamarEstudio<{ surface: A2uiCreateSurface } | null>("superficie", { componente, id });
			if (esta === ultima.current) setMensaje(r?.surface ?? null);
		} catch {
			if (esta === ultima.current) setMensaje((previo) => previo ?? null);
		}
		if (tras && esta === ultima.current) setVersion((v) => v + 1);
	}, [componente, id]);
	useEffect(() => { void leer(); }, [leer]);
	// La decisión propia ya respondió: se relee en el acto, sin esperar al aviso.
	useEffect(() => {
		const alDecidir = (e: Event) => { if ((e as CustomEvent<DetalleDeDecision>).detail?.id === id) void leer(true); };
		window.addEventListener(EVENTO_DECISION, alDecidir);
		return () => window.removeEventListener(EVENTO_DECISION, alDecidir);
	}, [id, leer]);
	const navegarRef = useRef(navegar);
	navegarRef.current = navegar;
	const surfaceId = surfaceIdDeRegistro(componente, id);
	useEffect(() => {
		const alAbrir = (e: Event) => {
			const d = (e as CustomEvent<DetalleDeAbrirPlan>).detail;
			if (d?.surfaceId === surfaceId) navegarRef.current?.(d.planId);
		};
		window.addEventListener(EVENTO_ABRIR_PLAN, alAbrir);
		return () => window.removeEventListener(EVENTO_ABRIR_PLAN, alAbrir);
	}, [surfaceId]);
	const navegarUnidadRef = useRef(navegarUnidad);
	navegarUnidadRef.current = navegarUnidad;
	useEffect(() => {
		const alAbrir = (e: Event) => {
			const d = (e as CustomEvent<DetalleDeAbrirUnidad>).detail;
			if (d?.surfaceId === surfaceId) navegarUnidadRef.current?.(d.unitId);
		};
		window.addEventListener(EVENTO_ABRIR_UNIDAD, alAbrir);
		return () => window.removeEventListener(EVENTO_ABRIR_UNIDAD, alAbrir);
	}, [surfaceId]);
	const navegarRutaRef = useRef(navegarRuta);
	navegarRutaRef.current = navegarRuta;
	useEffect(() => {
		const alAbrir = (e: Event) => {
			const d = (e as CustomEvent<DetalleDeAbrirRuta>).detail;
			if (d?.surfaceId === surfaceId) navegarRutaRef.current?.(d.ruta);
		};
		window.addEventListener(EVENTO_ABRIR_RUTA, alAbrir);
		return () => window.removeEventListener(EVENTO_ABRIR_RUTA, alAbrir);
	}, [surfaceId]);
	useEffect(() => {
		if (!hub) return;
		const sin = [hub.subscribe("estudio-changed", () => void leer()), hub.onResync(() => void leer())];
		return () => { for (const f of sin) f(); };
	}, [hub, leer]);

	if (mensaje === undefined) return <EsqueletoDeSuperficie />;
	if (mensaje === null) return <>{fallback}</>;
	return (
		<AnfitrionDeSuperficies
			key={version}
			mensaje={sinAccionesSinDestino(componente, mensaje, { navegar, navegarUnidad, navegarRuta })}
			surfaceId={surfaceId}
			activa
			// Sus acciones son funciones de dominio locales: nunca un `event` hacia el agente.
			onAction={() => Promise.resolve(false)}
			fallback={fallback}
		/>
	);
}

/** La misma superficie sin la acción de abrir (el plan o la unidad) y, si no hay a dónde navegar, sin la de practicar. */
function sinAcciones(mensaje: A2uiCreateSurface, quitar: readonly string[]): A2uiCreateSurface {
	const sin = (c: Record<string, unknown>) => Object.fromEntries(Object.entries(c).filter(([k]) => !quitar.includes(k)));
	return { ...mensaje, createSurface: { ...mensaje.createSurface, components: mensaje.createSurface.components.map((c) => sin(c as Record<string, unknown>) as typeof mensaje.createSurface.components[number]) } };
}

function sinAccionesSinDestino(componente: ComponenteDeRegistro, mensaje: A2uiCreateSurface, d: { navegar?: unknown; navegarUnidad?: unknown; navegarRuta?: unknown }): A2uiCreateSurface {
	const abre = componente === "OfertaDelMargen" ? d.navegarRuta : ENLAZAN_A_UNIDAD.has(componente) ? d.navegarUnidad : d.navegar;
	const quitar = [...(abre ? [] : ["abrir"]), ...(componente === "CierreDeBloque" && !d.navegarRuta ? ["practicar"] : [])];
	return quitar.length ? sinAcciones(mensaje, quitar) : mensaje;
}
