"use client";

/**
 * La vista de `CierreDeBloque` (ADR 0008, ticket 23): la constancia de que quien estudia cerró un bloque de trabajo: la unidad
 * y, debajo, qué ha cambiado y qué duda le queda, en palabras. Lo que no hay no se pinta; sin nada, la unidad y el día. La unidad es un enlace
 * donde hay a dónde navegar. Solo tiene estado resuelto: no hay nada que decidir. Vista pura.
 */

import { fechaDe } from "./propuesta-de-plan-vista";

export interface CierreDeBloqueVistaProps {
	unidad: string;
	/** AAAA-MM-DD. */
	fecha: string;
	delta?: string;
	dudas?: string;
	/** Navega a la unidad; ausente donde ya se está en ella. */
	abrir?: () => unknown;
	/** Abre la pantalla de práctica de la unidad; ausente si la unidad no está activa. */
	practicar?: () => unknown;
}

/** Lo que se escribe cuando no hay nada que contar («ninguna», «no»…). */
const VACIO = /^(ninguna|ninguno|nada|no|sin dudas)?\.?$/i;
const dicho = (texto: string | undefined) => (texto && !VACIO.test(texto.trim()) ? texto.trim() : undefined);

export function CierreDeBloqueVista(v: CierreDeBloqueVistaProps) {
	const delta = dicho(v.delta);
	const duda = dicho(v.dudas);
	const fecha = !delta && !duda && /^\d{4}-\d{2}-\d{2}$/.test(v.fecha) ? fechaDe(v.fecha) : undefined;
	return (
		<div className="text-sm" data-cierre="">
			<p>
			<span className="text-muted-foreground">Cierre · </span>
			{v.abrir
				? <button type="button" className="rounded-sm text-left hover:underline focus-visible:outline-2 focus-visible:outline-offset-2" onClick={() => void v.abrir?.()}>{v.unidad}</button>
				: <span>{v.unidad}</span>}
			{fecha && <span className="text-muted-foreground"> · {fecha}</span>}
			</p>
			{delta && <p className="text-muted-foreground">Qué ha cambiado: {delta}</p>}
			{duda && <p className="text-muted-foreground">Te queda la duda: {duda}</p>}
			{v.practicar && <button type="button" className="mt-1 rounded-sm text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2" onClick={() => void v.practicar?.()}>Practicar esta unidad</button>}
		</div>
	);
}
