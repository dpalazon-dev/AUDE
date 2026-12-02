"use client";

/**
 * «Por decidir» (ticket 02 de la segunda ronda; spec, historia 17): lo que espera la decisión de quien estudia, fuera del
 * inicio. La barra lateral lo cuenta y abre este panel desde cualquier pantalla del armazón; sus tarjetas son las que
 * pintaba la bandeja del inicio, con las mismas operaciones de Estudio, que ejecuta `BarraLateral`.
 *
 * `ListaPorDecidir` es pura, para el render estático; `PanelPorDecidir` la pone en el panel lateral del núcleo
 * (`Sheet`, sobre el diálogo de Radix), que se cierra con Escape, con su botón o pulsando fuera. `usePorDecidir`
 * conecta ambos con Estudio para la barra.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useServerEvent, useServerResync } from "@/components/server-events";
import { SuperficieDeRegistro } from "@/components/a2ui/superficie-de-registro";
import { llamarEstudio } from "./llamar";
import { rutaPlan } from "./plan";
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

/** El panel lateral, a la derecha, con la lista. */
export function PanelPorDecidir({ abierto, onAbierto, ...lista }: React.ComponentProps<typeof ListaPorDecidir> & {
	abierto: boolean;
	onAbierto(abierto: boolean): void;
}) {
	return (
		<Sheet open={abierto} onOpenChange={onAbierto}>
			<SheetContent
				side="right"
				showCloseButton={false}
				className="gap-0 font-prose sm:max-w-md"
				data-testid="panel-por-decidir"
				onCloseAutoFocus={(e) => {
					// Sin nada pendiente, el elemento que lo abrió ya no está en la barra: el foco va a Inicio, justo encima.
					if (document.querySelector("[data-testid='por-decidir']")) return;
					e.preventDefault();
					document.querySelector<HTMLElement>("[data-testid='inicio']")?.focus();
				}}
			>
				<SheetHeader className="flex-row items-start justify-between gap-2 border-b border-border">
					<div className="space-y-1">
						<SheetTitle className="font-title text-xl font-normal">Por decidir</SheetTitle>
						<SheetDescription>Nada cambia en tu plan ni en tu base de conocimiento sin que lo confirmes.</SheetDescription>
					</div>
					<SheetClose asChild>
						<Button size="icon" variant="ghost" className="size-7 shrink-0" aria-label="Cerrar">
							<XIcon className="size-4" />
						</Button>
					</SheetClose>
				</SheetHeader>
				<div className="flex-1 overflow-y-auto p-4">
					<ListaPorDecidir {...lista} />
				</div>
			</SheetContent>
		</Sheet>
	);
}

/** Lo pendiente conectado con Estudio: lo lee al montar, al cambiar de pantalla y con cada aviso de Estudio,
 * descarta las lecturas que llegan tarde; las decisiones son de las propias superficies. */
export function usePorDecidir() {
	const ruta = usePathname();
	const router = useRouter();
	const [lectura, setLectura] = useState<LecturaPorDecidir | null>(null);
	const [abierto, setAbierto] = useState(false);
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
		abrirUnidad: (id) => { setAbierto(false); router.push(`/unidad/${id}`); },
		abrirPlan: (id) => { setAbierto(false); router.push(rutaPlan(id)); },
	};
	return {
		total: totalPorDecidir(lectura),
		/** Para listar las propuestas en el panel de hoy del inicio. */
		lectura,
		abrir: () => { if (errorLectura) reintentar(); setAbierto(true); },
		panel: <PanelPorDecidir abierto={abierto} onAbierto={setAbierto} lectura={lectura} errorLectura={errorLectura} reintentar={reintentar} acciones={acciones} />,
	};
}
