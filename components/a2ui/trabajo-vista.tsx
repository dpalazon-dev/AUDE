"use client";

/**
 * La vista de `Trabajo` (ADR 0008, ticket 21): un trabajo largo en segundo plano (`research`, `pdf`, `demo`, `visual`).
 *
 * - Pendiente (en el sitio de la llamada): el estado vivo, que sale del feed de trabajos por `toolCallId` (en curso con su
 *   actividad y tiempo, rechazo por modelos o clave, terminado, acuse de envío). Es el `DispatchCard` de siempre.
 * - Resuelta (en el sitio del steer que entrega el resultado): una línea «<tipo> · <estado>» que despliega el resultado. La
 *   superficie solo lleva la referencia; el resultado (iframe aislado de la demo, SVG saneado, informe) se lee del
 *   `details.result` del mismo mensaje y se pinta con los componentes de siempre. `demo` y `visual` llegan abiertos si el
 *   steer es del último turno; `research` y `pdf`, plegados. Un trabajo que falló es una línea «ha fallado», sin cuerpo.
 *
 * Vista pura: recibe el contenido ya resuelto; la implementación del catálogo (`catalogo-nucleo.ts`) la conecta.
 */

import { XIcon } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DispatchCard } from "@/components/artifacts/dispatch-card";
import { DemoOutputCard } from "@/components/artifacts/demo-card";
import { VisualOutputCard } from "@/components/artifacts/visual-card";
import { PdfBriefCard, ResearchBriefCard } from "@/components/artifacts/job-card";
import { cn } from "@/lib/utils";
import type { DemoResult, PdfResult, ResearchResult } from "@/src/core";
import { FOCO } from "./pregunta-vista";

export type TipoDeTrabajoVista = "research" | "pdf" | "demo" | "visual";

/** Lo que el anfitrión da a una `Trabajo` resuelta: el resultado del mismo mensaje y dónde está. */
export interface DatosDeTrabajo {
	resultado: unknown;
	messageId: string;
	invertida: boolean;
	/** El steer es del último turno: `demo` y `visual` llegan abiertos. */
	abierto: boolean;
}

export interface TrabajoVistaProps {
	estado: "pendiente" | "resuelta";
	tipo: TipoDeTrabajoVista;
	llamada?: string;
	fallo?: boolean;
	datos?: DatosDeTrabajo;
}

const ETIQUETA: Record<TipoDeTrabajoVista, string> = {
	research: "Investigación",
	pdf: "PDF",
	demo: "Demo",
	visual: "Figura",
};

export function TrabajoVista(v: TrabajoVistaProps) {
	if (v.estado === "pendiente") return v.llamada ? <DispatchCard toolCallId={v.llamada} kind={v.tipo} /> : null;
	return <TrabajoResuelto {...v} />;
}

/** El resumen de la línea resuelta: lo que el trabajo produjo, en pocas palabras. */
function resumen(tipo: TipoDeTrabajoVista, resultado: unknown): string {
	if (tipo === "research") {
		const n = (resultado as ResearchResult | undefined)?.sources?.length ?? 0;
		return n === 0 ? "terminada" : `terminada · ${n === 1 ? "1 fuente consultada" : `${n} fuentes consultadas`}`;
	}
	if (tipo === "pdf") {
		const r = resultado as PdfResult | undefined;
		const n = (r?.pagesRead ?? r?.pagesConsulted ?? []).length;
		return n === 0 ? "lectura terminada" : `lectura terminada · ${n === 1 ? "1 página leída" : `${n} páginas leídas`}`;
	}
	if (tipo === "demo") return (resultado as DemoResult | undefined)?.title ?? "terminada";
	return "terminada";
}

function Cuerpo({ tipo, datos }: { tipo: TipoDeTrabajoVista; datos: DatosDeTrabajo }) {
	switch (tipo) {
		case "research":
			return <ResearchBriefCard output={datos.resultado} />;
		case "pdf":
			return <PdfBriefCard output={datos.resultado} />;
		case "demo":
			return <DemoOutputCard output={datos.resultado} messageId={datos.messageId} initialInverted={datos.invertida} />;
		case "visual":
			return <VisualOutputCard output={datos.resultado} messageId={datos.messageId} initialInverted={datos.invertida} />;
	}
}

function TrabajoResuelto({ tipo, fallo, datos }: TrabajoVistaProps) {
	const etiqueta = ETIQUETA[tipo];
	if (fallo || !datos) {
		return (
			<div data-estado="resuelta" data-testid="trabajo-fallido" className="flex items-baseline gap-1.5 text-sm">
				<XIcon aria-hidden className="size-3.5 shrink-0 translate-y-0.5 text-error" />
				<span className="shrink-0 text-muted-foreground">{etiqueta} ·</span>
				<span className="text-foreground">ha fallado</span>
			</div>
		);
	}
	const abierto = datos.abierto && (tipo === "demo" || tipo === "visual");
	return (
		<Collapsible data-estado="resuelta" data-testid="trabajo-resuelto" defaultOpen={abierto}>
			<CollapsibleTrigger className={cn("group flex w-full items-baseline gap-1.5 rounded-sm text-left text-sm", FOCO)}>
				<span className="shrink-0 text-muted-foreground">{etiqueta} ·</span>
				<span className="text-foreground">{resumen(tipo, datos.resultado)}</span>
			</CollapsibleTrigger>
			<CollapsibleContent>
				<div className="pt-2">
					<Cuerpo tipo={tipo} datos={datos} />
				</div>
			</CollapsibleContent>
		</Collapsible>
	);
}
