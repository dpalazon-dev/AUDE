"use client";

/**
 * «Por decidir» (ticket 02 de la segunda ronda; spec, historia 17): lo que espera la decisión de quien estudia, fuera del
 * inicio. Desde la poda del 16-dic-2026 no tiene panel propio: se funde con las Recomendaciones en la entrada «Pendiente»
 * de la barra lateral, cuya página (`recomendaciones-pagina.tsx`) pinta esta lista; la barra solo la cuenta.
 *
 * `ListaPorDecidir` es pura, para el render estático; `usePorDecidir` la conecta con Estudio.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useServerEvent, useServerResync } from "@/components/server-events";
import { SuperficieDeRegistro } from "@/components/a2ui/superficie-de-registro";
import { llamarEstudio } from "./llamar";
import { rutaPlan } from "./plan";
import { RUTA_RECOMENDACIONES } from "./recomendacion-vigente";
import { ErrorDeLectura } from "./error-lectura";
import type { LecturaPorDecidir } from "./tipos";

export type PlanPropuesto = LecturaPorDecidir["planes"][number];

export interface AccionesPorDecidir {
	abrirPlan(planId: string): void;
	abrirUnidad(unitId: string): void;
}

/** Cuántas decisiones esperan; sin lectura, ninguna. */
export const totalPorDecidir = (l: LecturaPorDecidir | null): number =>
	l ? l.planes.length + l.cambios.length + l.sugerencias.length + l.borradores.length : 0;

export function ListaPorDecidir({ lectura, errorLectura = false, reintentar, acciones }: {
	/** null mientras se lee. */
	lectura: LecturaPorDecidir | null;
	/** La última lectura falló; si había una anterior, se sigue enseñando debajo. */
	errorLectura?: boolean;
	reintentar?(): void;
	acciones: AccionesPorDecidir;
}) {
	return (
		<div className="space-y-3">
			{errorLectura && <ErrorDeLectura que="lo pendiente de decidir" reintentar={reintentar} />}
			{!lectura && !errorLectura && <p className="text-sm text-muted-foreground">Cargando…</p>}
			{lectura && (totalPorDecidir(lectura) === 0 ? (
				<p className="text-sm text-muted-foreground">Nada pendiente de tu decisión.</p>
			) : (
				<ul className="space-y-2">
					{/* Las propuestas del plan son el componente de A2UI, el mismo que en el chat y en la página del plan (ticket 22). */}
					{lectura.planes.map(p => (
						<li key={p.id} className="rounded-lg border border-border p-3 text-sm"><SuperficieDeRegistro componente="PropuestaDePlan" id={p.id} navegar={acciones.abrirPlan} /></li>
					))}
					{lectura.cambios.map(c => (
						<li key={c.id} className="rounded-lg border border-border p-3 text-sm"><SuperficieDeRegistro componente="CambioDelPlan" id={c.id} navegar={acciones.abrirPlan} /></li>
					))}
					{lectura.sugerencias.map(x => (
						<li key={x.unitId} className="rounded-lg border border-border p-3 text-sm"><SuperficieDeRegistro componente="PropuestaDeCapacidad" id={x.unitId} navegarUnidad={acciones.abrirUnidad} /></li>
					))}
					{lectura.borradores.map(b => (
						<li key={b.id} className="rounded-lg border border-border p-3 text-sm"><SuperficieDeRegistro componente="BorradorDeConocimiento" id={b.id} /></li>
					))}
				</ul>
			))}
		</div>
	);
}

/** Lo pendiente conectado con Estudio: lo lee al montar, al cambiar de pantalla y con cada aviso de Estudio,
 * descarta las lecturas que llegan tarde; las decisiones son de las propias superficies. */
export function usePorDecidir() {
	const ruta = usePathname();
	const router = useRouter();
	const [lectura, setLectura] = useState<LecturaPorDecidir | null>(null);
	const [errorLectura, setErrorLectura] = useState(false);
	const ultima = useRef(0);

	// Si la lectura falla, la anterior se queda (mejor algo viejo que nada) y el panel lo dice con «Reintentar».
	const leer = useCallback(async () => {
		const esta = ++ultima.current;
		try {
			const l = await llamarEstudio<LecturaPorDecidir>("por-decidir");
			if (esta !== ultima.current) return;
			setLectura(l);
			setErrorLectura(false);
		} catch {
			if (esta === ultima.current) setErrorLectura(true);
		}
	}, []);
	const reintentar = () => { setErrorLectura(false); void leer(); };
	useEffect(() => { void leer(); }, [leer, ruta]);
	useServerEvent("estudio-changed", () => { void leer(); });
	useServerResync(() => void leer());

	const acciones: AccionesPorDecidir = {
		abrirUnidad: (id) => router.push(`/unidad/${id}`),
		abrirPlan: (id) => router.push(rutaPlan(id)),
	};
	return {
		total: totalPorDecidir(lectura),
		/** Para listar las propuestas en la página de Pendiente y en la tarjeta del inicio. */
		lectura,
		errorLectura,
		reintentar,
		acciones,
		/** Lleva a Pendiente, donde se decide. */
		abrir: () => router.push(RUTA_RECOMENDACIONES),
	};
}
