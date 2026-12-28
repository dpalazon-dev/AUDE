"use client";

/**
 * La vista de `PropuestaDeUnidad`: la unidad que el tutor propone para la lección (título, capacidad y criterio) y el plan al que se
 * añadiría. Pendiente: «Aceptar» (acción principal) y «Descartar» (enlace de texto secundario), sin abrir turno, más «Abrir la unidad»
 * donde hay a dónde navegar. Resuelta: una línea con el estado que se despliega con el criterio y el plan. Vista pura: la
 * implementación del catálogo conecta las funciones.
 */

import { TextoDelCriterio } from "@/components/estudio/criterio";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { FOCO } from "./pregunta-vista";

export interface PropuestaDeUnidadVistaProps {
	estado: "pendiente" | "aceptada" | "descartada";
	unidad: string;
	capacidad: string;
	criterio: string;
	/** El objetivo del plan al que se añadirá como tema; ausente si queda sin plan. */
	plan?: string;
	/** El título del tema del plan al que se enlaza la unidad; ausente si se añade un tema nuevo. */
	tema?: string;
	ocupado?: boolean;
	error?: string;
	/** Navega a la unidad; ausente donde ya se está en ella. */
	abrir?: () => unknown;
	aceptar?: () => unknown;
	descartar?: () => unknown;
}

const Detalle = ({ criterio, plan, tema }: { criterio: string; plan?: string; tema?: string }) => (
	<>
		<div>
			<div className="etiqueta mb-1 text-muted-foreground">Cómo lo sabrás</div>
			<TextoDelCriterio criterio={criterio} />
		</div>
		{plan && <p className="text-sm text-muted-foreground">{tema ? `Plan: ${plan} · Tema: ${tema}` : `Plan: ${plan}`}</p>}
	</>
);

export function PropuestaDeUnidadVista(v: PropuestaDeUnidadVistaProps) {
	if (v.estado !== "pendiente") {
		return (
			<Collapsible data-estado={v.estado}>
				<CollapsibleTrigger className={cn("group flex w-full items-baseline gap-1.5 rounded-sm text-left text-sm", FOCO)}>
					<span className="shrink-0 text-muted-foreground">Unidad propuesta ·</span>
					<span className="shrink-0">{v.estado}:</span>
					<span className="min-w-0 flex-1 truncate text-muted-foreground group-data-[state=open]:whitespace-normal">{v.unidad}</span>
				</CollapsibleTrigger>
				<CollapsibleContent><div className="flex flex-col gap-3 pt-2 text-sm"><p>{v.capacidad}</p><Detalle criterio={v.criterio} plan={v.plan} tema={v.tema} /></div></CollapsibleContent>
			</Collapsible>
		);
	}
	const ocupado = v.ocupado === true;
	return (
		<div className="flex flex-col gap-4 text-sm" data-estado="pendiente">
			<div>
				<div className="rotulo text-[var(--lh-accent)]">Propuesta del tutor</div>
				<div className="cuerpo-ui-fuerte mt-1 text-foreground">Unidad nueva: {v.unidad}</div>
			</div>
			<div>
				<div className="etiqueta mb-1 text-muted-foreground">Qué podrás hacer</div>
				<p className="text-base leading-relaxed text-foreground">{v.capacidad}</p>
			</div>
			<Detalle criterio={v.criterio} plan={v.plan} tema={v.tema} />
			{v.error && <p role="alert" className="text-sm text-destructive">{v.error}</p>}
			<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
				<Button size="sm" disabled={ocupado || !v.aceptar} onClick={() => void v.aceptar?.()}>{ocupado ? "Un momento…" : "Aceptar"}</Button>
				<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" disabled={ocupado || !v.descartar} onClick={() => void v.descartar?.()}>Descartar</Button>
				{v.abrir && <Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" onClick={() => void v.abrir?.()}>Abrir la unidad</Button>}
			</div>
		</div>
	);
}
