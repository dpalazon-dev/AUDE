"use client";

/**
 * La vista de `CierreDeBloque` (ADR 0008, ticket 23): la constancia de que quien estudia cerró un bloque de trabajo, en una sola
 * línea con la unidad, su línea de cambio (Δ) y sus dudas (?). Sin Δ ni dudas, la unidad y el día. La unidad es un enlace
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

export function CierreDeBloqueVista(v: CierreDeBloqueVistaProps) {
	const resto = [v.delta && `Δ ${v.delta}`, v.dudas && `? ${v.dudas}`].filter(Boolean) as string[];
	if (resto.length === 0 && /^\d{4}-\d{2}-\d{2}$/.test(v.fecha)) resto.push(fechaDe(v.fecha));
	return (
		<div className="text-sm" data-cierre="">
			<p>
			<span className="text-muted-foreground">Cierre · </span>
			{v.abrir
				? <button type="button" className="rounded-sm text-left hover:underline focus-visible:outline-2 focus-visible:outline-offset-2" onClick={() => void v.abrir?.()}>{v.unidad}</button>
				: <span>{v.unidad}</span>}
			{resto.map((t, i) => <span key={i} className="text-muted-foreground"> · {t}</span>)}
			</p>
			{v.practicar && <button type="button" className="mt-1 rounded-sm text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2" onClick={() => void v.practicar?.()}>Practicar esta unidad</button>}
		</div>
	);
}
