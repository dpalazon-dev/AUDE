"use client";

/**
 * La vista continua de un texto, un Markdown o un programa: cada línea con su número, que es lo que se cita («l. 12–18»).
 * El número no se selecciona, así que copiar un pasaje no arrastra los números; el texto de cada línea se muestra tal cual,
 * con sus espacios.
 *
 * Las líneas que cubre una nota se ven con un fondo (con el símbolo de la nota junto al número, si lo tiene) y al pulsarlas se abre
 * la nota. Con el teclado, como los pasajes del lector PDF: la primera línea de cada nota es un botón (un Tab por nota) e Intro o
 * Espacio la abren, con el anillo `anillo-foco` del sistema de diseño. Hasta `UMBRAL_DE_VIRTUALIZACION` líneas se pintan todas, con la selección y la búsqueda nativas del navegador; por
 * encima solo se pintan las que están a la vista (más un margen), y las de los extremos de la selección en curso, para que una
 * selección larga siga citando bien.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual";
import { cn } from "@/lib/utils";
import { significado, tintaDe } from "./pagina";
import { clasesDeLinea, pasajeDeCadaLinea, type LineaAnotada, type PasajeAnotado } from "./pasajes-lector";
import { localizadorDeLineas, type LineasDocumento, type RangoDeLineas } from "./documentos";

/** Con más líneas que estas, la vista solo pinta las que se ven. */
export const UMBRAL_DE_VIRTUALIZACION = 5000;

/** Lo que mide una línea sin partir (`text-sm` con `leading-relaxed`) hasta que se mide la real. */
const ALTURA_ESTIMADA = 23;
const LINEAS_DE_MARGEN = 20;
const SIN_PASAJES: readonly PasajeAnotado[] = [];

interface PropiedadesVista {
	lineas: LineasDocumento;
	destacado: RangoDeLineas | null;
	/** Los pasajes con nota de este texto, con su rango de líneas. */
	pasajes?: readonly PasajeAnotado[];
	/** Se pulsó una línea anotada. */
	abrirNota?(pasaje: PasajeAnotado): void;
}

export function VistaDeLineas(props: PropiedadesVista) {
	return props.lineas.lines.length > UMBRAL_DE_VIRTUALIZACION ? <VistaVirtualizada {...props} /> : <VistaCompleta {...props} />;
}

/** Dónde está una línea virtualizada: su posición en la lista y cómo se mide, porque las líneas largas se parten. */
interface PuestoVirtual { indice: number; inicio: number; medir(el: HTMLDivElement | null): void }

