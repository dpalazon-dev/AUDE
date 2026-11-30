"use client";

/**
 * La vista de `RecomendacionDelTutor` (spec «Recomendaciones del tutor», ticket 18, decisiones 08, 09 y 12): el spotlight
 * sobre la evidencia. Mientras la recomendación está vigente es un diálogo modal (`HostDialog`: resto inerte, Esc y clic en la
 * penumbra = «Más tarde», foco de vuelta a su origen, sin Tab nativo) con cuatro piezas (fuera de la página del ancla, la evidencia es la línea de la barra lateral y las píldoras añaden «Ver <objeto>»; ver `contexto-del-tutor.ts`):
 *
 * - La penumbra: toda la ventana oscurecida salvo la evidencia de la página del ancla (`[data-evidencia-del-tutor="<ancla>"]`),
 *   que queda visible y con un contorno del color con que se resalta en el texto.
 * - El tutor, junto a la evidencia: entra animado una sola vez con un clip provisional del modelo de Blender (ticket 10) y queda como
 *   imagen fija; con movimiento reducido, reabierta o si el clip falla, solo la imagen (`PersonajeDelTutor`).
 * - Los mensajes en secuencia, estilo chat: «escribiendo», lo visto (con la evidencia entre «» resaltada) y lo recomendado.
 * - Las píldoras: Hablarlo (principal), Más tarde y Descartar; con una Propuesta (el cambio de plan, en las líneas legibles de «Por decidir», o la capacidad y el criterio de la unidad), la principal es Aplicar (Aceptar, en la capacidad y el criterio) y Hablarlo pasa a secundaria. Se navega entre ellas con ← y →, sin Tab.
 *
 * El foco va al bocadillo y, cuando aparecen las píldoras, a la principal. Cualquier tecla o clic en el bocadillo salta la
 * secuencia. El lector de pantalla recibe el texto completo una sola vez (la descripción del diálogo); el «escribiendo» queda
 * oculto. Con movimiento reducido no hay secuencia ni transiciones: todo aparece de golpe y el foco va a la principal.
 * Tamaños relativos a la ventana (`clamp` sobre `vw`/`vh`), nunca por debajo de 12 px. Vista pura: la implementación del
 * catálogo conecta las funciones; quien la monta decide cuándo (una sola entrada por recomendación).
 */

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { HostDialog } from "@/components/host-dialog";
import { Button } from "@/components/ui/button";
import { colocarTutor, MARGEN_DEL_HUECO, SEPARACION, type Caja } from "./colocar-tutor";
import { ASSETS_DEL_TUTOR } from "./assets-del-tutor";
import { useContextoDelTutor } from "./contexto-del-tutor";
import { PersonajeDelTutor } from "./personaje-del-tutor";

export interface RecomendacionDelTutorVistaProps {
	estado: "vigente" | "aceptada" | "descartada" | "caducada";
	ancla: string;
	/** Las filas destacadas (cada una lleva `data-elemento-id`): el bloque del tutor nunca las tapa. Vacío si habla del plan o la unidad entera. */
	elementos: string[];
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
	hablar?: () => unknown;
	masTarde?: () => unknown;
	descartar?: () => unknown;
}

/** Cuánto «escribe» el tutor antes de cada mensaje y la pausa antes de las píldoras. */
export const PAUSAS_DEL_TUTOR_MS = { primero: 900, segundo: 1300, acciones: 700 } as const;

/** Cuántos pasos caben en el bocadillo: la lista sigue siendo escaneable. */
export const PASOS_VISIBLES = 4;

/** Los pasos, numerados. Una lista corta con `<ol>` real: el lector de pantalla anuncia cuántos son. */
function ListaDePasos({ pasos, className }: { pasos: string[]; className: string }) {
	if (pasos.length === 0) return null;
	return <ol data-mensaje="pasos" className={className}>{pasos.slice(0, PASOS_VISIBLES).map((paso, i) => <li key={i}>{paso}</li>)}</ol>;
}

