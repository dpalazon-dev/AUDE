"use client";

/**
 * La vista de `PropuestaDeCapacidad` (ADR 0008, ticket 23): la capacidad y el criterio que el tutor sugiere para una unidad.
 * Pendiente: «Aceptar» (acción principal) y «Descartar» (enlace de texto secundario), sin abrir turno, más «Abrir la unidad»
 * donde hay a dónde navegar. Resuelta: una línea con el estado que se despliega con el criterio. Es el mismo componente en
 * el chat, en la página de la unidad y en «Por decidir». Vista pura: la implementación del catálogo conecta las funciones.
 */

import { TextoDelCriterio } from "@/components/estudio/criterio";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { FOCO } from "./pregunta-vista";

export interface PropuestaDeCapacidadVistaProps {
	estado: "pendiente" | "aceptada" | "descartada";
	unidad: string;
	capacidad: string;
	criterio: string;
	ocupado?: boolean;
	error?: string;
	/** Navega a la unidad; ausente donde ya se está en ella. */
	abrir?: () => unknown;
	aceptar?: () => unknown;
	descartar?: () => unknown;
}

const Criterio = ({ criterio }: { criterio: string }) => (
	<div>
		<div className="etiqueta mb-1 text-muted-foreground">Cómo lo sabrás</div>
		<TextoDelCriterio criterio={criterio} />
	</div>
);

export function PropuestaDeCapacidadVista(v: PropuestaDeCapacidadVistaProps) {
	if (v.estado !== "pendiente") {
		return (
			<Collapsible data-estado={v.estado}>
				<CollapsibleTrigger className={cn("group flex w-full items-baseline gap-1.5 rounded-sm text-left text-sm", FOCO)}>
					<span className="shrink-0 text-muted-foreground">Capacidad propuesta ·</span>
					<span className="shrink-0">{v.estado}:</span>
					<span className="min-w-0 flex-1 truncate text-muted-foreground group-data-[state=open]:whitespace-normal">{v.capacidad}</span>
				</CollapsibleTrigger>
				<CollapsibleContent><div className="pt-2 text-sm"><Criterio criterio={v.criterio} /></div></CollapsibleContent>
			</Collapsible>
		);
	}
	const ocupado = v.ocupado === true;
	return (
		<div className="flex flex-col gap-4 text-sm" data-estado="pendiente">
			<div>
				<div className="rotulo text-[var(--lh-accent)]">Propuesta del tutor</div>
				{/* En la página de la unidad su nombre ya es el título: solo se dice fuera de ella. */}
				{v.abrir && <div className="cuerpo-ui-fuerte mt-1 text-foreground">{v.unidad}</div>}
			</div>
			<div>
				<div className="etiqueta mb-1 text-muted-foreground">Qué podrás hacer</div>
				<p className="text-base leading-relaxed text-foreground">{v.capacidad}</p>
			</div>
			<Criterio criterio={v.criterio} />
			{v.error && <p role="alert" className="text-sm text-destructive">{v.error}</p>}
			<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
				<Button size="sm" disabled={ocupado || !v.aceptar} onClick={() => void v.aceptar?.()}>{ocupado ? "Un momento…" : "Aceptar"}</Button>
				<Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" disabled={ocupado || !v.descartar} onClick={() => void v.descartar?.()}>Descartar</Button>
				{v.abrir && <Button variant="link" size="sm" className="h-auto px-0 text-muted-foreground" onClick={() => void v.abrir?.()}>Abrir la unidad</Button>}
			</div>
		</div>
	);
}