function Fila({ n, texto, ancho, marcada, anotada, conSimbolos, abrirNota, puesto, alEnfocar, alSoltarElFoco }: {
	n: number; texto: string; ancho: number; marcada: boolean; anotada: LineaAnotada | undefined;
	/** Si el texto tiene alguna línea anotada, todas dejan el hueco del símbolo para que el texto quede alineado. */
	conSimbolos: boolean;
	abrirNota?(pasaje: PasajeAnotado): void;
	puesto?: PuestoVirtual;
	alEnfocar?(n: number): void;
	alSoltarElFoco?(n: number): void;
}) {
	const pasaje = anotada?.pasaje;
	/** Solo la primera línea de la nota es un botón: el resto de sus líneas sigue respondiendo al ratón. */
	const comoBoton = pasaje && anotada.primera && pasaje.rango ? pasaje : null;
	const simbolo = anotada?.primera ? pasaje?.simbolo ?? null : null;
	return (
		<div
			ref={puesto?.medir} data-index={puesto?.indice}
			style={puesto ? { position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${puesto.inicio}px)` } : undefined}
			data-linea={n} data-destacada={marcada ? "true" : undefined}
			data-pasaje={pasaje?.blockId} data-notebook-id={pasaje?.notebookId} data-estado={pasaje?.estado ?? undefined}
			onClick={pasaje ? () => abrirNota?.(pasaje) : undefined}
			{...(comoBoton && {
				role: "button", tabIndex: 0, "aria-label": `Abrir la nota de ${localizadorDeLineas(comoBoton.rango!)}`,
				onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrirNota?.(comoBoton); } },
				onFocus: () => alEnfocar?.(n), onBlur: () => alSoltarElFoco?.(n),
			})}
			className={cn("flex gap-3 rounded-sm px-1", pasaje && ["cursor-pointer", clasesDeLinea(pasaje)], comoBoton && "anillo-foco", marcada && "bg-accent")}
		>
			<span aria-hidden="true" style={{ minWidth: `${ancho}ch` }} className="shrink-0 select-none text-right tabular-nums text-muted-foreground">{n}</span>
			{conSimbolos && (simbolo
				? <span data-simbolo={simbolo} title={significado(simbolo)} className={cn("min-w-4 shrink-0 cursor-help select-none text-center font-sans", tintaDe(simbolo))}>{simbolo}</span>
				: <span aria-hidden="true" className="min-w-4 shrink-0" />)}
			{/* Una línea vacía conserva su altura: el número se ve y el rango se puede seleccionar. */}
			<span className="min-h-[1.5em] min-w-0 flex-1 whitespace-pre-wrap break-words">{texto}</span>
		</div>
	);
}

/** Todas las líneas en el documento, tal cual: la selección y la búsqueda del navegador llegan a todo. */
function VistaCompleta({ lineas, destacado, pasajes = SIN_PASAJES, abrirNota }: PropiedadesVista) {
	const raiz = useRef<HTMLDivElement>(null);
	const ancho = String(lineas.total).length;
	const porLinea = useMemo(() => pasajeDeCadaLinea(pasajes, lineas.lines.length), [pasajes, lineas.lines.length]);
	// Al saltar a un rango, la primera de sus líneas queda en medio de la vista.
	useEffect(() => {
		if (destacado) raiz.current?.querySelector(`[data-linea="${destacado.inicio}"]`)?.scrollIntoView?.({ block: "center" });
	}, [destacado?.inicio, destacado?.fin]);
	return (
		<div ref={raiz} data-vista-lineas className="font-mono text-sm leading-relaxed">
			{lineas.lines.map((texto, i) => {
				const n = i + 1;
				const marcada = destacado !== null && n >= destacado.inicio && n <= destacado.fin;
				return <Fila key={n} n={n} texto={texto} ancho={ancho} marcada={marcada} anotada={porLinea.get(n)} conSimbolos={porLinea.size > 0} abrirNota={abrirNota} />;
			})}
		</div>
	);
}

/** El primer ancestro con desplazamiento vertical: el que mueve la lista, que no se desplaza por sí misma. */
function ancestroDesplazable(el: HTMLElement): HTMLElement | null {
	for (let p = el.parentElement; p; p = p.parentElement) {
		if (/auto|scroll|overlay/.test(getComputedStyle(p).overflowY)) return p;
	}
	return null;
}

/** Las líneas donde acaba la selección del navegador (la de su principio y la de su final), de menor a mayor y sin repetir. */
function lineasDeLosExtremos(seleccion: Selection | null): number[] {
	if (!seleccion || seleccion.isCollapsed || seleccion.rangeCount === 0) return [];
	const r = seleccion.getRangeAt(0);
	const lineas = [lineaDe(r.startContainer), lineaDe(r.endContainer)].filter((n): n is number => n !== null);
	return [...new Set(lineas)].sort((a, b) => a - b);
}

/**
 * Solo las líneas a la vista, más las de los extremos de la selección en curso. La lista no se desplaza: lo hace el ancestro que
 * la contiene, y `margen` es lo que la lista empieza por debajo de su borde superior.
 */
function VistaVirtualizada({ lineas, destacado, pasajes = SIN_PASAJES, abrirNota }: PropiedadesVista) {
	const lista = useRef<HTMLDivElement>(null);
	const total = lineas.lines.length;
	const ancho = String(lineas.total).length;
	const porLinea = useMemo(() => pasajeDeCadaLinea(pasajes, total), [pasajes, total]);
	/** Se sabe al pintar: `scroller` es null si la lista no está en nada que se desplace. */
	const [entorno, setEntorno] = useState<{ scroller: HTMLElement | null; margen: number } | null>(null);
	const [extremos, setExtremos] = useState<number[]>([]);
	/** La línea con el foco de teclado: sigue pintada aunque salga de la vista, o el foco caería al documento. */
	const [enfocada, setEnfocada] = useState<number | null>(null);
	const soltarElFoco = useCallback((n: number) => setEnfocada(actual => (actual === n ? null : actual)), []);

	useLayoutEffect(() => {
		const el = lista.current;
		if (!el) return;
		const scroller = entorno ? entorno.scroller : ancestroDesplazable(el);
		const margen = scroller ? Math.round(el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop) : 0;
		if (!entorno || entorno.scroller !== scroller || entorno.margen !== margen) setEntorno({ scroller, margen });
	});

	// Las líneas donde acaba la selección siguen pintadas aunque salgan de la vista: sin ellas el navegador pierde la selección.
	useEffect(() => {
		const doc = lista.current?.ownerDocument;
		if (!doc) return;
		const alCambiar = () => {
			const nuevos = lineasDeLosExtremos(doc.getSelection());
			setExtremos(previos => (previos.length === nuevos.length && previos.every((n, i) => n === nuevos[i]) ? previos : nuevos));
		};
		doc.addEventListener("selectionchange", alCambiar);
		return () => doc.removeEventListener("selectionchange", alCambiar);
	}, []);
	const rangeExtractor = useCallback((rango: Range) => {
		const indices = new Set(defaultRangeExtractor(rango));
		for (const n of extremos) if (n <= rango.count) indices.add(n - 1);
		if (enfocada !== null && enfocada <= rango.count) indices.add(enfocada - 1);
		return [...indices].sort((a, b) => a - b);
	}, [extremos, enfocada]);

	const margen = entorno?.margen ?? 0;
	const virtualizador = useVirtualizer({
		count: total, getScrollElement: () => entorno?.scroller ?? null, estimateSize: () => ALTURA_ESTIMADA, overscan: LINEAS_DE_MARGEN,
		scrollMargin: margen, rangeExtractor,
		// Hasta medir el ancestro (y sin navegador), se pinta lo que cabría en una pantalla.
		initialRect: { width: 0, height: 800 },
	});

	// Al saltar a un rango, la primera de sus líneas queda en medio de la vista.
	const scroller = entorno?.scroller ?? null;
	useEffect(() => {
		if (destacado && scroller) virtualizador.scrollToIndex(destacado.inicio - 1, { align: "center" });
	}, [scroller, destacado?.inicio, destacado?.fin]);

	// Sin ancestro que se desplace no hay a quién escuchar: se pinta todo.
	if (entorno && entorno.scroller === null) return <VistaCompleta lineas={lineas} destacado={destacado} pasajes={pasajes} abrirNota={abrirNota} />;
	return (
		<div ref={lista} data-vista-lineas data-virtualizada className="relative font-mono text-sm leading-relaxed" style={{ height: virtualizador.getTotalSize() }}>
			{virtualizador.getVirtualItems().map(item => {
				const n = item.index + 1;
				const marcada = destacado !== null && n >= destacado.inicio && n <= destacado.fin;
				return (
					<Fila
						key={item.key} n={n} texto={lineas.lines[item.index]!} ancho={ancho} marcada={marcada} anotada={porLinea.get(n)}
						conSimbolos={porLinea.size > 0} abrirNota={abrirNota} alEnfocar={setEnfocada} alSoltarElFoco={soltarElFoco}
						puesto={{ indice: item.index, inicio: item.start - margen, medir: virtualizador.measureElement }}
					/>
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
