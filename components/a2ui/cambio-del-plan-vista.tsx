"use client";

/**
 * La vista de `CambioDelPlan` (ADR 0008, ticket 22): un cambio que el tutor propone sobre un plan ya aceptado, con qué
 * cambia y su motivo. Pendiente: «Aplicar» (acción principal) y «Descartar» (enlace de texto secundario), sin abrir turno.
 * Un cambio caducado (ya no encaja en el plan) lo dice y solo admite descartarse. Resuelto: una línea con su estado
 * (aplicado, descartado o caducado) que se despliega con el cambio y su motivo.
 *
 * Es el mismo componente en el chat y en la página del plan. Vista pura, como `PropuestaDePlanVista`.
 */

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { FOCO } from "./pregunta-vista";

export interface CambioDelPlanVistaProps {
	estado: "pendiente" | "aplicado" | "descartado" | "caducado";
	objetivo: string;
	cambios: readonly string[];
	motivo?: string;
	/** Solo pendiente: por qué ya no se puede aplicar. */
	caducado?: string;
	ocupado?: boolean;
	error?: string;
	/** Navega al plan para retocarlo antes de decidir; ausente donde ya se está en el plan. */
	abrir?: () => unknown;
	aplicar?: () => unknown;
	descartar?: () => unknown;
}

function Detalle({ cambios, motivo }: Pick<CambioDelPlanVistaProps, "cambios" | "motivo">) {
	return (
		<div className="flex flex-col gap-0.5 text-sm" data-cambios="">
			{cambios.map((c, i) => <p key={i}>{c}</p>)}
			{motivo && <p className="text-muted-foreground">{motivo}</p>}
		</div>
	);
}

export function CambioDelPlanVista(v: CambioDelPlanVistaProps) {
	if (v.estado !== "pendiente") return <CambioResuelto {...v} />;
	const ocupado = v.ocupado === true;
	return (
		<div className="flex flex-col gap-2" data-estado="pendiente">
			<div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Cambio del plan{v.objetivo && ` · ${v.objetivo}`}</div>
			<Detalle cambios={v.cambios} motivo={v.motivo} />
			{v.caducado && <p className="text-sm text-destructive" data-caducado="">Ya no se puede aplicar: {v.caducado}.</p>}
			{v.error && <p role="alert" className="text-sm text-destructive">{v.error}</p>}
			<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
				{/* Caducado: la superficie no lleva «aplicar»; solo queda descartar. */}
				{!v.caducado && v.aplicar && <Button size="sm" disabled={ocupado} onClick={() => void v.aplicar?.()}>{ocupado ? "Un momento…" : "Aplicar"}</Button>}
				<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" disabled={ocupado || !v.descartar} onClick={() => void v.descartar?.()}>Descartar</Button>
				{v.abrir && <Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" onClick={() => void v.abrir?.()}>Abrir el plan</Button>}
			</div>
		</div>
	);
}

function CambioResuelto(v: CambioDelPlanVistaProps) {
	return (
		<Collapsible data-estado={v.estado}>
			<CollapsibleTrigger className={cn("group flex w-full items-baseline gap-1.5 rounded-sm text-left text-sm", FOCO)}>
				<span className="shrink-0 text-muted-foreground">Cambio del plan ·</span>
				<span className="shrink-0">{v.estado}</span>
				{v.cambios[0] && <span className="min-w-0 flex-1 truncate text-muted-foreground group-data-[state=open]:hidden">{v.cambios[0]}{v.cambios.length > 1 && ` y ${v.cambios.length - 1} más`}</span>}
			</CollapsibleTrigger>
			<CollapsibleContent>
				<div className="pt-2"><Detalle cambios={v.cambios} motivo={v.motivo} /></div>
			</CollapsibleContent>
		</Collapsible>
	);
}
