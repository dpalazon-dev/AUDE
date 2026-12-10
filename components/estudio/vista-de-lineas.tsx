"use client";

/**
 * La vista continua de un texto, un Markdown o un programa: cada línea con su número, que es lo que se cita («l. 12–18»).
 * El número no se selecciona, así que copiar un pasaje no arrastra los números; el texto de cada línea se muestra tal cual,
 * con sus espacios.
 */
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import type { LineasDocumento, RangoDeLineas } from "./documentos";

export function VistaDeLineas({ lineas, destacado }: { lineas: LineasDocumento; destacado: RangoDeLineas | null }) {
	const raiz = useRef<HTMLDivElement>(null);
	const ancho = String(lineas.total).length;
	// Al saltar a un rango, la primera de sus líneas queda en medio de la vista.
	useEffect(() => {
		if (destacado) raiz.current?.querySelector(`[data-linea="${destacado.inicio}"]`)?.scrollIntoView?.({ block: "center" });
	}, [destacado?.inicio, destacado?.fin]);
	return (
		<div ref={raiz} data-vista-lineas className="font-mono text-sm leading-relaxed">
			{lineas.lines.map((texto, i) => {
				const n = i + 1;
				const marcada = destacado !== null && n >= destacado.inicio && n <= destacado.fin;
				return (
					<div key={n} data-linea={n} data-destacada={marcada ? "true" : undefined} className={cn("flex gap-3 rounded-sm px-1", marcada && "bg-accent")}>
						<span aria-hidden="true" style={{ minWidth: `${ancho}ch` }} className="shrink-0 select-none text-right tabular-nums text-muted-foreground">{n}</span>
						{/* Una línea vacía conserva su altura: el número se ve y el rango se puede seleccionar. */}
						<span className="min-h-[1.5em] min-w-0 flex-1 whitespace-pre-wrap break-words">{texto}</span>
					</div>
				);
			})}
		</div>
	);
}

/** Lo que hace falta de un `Range` del navegador para saber qué líneas cubre. */
export interface ExtensionSeleccionada { startContainer: Node; startOffset: number; endContainer: Node; endOffset: number }

function lineaDe(nodo: Node): number | null {
	const el = nodo.nodeType === 1 ? (nodo as Element) : nodo.parentElement;
	const n = Number(el?.closest("[data-linea]")?.getAttribute("data-linea"));
	return Number.isInteger(n) && n >= 1 ? n : null;
}

/**
 * Las líneas que cubre una selección: de la primera a la última tocadas. Si la selección acaba al principio de una línea posterior a la
 * primera (lo que hace un triple clic), esa línea no cuenta. Null si no cae sobre líneas.
 */
export function rangoDeSeleccion(r: ExtensionSeleccionada): RangoDeLineas | null {
	const a = lineaDe(r.startContainer), b = lineaDe(r.endContainer);
	if (a === null || b === null) return null;
	const inicio = Math.min(a, b);
	let fin = Math.max(a, b);
	if (fin > inicio && r.endOffset === 0 && b === fin) fin -= 1;
	return { inicio, fin };
}
