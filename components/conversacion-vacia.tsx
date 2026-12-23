"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon, MessageCircleQuestionIcon, RotateCcwIcon, type LucideIcon } from "lucide-react";
import { PREGUNTA_VACIA, type Sugerencia } from "@/components/estudio/sugerencias-vacia";

const ICONO: Record<Sugerencia["id"], LucideIcon> = { empezar: ArrowRightIcon, repasar: RotateCcwIcon, duda: MessageCircleQuestionIcon };
const FILA = "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left cuerpo-ui text-muted-foreground transition-colors hover:bg-[var(--lh-realce)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/**
 * La conversación vacía (rediseño del chat, 16-dic-2026): una pregunta centrada, el compositor (`children`) y hasta tres
 * sugerencias en filas de texto con icono, no fichas. Las filas con ruta son enlaces; la que no la tiene (la duda)
 * empieza a escribir en el compositor (`onDuda`).
 */
export function ConversacionVacia({ pregunta = PREGUNTA_VACIA, sugerencias, onDuda, children }: { pregunta?: string; sugerencias: readonly Sugerencia[]; onDuda: () => void; children?: ReactNode }) {
	return (
		<div data-testid="conversacion-vacia" className="mx-auto flex w-full max-w-[46rem] flex-col gap-6 px-4">
			<h1 className="titulo-bloque text-center">{pregunta}</h1>
			{children}
			{sugerencias.length > 0 && (
				<ul aria-label="Sugerencias" className="flex flex-col">
					{sugerencias.map((s) => {
						const Icono = ICONO[s.id];
						return (
							<li key={s.id}>
								{s.ruta ? (
									<Link href={s.ruta} data-testid={`sugerencia-${s.id}`} className={FILA}><Icono aria-hidden="true" className="size-4 shrink-0" />{s.texto}</Link>
								) : (
									<button type="button" data-testid={`sugerencia-${s.id}`} onClick={onDuda} className={FILA}><Icono aria-hidden="true" className="size-4 shrink-0" />{s.texto}</button>
								)}
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);
}