const ENCABEZADO_DE_LA_PROPUESTA = { plan: "Cambio propuesto en el plan", capacidad: "Capacidad y criterio propuestos" } as const;

const MOVIMIENTO_REDUCIDO = "(prefers-reduced-motion: reduce)";

/** La evidencia que el texto cita va entre «»: se resalta (con peso y fondo, no solo color). */
function conEvidencia(texto: string) {
	return texto.split(/(«[^»]*»)/).filter(Boolean).map((trozo, i) => trozo.startsWith("«")
		? <mark key={i} data-evidencia className="rounded-sm bg-warning/25 px-1 font-semibold text-foreground">{trozo}</mark>
		: trozo);
}

/** `hueco` es la evidencia recortada a la ventana (lo que se dibuja); `bruto`, su caja real, que puede estar por debajo o por encima de la ventana. */
/** `filas` son las cajas de las filas destacadas y `fila`, su unión (lo que el bloque no debe tapar). */
interface Medida { ancho: number; alto: number; hueco: Caja | null; bruto: Caja | null; filas: Caja[]; fila: Caja | null; restante: number }

const aCaja = (c: DOMRect): Caja => ({ izquierda: c.left, arriba: c.top, derecha: c.right, abajo: c.bottom });

/** La evidencia: en la página del ancla, la suya; fuera de ella, la línea de la barra lateral. */
const selectorDeEvidencia = (ancla: string, enLinea: boolean) => (enLinea ? "[data-linea-del-tutor]" : `[data-evidencia-del-tutor="${ancla}"]`);

/** La evidencia (la unión de sus cajas, recortada a la ventana) y las filas destacadas (solo en la página del ancla). */
function medir(evidencia: string, elementos: string[]): Medida {
	const ancho = window.innerWidth, alto = window.innerHeight;
	const cajas = Array.from(document.querySelectorAll<HTMLElement>(evidencia))
		.map((e) => e.getBoundingClientRect()).filter((c) => c.width > 0 && c.height > 0);
	if (cajas.length === 0) return { ancho, alto, hueco: null, bruto: null, filas: [], fila: null, restante: 0 };
	const hueco = {
		izquierda: Math.max(0, Math.min(...cajas.map((c) => c.left))), arriba: Math.max(0, Math.min(...cajas.map((c) => c.top))),
		derecha: Math.min(ancho, Math.max(...cajas.map((c) => c.right))), abajo: Math.min(alto, Math.max(...cajas.map((c) => c.bottom))),
	};
	const bruto = {
		izquierda: Math.min(...cajas.map((c) => c.left)), arriba: Math.min(...cajas.map((c) => c.top)),
		derecha: Math.max(...cajas.map((c) => c.right)), abajo: Math.max(...cajas.map((c) => c.bottom)),
	};
	const filas = elementos.flatMap((e) => {
		const caja = document.querySelector<HTMLElement>(`[data-elemento-id="${e}"]`)?.getBoundingClientRect();
		return caja && caja.height > 0 ? [aCaja(caja)] : [];
	});
	const fila = filas.length === 0 ? null : {
		izquierda: Math.min(...filas.map((c) => c.izquierda)), arriba: Math.min(...filas.map((c) => c.arriba)),
		derecha: Math.max(...filas.map((c) => c.derecha)), abajo: Math.max(...filas.map((c) => c.abajo)),
	};
	return { ancho, alto, hueco, bruto, filas, fila, restante: desplazamientoRestante(document.querySelector(evidencia) ?? document.body) };
}

/** Lo que ocupa el bloque del tutor, estimado con las mismas medidas relativas a la ventana que lo dibujan. */
function tamanoDelBloque({ ancho, alto }: Medida) {
	const personaje = Math.min(288, Math.max(160, alto * 0.3));
	return { ancho: personaje * 0.75 + 12 + Math.min(448, ancho * 0.55), alto: Math.max(personaje, 240) };
}

