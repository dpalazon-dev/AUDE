"use client";

/**
 * La vista de `PropuestaDePlan` (ADR 0008, ticket 22): el plan entero que el tutor propone, con su objetivo y sus
 * elementos en orden. Pendiente: «Aceptar» (acción principal) y «Descartar» (enlace de texto secundario), que llaman a
 * Estudio sin abrir turno. Resuelta: una línea con el estado que se despliega con el plan.
 *
 * Es el mismo componente en el chat y en la página del plan. Vista pura: recibe el contenido ya resuelto y las dos
 * funciones; la implementación del catálogo (`catalogo-estudio.ts`) las conecta con las funciones de dominio.
 */

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { FOCO } from "./pregunta-vista";

export interface ElementoDeVista { tipo: "tema" | "tarea" | "hito"; titulo: string; fecha?: string }

export interface PropuestaDePlanVistaProps {
	estado: "pendiente" | "aceptado" | "descartado";
	objetivo: string;
	elementos: readonly ElementoDeVista[];
	/** Una decisión salió hacia Estudio y no ha vuelto. */
	ocupado?: boolean;
	/** Por qué falló la última decisión, en palabras para quien estudia. */
	error?: string;
	/** Navega al plan para retocarlo antes de decidir; ausente donde ya se está en el plan. */
	abrir?: () => unknown;
	aceptar?: () => unknown;
	descartar?: () => unknown;
}

const TIPO = { tema: "Tema", tarea: "Tarea", hito: "Hito" } as const;
const dia = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const fechaDe = (iso: string) => dia.format(new Date(`${iso}T00:00:00Z`)).replace(/\./g, "");

/** La lista de elementos del plan, en su orden. Se usa pendiente y desplegada. */
export function ElementosDelPlan({ elementos }: { elementos: readonly ElementoDeVista[] }) {
	return (
		<ol className="flex flex-col gap-0.5 text-sm" data-elementos="">
			{elementos.map((e, i) => (
				<li key={i} className="flex min-w-0 items-baseline gap-2">
					<span className="w-10 shrink-0 text-xs text-muted-foreground">{TIPO[e.tipo]}</span>
					<span className="min-w-0">{e.titulo}{e.fecha && <span className="ml-2 text-muted-foreground">{fechaDe(e.fecha)}</span>}</span>
				</li>
			))}
		</ol>
	);
}

export function PropuestaDePlanVista(v: PropuestaDePlanVistaProps) {
	if (v.estado !== "pendiente") return <PropuestaResuelta {...v} />;
	const ocupado = v.ocupado === true;
	return (
		<div className="flex flex-col gap-2" data-estado="pendiente">
			<div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Plan propuesto</div>
			<div className="font-medium">{v.objetivo}</div>
			<ElementosDelPlan elementos={v.elementos} />
			{v.error && <p role="alert" className="text-sm text-destructive">{v.error}</p>}
			<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
				<Button size="sm" disabled={ocupado || !v.aceptar} onClick={() => void v.aceptar?.()}>{ocupado ? "Un momento…" : "Aceptar"}</Button>
				<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" disabled={ocupado || !v.descartar} onClick={() => void v.descartar?.()}>Descartar</Button>
				{v.abrir && <Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" onClick={() => void v.abrir?.()}>Abrir el plan</Button>}
			</div>
		</div>
	);
}

function PropuestaResuelta(v: PropuestaDePlanVistaProps) {
	return (
		<Collapsible data-estado={v.estado}>
			<CollapsibleTrigger className={cn("group flex w-full items-baseline gap-1.5 rounded-sm text-left text-sm", FOCO)}>
				<span className="shrink-0 text-muted-foreground">Plan propuesto ·</span>
				<span className="shrink-0">{v.estado}:</span>
				<span className="min-w-0 flex-1 truncate text-muted-foreground group-data-[state=open]:whitespace-normal">{v.objetivo}</span>
			</CollapsibleTrigger>
			<CollapsibleContent>
				<div className="pt-2"><ElementosDelPlan elementos={v.elementos} /></div>
			</CollapsibleContent>
		</Collapsible>
	);
}
