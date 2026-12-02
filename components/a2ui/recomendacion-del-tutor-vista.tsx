"use client";

/**
 * La vista de `RecomendacionDelTutor` (spec «Recomendaciones del tutor»): una tarjeta de la página de recomendaciones con un icono
 * por tipo, el consejo como título, una sola línea de porqué y, si trae una Propuesta, su vista previa compacta (el cambio de plan,
 * en las líneas legibles de «Por decidir», o la capacidad y el criterio de la unidad). Lo que el tutor vio (con la evidencia entre
 * «» resaltada), lo que recomienda y sus pasos van plegados en «Por qué te lo digo».
 *
 * Una sola acción principal, con su nombre: «Aplicar al plan» («Aceptar la definición», en la capacidad y el criterio) con una
 * Propuesta, «Empezar práctica» o «Ir a la unidad» si lleva a un destino y, si no hay ninguna, «Hablarlo». «Hablarlo» es secundaria
 * cuando hay otra principal y «Descartar», la más discreta. Sin diálogo, penumbra ni personaje: es una tarjeta más, y el foco no se
 * mueve. Vista pura: la implementación del catálogo conecta las funciones.
 */

import { ArrowUpToLine, CalendarClock, ChevronRight, Flag, History, ListChecks, Shuffle, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { TipoDeRecomendacion } from "@/src/core";

export interface RecomendacionDelTutorVistaProps {
	estado: "vigente" | "aceptada" | "descartada" | "caducada";
	/** El tipo de la recomendación: elige el icono. */
	tipo: TipoDeRecomendacion;
	/** El consejo: el título de la tarjeta. */
	consejo: string;
	/** La línea de porqué que se ve sin desplegar. */
	porque: string;
	visto: string;
	recomendado: string;
	/** Los pasos de «Planificar una tarea»: lista numerada corta (como mucho `PASOS_VISIBLES`) tras lo recomendado. */
	pasos?: string[];
	/** Las líneas legibles de la Propuesta que trae (el cambio de plan, las de «Por decidir», o la capacidad y el criterio de la unidad); sin ellas no hay «Aplicar». */
	propuesta?: string[];
	/** Qué es la Propuesta: la capacidad y el criterio se «Aceptan» y llevan su propio encabezado, como la sugerencia de la unidad. Sin él, un cambio de plan. */
	propuestaDe?: "plan" | "capacidad";
	ocupado?: boolean;
	error?: string;
	aplicar?: () => unknown;
	empezar?: () => unknown;
	hablar?: () => unknown;
	descartar?: () => unknown;
}

/** Cuántos pasos caben en la tarjeta: la lista sigue siendo escaneable. */
export const PASOS_VISIBLES = 4;

/** Los pasos, numerados. Una lista corta con `<ol>` real: el lector de pantalla anuncia cuántos son. */
function ListaDePasos({ pasos }: { pasos: string[] }) {
	if (pasos.length === 0) return null;
	return <ol data-mensaje="pasos" className="list-decimal space-y-0.5 pl-5 text-sm">{pasos.slice(0, PASOS_VISIBLES).map((paso, i) => <li key={i}>{paso}</li>)}</ol>;
}

const ICONO_DEL_TIPO: Record<TipoDeRecomendacion, LucideIcon> = {
	"plan-en-riesgo": CalendarClock, "priorizar-area": ArrowUpToLine, "tema-abandonado": History,
	"cambiar-enfoque": Shuffle, "preparar-hito": Flag, "planificar-tarea": ListChecks,
};

const ENCABEZADO_DE_LA_PROPUESTA = { plan: "Cambio propuesto en el plan", capacidad: "Capacidad y criterio propuestos" } as const;

/** La evidencia que el texto cita va entre «»: se resalta (con peso y fondo, no solo color). */
function conEvidencia(texto: string) {
	return texto.split(/(«[^»]*»)/).filter(Boolean).map((trozo, i) => trozo.startsWith("«")
		? <mark key={i} data-evidencia className="rounded-sm bg-warning/25 px-1 font-semibold text-foreground">{trozo}</mark>
		: trozo);
}

export function RecomendacionDelTutorVista({ estado, tipo, consejo, porque, visto, recomendado, pasos = [], propuesta = [], propuestaDe = "plan", ocupado = false, error, aplicar, empezar, hablar, descartar }: RecomendacionDelTutorVistaProps) {
	if (estado !== "vigente") return null;
	const principal = aplicar ? "aplicar" : empezar ? "empezar" : "hablar";
	const Icono = ICONO_DEL_TIPO[tipo];
	return (
		<section aria-label={`Recomendación del tutor: ${consejo}`} className="flex flex-col items-start gap-2 rounded-xl border border-border bg-card p-4 text-card-foreground">
			<div className="flex items-start gap-2">
				<Icono data-icono={tipo} aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
				<div className="min-w-0">
					<h3 className="text-sm font-semibold">{consejo}</h3>
					<p data-mensaje="porque" className="text-sm text-muted-foreground">{porque}</p>
				</div>
			</div>
			{propuesta.length > 0 && (
				<div data-mensaje="propuesta" className="w-full rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
					<p className="text-xs font-medium text-muted-foreground">{ENCABEZADO_DE_LA_PROPUESTA[propuestaDe]}</p>
					<ul className="mt-1 list-disc space-y-0.5 pl-4">{propuesta.map((linea, i) => <li key={i}>{linea}</li>)}</ul>
				</div>
			)}
			<Collapsible className="w-full">
				<CollapsibleTrigger data-desplegable className="group flex items-center gap-1 rounded-sm text-xs font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
					<ChevronRight aria-hidden="true" className="size-3 transition-transform group-data-[state=open]:rotate-90" />
					Por qué te lo digo
				</CollapsibleTrigger>
				<CollapsibleContent>
					<div className="flex flex-col gap-2 pt-2">
						<p data-mensaje="visto" className="text-sm">{conEvidencia(visto)}</p>
						<p data-mensaje="recomendado" className="text-sm">{recomendado}</p>
						<ListaDePasos pasos={pasos} />
					</div>
				</CollapsibleContent>
			</Collapsible>
			{error && <p role="alert" className="text-xs text-destructive">{error}</p>}
			<div role="group" aria-label="Qué hacer con la recomendación" className="mt-1 flex flex-wrap items-center gap-1.5">
				{aplicar && <Button size="sm" className="rounded-full" data-accion="aplicar" aria-busy={ocupado} disabled={ocupado} onClick={() => void aplicar()}>{propuestaDe === "capacidad" ? "Aceptar la definición" : "Aplicar al plan"}</Button>}
				{!aplicar && empezar && <Button size="sm" className="rounded-full" data-accion="empezar" onClick={() => void empezar()}>{tipo === "cambiar-enfoque" ? "Ir a la unidad" : "Empezar práctica"}</Button>}
				<Button variant={principal === "hablar" ? "default" : "outline"} size="sm" className="rounded-full" data-accion="hablar" aria-busy={ocupado} disabled={!hablar} onClick={() => void hablar?.()}>Hablarlo</Button>
				<Button variant="ghost" size="sm" className="rounded-full text-muted-foreground" data-accion="descartar" disabled={!descartar} onClick={() => void descartar?.()}>Descartar</Button>
			</div>
		</section>
	);
}