// Sin fila recomendada, la evidencia entera hace de fila: si no está a la vista, se desplaza la página hasta traer su principio arriba.
/** Con el tamaño medido del bloque cuando ya lo hay; la estimación solo vale para la primera posición. */
const colocacionDe = (m: Medida, medido: { ancho: number; alto: number } | null) => m.bruto ? colocarTutor({ ancho: m.ancho, alto: m.alto, hueco: m.bruto, fila: m.fila ?? m.bruto, filas: m.filas.length > 0 ? m.filas : undefined, bloque: medido ?? tamanoDelBloque(m), restante: m.restante }) : null;

/** Cuánto puede bajar aún la página (su contenedor con scroll, o la ventana): la que está en su final no llega a dejar el hito arriba. */
function desplazamientoRestante(desde: Element): number {
	for (let n = desde.parentElement; n; n = n.parentElement) {
		const o = getComputedStyle(n).overflowY;
		if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) return Math.max(0, n.scrollHeight - n.clientHeight - n.scrollTop);
	}
	return Math.max(0, document.documentElement.scrollHeight - window.innerHeight - window.scrollY);
}

/** Desplaza la página (su contenedor con scroll, o la ventana) `dy` píxeles. */
function desplazarPagina(desde: Element, dy: number) {
	for (let n = desde.parentElement; n; n = n.parentElement) {
		const o = getComputedStyle(n).overflowY;
		if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) { n.scrollTop += dy; return; }
	}
	window.scrollBy(0, dy);
}

function posicionDelTutor(m: Medida, medido: { ancho: number; alto: number } | null): CSSProperties {
	const c = colocacionDe(m, medido);
	if (!c) return { left: SEPARACION, bottom: SEPARACION, maxWidth: `calc(100vw - ${2 * SEPARACION}px)` };
	return { left: c.izquierda, top: c.arriba, maxWidth: `calc(100vw - ${c.izquierda + SEPARACION}px)` };
}

const BURBUJA = "rounded-2xl rounded-bl-sm border border-border bg-popover px-3.5 py-2 text-popover-foreground shadow-md";
const ENTRADA = "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200";

export function RecomendacionDelTutorVista(p: RecomendacionDelTutorVistaProps) {
	const { enMargen } = useContextoDelTutor();
	if (p.estado !== "vigente") return null;
	return enMargen ? <EnElMargen {...p} /> : <Spotlight {...p} />;
}

/**
 * En el margen de un cuaderno (decisión 09.5 y 12.6): el mismo contenido y las mismas píldoras que el spotlight, como una tarjeta
 * más del margen. Sin penumbra, personaje ni secuencia (aparece entera), sin diálogo ni foco propio: el foco no se mueve y se
 * llega a ella con la navegación de teclado de los controles del margen (`data-recorrido`). El anuncio es uno solo y educado:
 * una región `polite` que dice «El tutor tiene una recomendación» una vez montada la tarjeta; el resto se lee al llegar a ella.
 */
