"use client";

import { Check, Loader2, TriangleAlert } from "lucide-react";
import { BrailleSpinner } from "@/components/braille-spinner";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { enMarcha, esTrazaDeActividad, herramientaDe, resumenDeActividad, trazaFallida, type ParteDeActividad } from "@/components/actividad";

/**
 * La actividad del tutor como UNA línea legible (decisión de David, 16-dic-2026):
 * «Consultó tu plan · Buscó en tu estudio (1 resultado)». Sin entradas ni salidas
 * en JSON y sin el razonamiento del modelo: eso es el detalle técnico, que solo
 * se ve con el ajuste «Mostrar detalles técnicos» (entonces chat.tsx no agrupa y
 * pinta cada parte como antes). No hay desplegable: no queda nada que abrir.
 */
export function ResumenDeActividad({ partes, transmitiendo }: { partes: readonly ParteDeActividad[]; transmitiendo: boolean }) {
	const linea = resumenDeActividad(partes);
	const trazas = partes.filter(p => p.type.startsWith("tool-") && esTrazaDeActividad(herramientaDe(p)));
	const fallo = trazas.some(trazaFallida);
	const trabajando = transmitiendo || trazas.some(enMarcha);
	if (!linea) {
		// Solo razonamiento: asentado no dice nada; mientras corre, es la señal de trabajo del turno.
		if (!transmitiendo) return null;
		return (
			<div data-testid="reasoning-working" className="not-prose mb-2 flex items-center gap-2 rotulo text-muted-foreground">
				<BrailleSpinner label="Razonando" />
				<Shimmer duration={1}>Razonando…</Shimmer>
			</div>
		);
	}
	return (
		<div data-testid="resumen-de-actividad" className="not-prose my-1 flex w-full max-w-2xl items-center gap-2 text-xs text-muted-foreground">
			{fallo ? (
				<TriangleAlert data-estado-herramienta="fallida" aria-label="Falló" className="size-3 shrink-0 text-error" />
			) : trabajando ? (
				<Loader2 data-estado-herramienta="en-marcha" aria-label="En marcha" className="size-3 shrink-0 animate-spin" />
			) : (
				<Check data-estado-herramienta="hecha" aria-label="Hecho" className="size-3 shrink-0 text-success" />
			)}
			<span className={fallo ? "text-error" : undefined}>{linea}</span>
		</div>
	);
}
