"use client";

/**
 * La vista de `RecomendacionDelTutor` (spec «Recomendaciones del tutor»): una tarjeta de la página de recomendaciones con el
 * título, lo que el tutor vio (con la evidencia entre «» resaltada), lo que recomienda, sus pasos y, si trae una Propuesta, su
 * vista previa (el cambio de plan, en las líneas legibles de «Por decidir», o la capacidad y el criterio de la unidad).
 *
 * Una sola acción principal según el tipo: «Aplicar» («Aceptar», en la capacidad y el criterio) con una Propuesta, «Empezar» si
 * lleva a un destino y, si no hay ninguna, «Hablarlo». «Hablarlo» es secundaria cuando hay otra principal y «Descartar», la más
 * discreta. Sin diálogo, penumbra ni personaje: es una tarjeta más, y el foco no se mueve. Vista pura: la implementación del
 * catálogo conecta las funciones.
 */

import { Button } from "@/components/ui/button";

export interface RecomendacionDelTutorVistaProps {
	estado: "vigente" | "aceptada" | "descartada" | "caducada";
	titulo: string;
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

const ENCABEZADO_DE_LA_PROPUESTA = { plan: "Cambio propuesto en el plan", capacidad: "Capacidad y criterio propuestos" } as const;

/** La evidencia que el texto cita va entre «»: se resalta (con peso y fondo, no solo color). */
function conEvidencia(texto: string) {
	return texto.split(/(«[^»]*»)/).filter(Boolean).map((trozo, i) => trozo.startsWith("«")
		? <mark key={i} data-evidencia className="rounded-sm bg-warning/25 px-1 font-semibold text-foreground">{trozo}</mark>
		: trozo);
}

export function RecomendacionDelTutorVista({ estado, titulo, visto, recomendado, pasos = [], propuesta = [], propuestaDe = "plan", ocupado = false, error, aplicar, empezar, hablar, descartar }: RecomendacionDelTutorVistaProps) {
	if (estado !== "vigente") return null;
	const principal = aplicar ? "aplicar" : empezar ? "empezar" : "hablar";
	return (
		<section aria-label={`Recomendación del tutor: ${titulo}`} className="flex flex-col items-start gap-2 rounded-xl border border-border bg-card p-4 text-card-foreground">
			<h3 className="text-sm font-semibold">{titulo}</h3>
			<p data-mensaje="visto" className="text-sm">{conEvidencia(visto)}</p>
			<p data-mensaje="recomendado" className="text-sm">{recomendado}</p>
			<ListaDePasos pasos={pasos} />
			{propuesta.length > 0 && (
				<div data-mensaje="propuesta" className="w-full rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
					<p className="text-xs font-medium text-muted-foreground">{ENCABEZADO_DE_LA_PROPUESTA[propuestaDe]}</p>
					<ul className="mt-1 list-disc space-y-0.5 pl-4">{propuesta.map((linea, i) => <li key={i}>{linea}</li>)}</ul>
				</div>
			)}
			{error && <p role="alert" className="text-xs text-destructive">{error}</p>}
			<div role="group" aria-label="Qué hacer con la recomendación" className="mt-1 flex flex-wrap items-center gap-1.5">
				{aplicar && <Button size="sm" className="rounded-full" data-accion="aplicar" aria-busy={ocupado} disabled={ocupado} onClick={() => void aplicar()}>{propuestaDe === "capacidad" ? "Aceptar" : "Aplicar"}</Button>}
				{!aplicar && empezar && <Button size="sm" className="rounded-full" data-accion="empezar" onClick={() => void empezar()}>Empezar</Button>}
				<Button variant={principal === "hablar" ? "default" : "outline"} size="sm" className="rounded-full" data-accion="hablar" aria-busy={ocupado} disabled={!hablar} onClick={() => void hablar?.()}>Hablarlo</Button>
				<Button variant="ghost" size="sm" className="rounded-full text-muted-foreground" data-accion="descartar" disabled={!descartar} onClick={() => void descartar?.()}>Descartar</Button>
			</div>
		</section>
	);
}