function EnElMargen({ visto, recomendado, pasos = [], propuesta = [], propuestaDe = "plan", ocupado = false, error, aplicar, hablar, masTarde, descartar }: RecomendacionDelTutorVistaProps) {
	const { ver } = useContextoDelTutor();
	// El anuncio llega después de montar: una región viva solo anuncia lo que cambia.
	const [anuncio, setAnuncio] = useState("");
	useEffect(() => { setAnuncio("El tutor tiene una recomendación"); }, []);
	const mensaje = "rounded-2xl rounded-bl-sm border border-border bg-popover px-3 py-1.5 text-popover-foreground";
	return (
		<section data-recomendacion-del-tutor-margen aria-label="Recomendación del tutor" className="flex flex-col items-start gap-1.5">
			<p role="status" aria-live="polite" data-anuncio className="sr-only">{anuncio}</p>
			<div className="flex items-center gap-1.5 font-sans text-xs uppercase tracking-[0.08em] text-muted-foreground">
				{/* eslint-disable-next-line @next/next/no-img-element -- render fijo y local, sin optimizador */}
				<img src={ASSETS_DEL_TUTOR.cara} alt="" aria-hidden="true" draggable={false} className="size-5 rounded-full" />
				<span>Tutor</span><span aria-hidden="true">·</span><span>Recomendación</span>
			</div>
			<p data-mensaje="visto" className={mensaje}>{conEvidencia(visto)}</p>
			<p data-mensaje="recomendado" className={mensaje}>{recomendado}</p>
			<ListaDePasos pasos={pasos} className={`${mensaje} list-decimal space-y-0.5 pl-7 text-sm`} />
			{propuesta.length > 0 && (
				<div data-mensaje="propuesta" className={`${mensaje} text-xs`}>
					<p className="font-medium text-muted-foreground">{ENCABEZADO_DE_LA_PROPUESTA[propuestaDe]}</p>
					<ul className="mt-1 list-disc space-y-0.5 pl-4">{propuesta.map((linea, i) => <li key={i}>{linea}</li>)}</ul>
				</div>
			)}
			{error && <p role="alert" className={`${mensaje} text-xs text-destructive`}>{error}</p>}
			<div role="group" aria-label="Qué hacer con la recomendación" className="mt-0.5 flex flex-wrap items-center gap-1">
				{aplicar && <Button size="xs" className="rounded-full" data-recorrido data-accion="aplicar" aria-busy={ocupado} disabled={ocupado} onClick={() => void aplicar()}>{propuestaDe === "capacidad" ? "Aceptar" : "Aplicar"}</Button>}
				<Button variant={aplicar ? "outline" : "default"} size="xs" className="rounded-full" data-recorrido data-accion="hablar" aria-busy={ocupado} disabled={!hablar} onClick={() => void hablar?.()}>Hablarlo</Button>
				{ver && <Button variant="outline" size="xs" className="max-w-40 rounded-full" data-recorrido data-accion="ver" aria-label={`Ver ${ver.objeto}`} onClick={ver.ir}><span className="truncate">Ver {ver.objeto}</span></Button>}
				<Button variant="outline" size="xs" className="rounded-full" data-recorrido data-accion="mas-tarde" disabled={!masTarde} onClick={() => void masTarde?.()}>Más tarde</Button>
				<Button variant="ghost" size="xs" className="rounded-full text-muted-foreground" data-recorrido data-accion="descartar" disabled={!descartar} onClick={() => void descartar?.()}>Descartar</Button>
			</div>
		</section>
	);
}

