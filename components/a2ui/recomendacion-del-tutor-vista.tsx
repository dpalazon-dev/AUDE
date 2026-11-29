"use client";

/**
 * La vista de `RecomendacionDelTutor` (spec «Recomendaciones del tutor», ticket 18, decisiones 08, 09 y 12): el spotlight
 * sobre la evidencia. Mientras la recomendación está vigente es un diálogo modal (`HostDialog`: resto inerte, Esc y clic en la
 * penumbra = «Más tarde», foco de vuelta a su origen, sin Tab nativo) con cuatro piezas:
 *
 * - La penumbra: toda la ventana oscurecida salvo la evidencia de la página del ancla (`[data-evidencia-del-tutor="<ancla>"]`),
 *   que queda visible y con un contorno del color con que se resalta en el texto.
 * - El tutor, una imagen fija (render provisional del modelo de Blender, ticket 10), junto a la evidencia.
 * - Los mensajes en secuencia, estilo chat: «escribiendo», lo visto (con la evidencia entre «» resaltada) y lo recomendado.
 * - Las píldoras: Hablarlo (principal), Más tarde y Descartar. Se navega entre ellas con ← y →, sin Tab.
 *
 * El foco va al bocadillo y, cuando aparecen las píldoras, a la principal. Cualquier tecla o clic en el bocadillo salta la
 * secuencia. El lector de pantalla recibe el texto completo una sola vez (la descripción del diálogo); el «escribiendo» queda
 * oculto. Con movimiento reducido no hay secuencia ni transiciones: todo aparece de golpe y el foco va a la principal.
 * Tamaños relativos a la ventana (`clamp` sobre `vw`/`vh`), nunca por debajo de 12 px. Vista pura: la implementación del
 * catálogo conecta las funciones; quien la monta decide cuándo (una sola entrada por recomendación).
 */

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { HostDialog } from "@/components/host-dialog";
import { Button } from "@/components/ui/button";

export interface RecomendacionDelTutorVistaProps {
	estado: "vigente" | "aceptada" | "descartada" | "caducada";
	ancla: string;
	titulo: string;
	visto: string;
	recomendado: string;
	ocupado?: boolean;
	error?: string;
	hablar?: () => unknown;
	masTarde?: () => unknown;
	descartar?: () => unknown;
}

/** Cuánto «escribe» el tutor antes de cada mensaje y la pausa antes de las píldoras. */
export const PAUSAS_DEL_TUTOR_MS = { primero: 900, segundo: 1300, acciones: 700 } as const;

const MOVIMIENTO_REDUCIDO = "(prefers-reduced-motion: reduce)";

/** La evidencia que el texto cita va entre «»: se resalta (con peso y fondo, no solo color). */
function conEvidencia(texto: string) {
	return texto.split(/(«[^»]*»)/).filter(Boolean).map((trozo, i) => trozo.startsWith("«")
		? <mark key={i} data-evidencia className="rounded-sm bg-warning/25 px-1 font-semibold text-foreground">{trozo}</mark>
		: trozo);
}

interface Medida { ancho: number; alto: number; hueco: { izquierda: number; arriba: number; derecha: number; abajo: number } | null }

/** La evidencia de la página del ancla: la unión de sus cajas, recortada a la ventana. */
function medir(ancla: string): Medida {
	const ancho = window.innerWidth, alto = window.innerHeight;
	const cajas = Array.from(document.querySelectorAll<HTMLElement>(`[data-evidencia-del-tutor="${ancla}"]`))
		.map((e) => e.getBoundingClientRect()).filter((c) => c.width > 0 && c.height > 0);
	if (cajas.length === 0) return { ancho, alto, hueco: null };
	return {
		ancho, alto,
		hueco: {
			izquierda: Math.max(0, Math.min(...cajas.map((c) => c.left))), arriba: Math.max(0, Math.min(...cajas.map((c) => c.top))),
			derecha: Math.min(ancho, Math.max(...cajas.map((c) => c.right))), abajo: Math.min(alto, Math.max(...cajas.map((c) => c.bottom))),
		},
	};
}

const MARGEN_DEL_HUECO = 12;
const SEPARACION = 16;

/** Dónde va el tutor con su bocadillo: bajo la evidencia, alineado con ella; si no cabe debajo, pegado al borde inferior. */
function posicionDelTutor({ alto, hueco }: Medida): CSSProperties {
	if (!hueco) return { left: SEPARACION, bottom: SEPARACION, maxWidth: `calc(100vw - ${2 * SEPARACION}px)` };
	const izquierda = Math.max(SEPARACION, hueco.izquierda - MARGEN_DEL_HUECO);
	const base = { left: izquierda, maxWidth: `calc(100vw - ${izquierda + SEPARACION}px)` };
	const debajo = hueco.abajo + MARGEN_DEL_HUECO + SEPARACION;
	return debajo + alto * 0.4 <= alto ? { ...base, top: debajo } : { ...base, bottom: SEPARACION };
}

const BURBUJA = "rounded-2xl rounded-bl-sm border border-border bg-popover px-3.5 py-2 text-popover-foreground shadow-md";
const ENTRADA = "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200";

export function RecomendacionDelTutorVista(p: RecomendacionDelTutorVistaProps) {
	return p.estado === "vigente" ? <Spotlight {...p} /> : null;
}