function Spotlight({ ancla, elementos: elementosDelPlan, visto, recomendado, pasos = [], propuesta = [], propuestaDe = "plan", ocupado = false, error, aplicar, hablar, masTarde, descartar }: RecomendacionDelTutorVistaProps) {
	const { enLinea, ver, reabierta = false } = useContextoDelTutor();
	const evidencia = selectorDeEvidencia(ancla, enLinea);
	// Fuera de la página del ancla no hay fila que no tapar.
	const elementos = useMemo(() => (enLinea ? [] : elementosDelPlan), [enLinea, elementosDelPlan]);
	const clave = elementos.join(" ");
	const idDescripcion = useId();
	const idMascara = `penumbra-${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
	// Reabierta o con movimiento reducido: sin secuencia (la entrada animada es solo la primera vez).
	const [sinMovimiento] = useState(() => reabierta || window.matchMedia(MOVIMIENTO_REDUCIDO).matches);
	// 0: escribe el primer mensaje · 1: primero + escribe · 2: los dos · 3: con las píldoras.
	const [paso, setPaso] = useState<0 | 1 | 2 | 3>(sinMovimiento ? 3 : 0);
	const [medida, setMedida] = useState(() => medir(evidencia, elementos));
	// El tamaño real del bloque (personaje, mensajes y píldoras): crece con la secuencia y nunca se encoge, para que no se mueva de un lado a otro.
	const [bloque, setBloque] = useState<{ ancho: number; alto: number } | null>(null);
	const observadorDelBloque = useRef<ResizeObserver | null>(null);
	const marcoRef = useCallback((nodo: HTMLElement | null) => {
		observadorDelBloque.current?.disconnect();
		observadorDelBloque.current = null;
		if (!nodo) return;
		const medirBloque = () => {
			const caja = nodo.getBoundingClientRect();
			if (caja.width <= 0 || caja.height <= 0) return;
			setBloque((previo) => previo && previo.ancho >= caja.width && previo.alto >= caja.height ? previo : { ancho: Math.max(previo?.ancho ?? 0, caja.width), alto: Math.max(previo?.alto ?? 0, caja.height) });
		};
		medirBloque();
		observadorDelBloque.current = new ResizeObserver(medirBloque);
		observadorDelBloque.current.observe(nodo);
	}, []);
	const bocadilloRef = useRef<HTMLDivElement>(null);
	const principalRef = useRef<HTMLButtonElement>(null);
	// Con las píldoras ya a la vista, el foco inicial es la principal; si no, el bocadillo (y luego la principal).
	const [focoInicial] = useState(() => (sinMovimiento ? principalRef : bocadilloRef));

	// El hueco sigue a la ventana y a la propia evidencia (carga tardía, cambios de alto).
	useLayoutEffect(() => {
		const alRedimensionar = () => setMedida(medir(evidencia, elementos));
		window.addEventListener("resize", alRedimensionar);
		const observador = new ResizeObserver(alRedimensionar);
		document.querySelectorAll(evidencia).forEach((e) => observador.observe(e));
		// La fila recomendada y el bloque a la vez: si hace falta, se desplaza la página y se vuelve a medir.
		const dy = enLinea ? 0 : colocacionDe(medir(evidencia, elementos), bloque)?.desplazar ?? 0;
		if (dy) {
			const fila = elementos[0] ? document.querySelector(`[data-elemento-id="${elementos[0]}"]`) : null;
			desplazarPagina(fila ?? document.querySelector(evidencia) ?? document.body, dy);
			setMedida(medir(evidencia, elementos));
		}
		return () => { window.removeEventListener("resize", alRedimensionar); observador.disconnect(); };
	}, [evidencia, clave, enLinea, bloque]); // eslint-disable-line react-hooks/exhaustive-deps -- `clave` identifica a `elementos`

	// Si se activa el movimiento reducido con el diálogo abierto, la secuencia termina en el acto.
	useEffect(() => {
		const consulta = window.matchMedia(MOVIMIENTO_REDUCIDO);
		const alCambiar = () => { if (consulta.matches) setPaso(3); };
		consulta.addEventListener("change", alCambiar);
		return () => consulta.removeEventListener("change", alCambiar);
	}, []);

	useEffect(() => {
		if (paso === 3) return;
		const espera = paso === 0 ? PAUSAS_DEL_TUTOR_MS.primero : paso === 1 ? PAUSAS_DEL_TUTOR_MS.segundo : PAUSAS_DEL_TUTOR_MS.acciones;
		const temporizador = setTimeout(() => setPaso((paso + 1) as 1 | 2 | 3), espera);
		return () => clearTimeout(temporizador);
	}, [paso]);

	// Al aparecer las píldoras, el foco pasa a la principal.
	useEffect(() => { if (paso === 3) principalRef.current?.focus(); }, [paso]);

	const saltar = (e: object) => { if (!("key" in e && e.key === "Escape")) setPaso(3); };
	const alPulsarUnaAccion = (e: KeyboardEvent<HTMLDivElement>) => {
		if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Enter") return;
		const botones = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
		const actual = botones.findIndex((b) => b === (e.target as Element).closest("button"));
		if (actual < 0) return;
		e.preventDefault();
		if (e.key === "Enter") botones[actual]!.click();
		else botones[Math.max(0, Math.min(botones.length - 1, actual + (e.key === "ArrowRight" ? 1 : -1)))]!.focus();
	};

	const { ancho, alto, hueco, filas } = medida;
	// Si el bloque no cabe en lo que queda de ventana, los mensajes se desplazan por dentro y las píldoras quedan enteras al pie.
	const altoMaximo = colocacionDe(medida, bloque)?.altoMaximo;
	const mensajesRef = useRef<HTMLDivElement>(null);
	const alTeclear = (e: KeyboardEvent<HTMLDivElement>) => {
		saltar(e);
		const paso = e.key === "ArrowDown" ? 40 : e.key === "ArrowUp" ? -40 : e.key === "PageDown" ? 200 : e.key === "PageUp" ? -200 : 0;
		if (paso !== 0 && mensajesRef.current) { e.preventDefault(); mensajesRef.current.scrollBy({ top: paso }); }
	};
	return (
		<HostDialog
			open
			// Esc y clic en la penumbra: «Más tarde». La decisión responde de forma asíncrona; el diálogo lo retira quien lo monta.
			onClose={() => { void masTarde?.(); return "pending"; }}
			initialFocusRef={focoInicial}
			aria-label="Recomendación del tutor"
			aria-describedby={idDescripcion}
			frame={<div ref={marcoRef} data-testid="recomendacion-del-tutor" className="fixed flex items-start gap-3" style={{ ...posicionDelTutor(medida, bloque), fontSize: "clamp(0.875rem, 0.6rem + 0.7vw, 1.0625rem)" }} />}
			backdropProps={{ className: "fixed inset-0", "data-testid": "penumbra-del-tutor" }}
		>
			{/* La penumbra es `fixed`: personaje y bocadillo son `relative` y van después, para pintarse por encima y no oscurecerse. */}
			{/* El texto completo, una sola vez, para el lector de pantalla (descripción del diálogo). */}
			<p id={idDescripcion} className="sr-only">El tutor: {visto} {recomendado}{pasos.slice(0, PASOS_VISIBLES).map((texto, i) => ` ${i + 1}. ${texto.replace(/\.?$/, ".")}`).join("")}{propuesta.length > 0 && ` ${ENCABEZADO_DE_LA_PROPUESTA[propuestaDe]}: ${propuesta.join(". ")}.`}</p>
			<svg aria-hidden="true" data-penumbra className="pointer-events-none fixed inset-0 size-full motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500">
				<defs>
					<mask id={idMascara}>
						<rect width={ancho} height={alto} fill="white" />
						{hueco && <rect x={hueco.izquierda - MARGEN_DEL_HUECO} y={hueco.arriba - MARGEN_DEL_HUECO} width={hueco.derecha - hueco.izquierda + 2 * MARGEN_DEL_HUECO} height={hueco.abajo - hueco.arriba + 2 * MARGEN_DEL_HUECO} rx={14} fill="black" />}
					</mask>
				</defs>
				<rect width={ancho} height={alto} className="fill-black/65" mask={`url(#${idMascara})`} />
				{filas.map((fila, i) => <rect key={i} data-fila x={fila.izquierda - 4} y={fila.arriba - 4} width={fila.derecha - fila.izquierda + 8} height={fila.abajo - fila.arriba + 8} rx={10} fill="none" strokeWidth={3} className="stroke-warning" />)}
				{hueco && <rect data-hueco x={hueco.izquierda - MARGEN_DEL_HUECO} y={hueco.arriba - MARGEN_DEL_HUECO} width={hueco.derecha - hueco.izquierda + 2 * MARGEN_DEL_HUECO} height={hueco.abajo - hueco.arriba + 2 * MARGEN_DEL_HUECO} rx={14} fill="none" strokeWidth={2} className="stroke-warning/70" />}
			</svg>
			<PersonajeDelTutor clave={`${ancla}|${clave}|${visto}`} animado={!sinMovimiento} entrada={ENTRADA} />
			<div
				ref={bocadilloRef} role="group" aria-label="El tutor" tabIndex={-1}
				onKeyDown={alTeclear} onClick={saltar} style={altoMaximo === undefined ? undefined : { maxHeight: altoMaximo }}
				className="relative flex min-w-0 max-w-[min(28rem,55vw)] flex-col items-start gap-1.5 outline-none"
			>
				<div ref={mensajesRef} data-mensajes className="flex min-h-0 w-full flex-col items-start gap-1.5 overflow-y-auto [scrollbar-width:thin]">
				{paso < 2 && (
					<div aria-hidden="true" data-escribiendo className={`flex gap-1 py-3 ${BURBUJA} ${ENTRADA}`}>
						{[0, 150, 300].map((retraso) => <i key={retraso} className="size-1.5 rounded-full bg-muted-foreground motion-safe:animate-bounce" style={{ animationDelay: `${retraso}ms` }} />)}
					</div>
				)}
				{paso >= 1 && <p data-mensaje="visto" className={`${BURBUJA} ${ENTRADA}`}>{conEvidencia(visto)}</p>}
				{paso >= 2 && <p data-mensaje="recomendado" className={`${BURBUJA} ${ENTRADA}`}>{recomendado}</p>}
				{paso >= 2 && <ListaDePasos pasos={pasos} className={`${BURBUJA} list-decimal space-y-0.5 pl-8 text-sm ${ENTRADA}`} />}
				{paso >= 2 && propuesta.length > 0 && (
					<div data-mensaje="propuesta" className={`${BURBUJA} text-sm ${ENTRADA}`}>
						<p className="text-xs font-medium text-muted-foreground">{ENCABEZADO_DE_LA_PROPUESTA[propuestaDe]}</p>
						<ul className="mt-1 list-disc space-y-0.5 pl-4">{propuesta.map((linea, i) => <li key={i}>{linea}</li>)}</ul>
					</div>
				)}
				{error && <p role="alert" className={`${BURBUJA} text-xs text-destructive`}>{error}</p>}
				</div>
				{paso === 3 && (
					<div role="group" aria-label="Qué hacer con la recomendación" onKeyDown={alPulsarUnaAccion} className={`mt-1 flex shrink-0 items-center gap-1 rounded-full border border-border bg-popover p-1 shadow-md ${ENTRADA}`}>
						{aplicar && <Button ref={principalRef} size="sm" className="rounded-full" data-accion="aplicar" aria-busy={ocupado} disabled={ocupado} onClick={() => void aplicar()}>{propuestaDe === "capacidad" ? "Aceptar" : "Aplicar"}</Button>}
						<Button ref={aplicar ? undefined : principalRef} variant={aplicar ? "outline" : "default"} size="sm" className="rounded-full" data-accion="hablar" aria-busy={ocupado} disabled={!hablar} onClick={() => void hablar?.()}>Hablarlo</Button>
						{ver && <Button variant="outline" size="sm" className="max-w-56 rounded-full" data-accion="ver" aria-label={`Ver ${ver.objeto}`} onClick={ver.ir}><span className="truncate">Ver {ver.objeto}</span></Button>}
						<Button variant="outline" size="sm" className="rounded-full" data-accion="mas-tarde" disabled={!masTarde} onClick={() => void masTarde?.()}>Más tarde</Button>
						<Button variant="ghost" size="sm" className="rounded-full text-muted-foreground" data-accion="descartar" disabled={!descartar} onClick={() => void descartar?.()}>Descartar</Button>
					</div>
				)}
			</div>
		</HostDialog>
	);
}