function Spotlight({ ancla, visto, recomendado, ocupado = false, error, hablar, masTarde, descartar }: RecomendacionDelTutorVistaProps) {
	const idDescripcion = useId();
	const idMascara = `penumbra-${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
	const [sinMovimiento] = useState(() => window.matchMedia(MOVIMIENTO_REDUCIDO).matches);
	// 0: escribe el primer mensaje · 1: primero + escribe · 2: los dos · 3: con las píldoras.
	const [paso, setPaso] = useState<0 | 1 | 2 | 3>(sinMovimiento ? 3 : 0);
	const [medida, setMedida] = useState(() => medir(ancla));
	const bocadilloRef = useRef<HTMLDivElement>(null);
	const principalRef = useRef<HTMLButtonElement>(null);
	// Con las píldoras ya a la vista, el foco inicial es la principal; si no, el bocadillo (y luego la principal).
	const [focoInicial] = useState(() => (sinMovimiento ? principalRef : bocadilloRef));

	// El hueco sigue a la ventana y a la propia evidencia (carga tardía, cambios de alto).
	useLayoutEffect(() => {
		const alRedimensionar = () => setMedida(medir(ancla));
		window.addEventListener("resize", alRedimensionar);
		const observador = new ResizeObserver(alRedimensionar);
		document.querySelectorAll(`[data-evidencia-del-tutor="${ancla}"]`).forEach((e) => observador.observe(e));
		return () => { window.removeEventListener("resize", alRedimensionar); observador.disconnect(); };
	}, [ancla]);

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

	const { ancho, alto, hueco } = medida;
	return (
		<HostDialog
			open
			// Esc y clic en la penumbra: «Más tarde». La decisión responde de forma asíncrona; el diálogo lo retira quien lo monta.
			onClose={() => { void masTarde?.(); return "pending"; }}
			initialFocusRef={focoInicial}
			aria-label="Recomendación del tutor"
			aria-describedby={idDescripcion}
			frame={<div data-testid="recomendacion-del-tutor" className="fixed flex items-start gap-3" style={{ ...posicionDelTutor(medida), fontSize: "clamp(0.875rem, 0.6rem + 0.7vw, 1.0625rem)" }} />}
			backdropProps={{ className: "fixed inset-0", "data-testid": "penumbra-del-tutor" }}
		>
			{/* El texto completo, una sola vez, para el lector de pantalla (descripción del diálogo). */}
			<p id={idDescripcion} className="sr-only">El tutor: {visto} {recomendado}</p>
			<svg aria-hidden="true" data-penumbra className="pointer-events-none fixed inset-0 size-full motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500">
				<defs>
					<mask id={idMascara}>
						<rect width={ancho} height={alto} fill="white" />
						{hueco && <rect x={hueco.izquierda - MARGEN_DEL_HUECO} y={hueco.arriba - MARGEN_DEL_HUECO} width={hueco.derecha - hueco.izquierda + 2 * MARGEN_DEL_HUECO} height={hueco.abajo - hueco.arriba + 2 * MARGEN_DEL_HUECO} rx={14} fill="black" />}
					</mask>
				</defs>
				<rect width={ancho} height={alto} className="fill-black/65" mask={`url(#${idMascara})`} />
				{hueco && <rect data-hueco x={hueco.izquierda - MARGEN_DEL_HUECO} y={hueco.arriba - MARGEN_DEL_HUECO} width={hueco.derecha - hueco.izquierda + 2 * MARGEN_DEL_HUECO} height={hueco.abajo - hueco.arriba + 2 * MARGEN_DEL_HUECO} rx={14} fill="none" strokeWidth={2} className="stroke-warning/70" />}
			</svg>
			{/* eslint-disable-next-line @next/next/no-img-element -- render fijo y local, sin optimizador */}
			<img src="/tutor/profesor-cuerpo.png" alt="" aria-hidden="true" draggable={false} className={`pointer-events-none h-[clamp(10rem,30vh,18rem)] w-auto shrink-0 select-none drop-shadow-lg ${ENTRADA}`} />
			<div
				ref={bocadilloRef} role="group" aria-label="El tutor" tabIndex={-1}
				onKeyDown={saltar} onClick={saltar}
				className="flex min-w-0 max-w-[min(28rem,55vw)] flex-col items-start gap-1.5 outline-none"
			>
				{paso < 2 && (
					<div aria-hidden="true" data-escribiendo className={`flex gap-1 py-3 ${BURBUJA} ${ENTRADA}`}>
						{[0, 150, 300].map((retraso) => <i key={retraso} className="size-1.5 rounded-full bg-muted-foreground motion-safe:animate-bounce" style={{ animationDelay: `${retraso}ms` }} />)}
					</div>
				)}
				{paso >= 1 && <p data-mensaje="visto" className={`${BURBUJA} ${ENTRADA}`}>{conEvidencia(visto)}</p>}
				{paso >= 2 && <p data-mensaje="recomendado" className={`${BURBUJA} ${ENTRADA}`}>{recomendado}</p>}
				{error && <p role="alert" className={`${BURBUJA} text-xs text-destructive`}>{error}</p>}
				{paso === 3 && (
					<div role="group" aria-label="Qué hacer con la recomendación" onKeyDown={alPulsarUnaAccion} className={`mt-1 flex items-center gap-1 rounded-full border border-border bg-popover p-1 shadow-md ${ENTRADA}`}>
						<Button ref={principalRef} size="sm" className="rounded-full" data-accion="hablar" aria-busy={ocupado} disabled={!hablar} onClick={() => void hablar?.()}>Hablarlo</Button>
						<Button variant="outline" size="sm" className="rounded-full" data-accion="mas-tarde" disabled={!masTarde} onClick={() => void masTarde?.()}>Más tarde</Button>
						<Button variant="ghost" size="sm" className="rounded-full text-muted-foreground" data-accion="descartar" disabled={!descartar} onClick={() => void descartar?.()}>Descartar</Button>
					</div>
				)}
			</div>
		</HostDialog>
	);
}
