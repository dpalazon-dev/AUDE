"use client";
/**
 * Las piezas visibles del tutorial: el foco sobre el elemento, el globo con su flecha, las tarjetas centradas, la
 * recuperación y la píldora de pausa. Son de presentación pura: `tutorial.tsx` decide cuál y con qué texto.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { colocar, type Colocacion, type Lado } from "./colocar";
import type { PasoTutorial } from "./pasos";

const MARGEN_FOCO = 6;

/** El foco: un hueco con borde sobre el elemento. El resto se atenúa sin bloquear el clic (el usuario actúa sobre el elemento). */
export function Foco({ rect, dim, children }: { rect: DOMRect; dim: boolean; children?: React.ReactNode }) {
	const caja: React.CSSProperties = {
		left: rect.left - MARGEN_FOCO, top: rect.top - MARGEN_FOCO,
		width: rect.width + MARGEN_FOCO * 2, height: rect.height + MARGEN_FOCO * 2,
	};
	return (
		<>
			{dim && <div data-tutorial-dim="" aria-hidden className="pointer-events-none fixed z-40 rounded-xl shadow-[0_0_0_100vmax_rgb(0_0_0/0.5)] dark:shadow-[0_0_0_100vmax_rgb(0_0_0/0.62)]" style={caja} />}
			<div data-tutorial-anillo="" aria-hidden className="pointer-events-none fixed z-[190] rounded-xl shadow-[0_0_0_2px_var(--primary),0_0_0_6px_color-mix(in_oklab,var(--primary)_22%,transparent)]" style={caja} />
			{children}
		</>
	);
}

export interface ComunGlobo { contador: string | null; confirmando: boolean; descartar(): void; seguir(): void; pedirSalir(): void }

/** Los controles de un paso del recorrido «Conoce la app». */
export interface DatosRecorrido {
	anterior?(): void;
	siguiente(): void;
	etiquetaSiguiente: string;
	/** Salta todo el bloque, no solo este paso. */
	saltar(): void;
	/** Quien estudia se fue a otra pantalla: lleva de vuelta a la de este paso. */
	irAqui?(): void;
}

/** La línea de arriba de un paso del recorrido: dónde va y, siempre a mano, «Salir». */
function CabeceraRecorrido({ contador, pedirSalir }: { contador: string | null; pedirSalir(): void }) {
	return (
		<div className="mb-1 flex items-center justify-between gap-2">
			<p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{contador}</p>
			<Button type="button" variant="ghost" size="xs" onClick={pedirSalir} className="-mr-2 text-muted-foreground">Salir</Button>
		</div>
	);
}

/** Los botones de un paso del recorrido: «Anterior» y «Siguiente», y «Saltar el recorrido» para todo el bloque. */
function PieRecorrido({ recorrido, siguienteRef }: { recorrido: DatosRecorrido; siguienteRef?: React.Ref<HTMLButtonElement> }) {
	return (
		<>
			{recorrido.irAqui && (
				<p className="mt-2 text-xs text-muted-foreground">
					Estás en otra pantalla.{" "}
					<button type="button" onClick={recorrido.irAqui} className="rounded-sm underline underline-offset-2 hover:text-foreground">Volver a esta sección</button>
				</p>
			)}
			<div className="mt-3 flex flex-wrap items-center justify-between gap-2">
				<Button type="button" variant="ghost" size="xs" onClick={recorrido.saltar} className="-ml-2 text-muted-foreground">Saltar el recorrido</Button>
				<div className="flex items-center gap-1.5">
					{recorrido.anterior && <Button type="button" variant="outline" size="xs" onClick={recorrido.anterior}>Anterior</Button>}
					<Button ref={siguienteRef} type="button" size="xs" onClick={recorrido.siguiente}>{recorrido.etiquetaSiguiente}</Button>
				</div>
			</div>
		</>
	);
}

const FLECHA: Record<Lado, string> = {
	bottom: "-top-[6px] border-0 border-l border-t",
	top: "-bottom-[6px] border-0 border-r border-b",
	right: "-left-[6px] border-0 border-l border-b",
	left: "-right-[6px] border-0 border-r border-t",
};

/** El globo junto al elemento. Sin `ancla`, va en la esquina de la ventana. */
export function Globo({ ancla, lado, titulo, texto, contador, confirmando, descartar, seguir, pedirSalir, opcional, alOmitir, hecho, recorrido }: ComunGlobo & {
	def?: PasoTutorial; ancla: DOMRect | null; lado?: Lado; titulo: string; texto: string; opcional?: boolean; alOmitir?(): void; hecho?: boolean; recorrido?: DatosRecorrido;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const [tam, setTam] = useState({ width: 320, height: 150 });
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		const medir = () => setTam(t => (t.width === el.offsetWidth && t.height === el.offsetHeight ? t : { width: el.offsetWidth, height: el.offsetHeight }));
		medir();
		const obs = new ResizeObserver(medir);
		obs.observe(el);
		return () => obs.disconnect();
	}, []);
	const ventana = { width: window.innerWidth, height: window.innerHeight };
	const pos: Colocacion = ancla
		? colocar(ancla, tam, ventana, lado ?? "bottom")
		: { left: ventana.width - tam.width - 16, top: ventana.height - tam.height - 16, lado: "top", flecha: 0, esquina: true };
	return (
		<div
			ref={ref} role="region" aria-label="Tutorial" data-tutorial-globo="" data-lado={pos.lado}
			className="pointer-events-auto fixed z-[200] w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-popover p-4 font-prose text-popover-foreground shadow-xl"
			style={{ left: pos.left, top: pos.top }}
		>
			{!pos.esquina && (
				<span aria-hidden className={cn("absolute size-3 rotate-45 border-border bg-popover", FLECHA[pos.lado])}
					style={pos.lado === "top" || pos.lado === "bottom" ? { left: pos.flecha - 6 } : { top: pos.flecha - 6 }} />
			)}
			{confirmando ? <Salir descartar={descartar} seguir={seguir} /> : (
				<>
					{recorrido ? <CabeceraRecorrido contador={contador} pedirSalir={pedirSalir} />
						: contador && <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{contador}</p>}
					<h2 className="flex items-center gap-1.5 font-title text-base font-semibold leading-snug">{hecho && <CheckIcon aria-hidden className="size-4" />}{titulo}</h2>
					<p className="mt-1 text-sm leading-relaxed text-muted-foreground">{texto}</p>
					{recorrido && <PieRecorrido recorrido={recorrido} />}
					{!hecho && !recorrido && (
						<div className="mt-3 flex items-center justify-between gap-2">
							<Button type="button" variant="ghost" size="xs" onClick={alOmitir ?? undefined} disabled={!alOmitir} className={cn("-ml-2 text-muted-foreground", !alOmitir && "invisible")}>{opcional ? "Más tarde" : "Saltar este paso"}</Button>
							<Button type="button" variant="ghost" size="xs" onClick={pedirSalir} className="text-muted-foreground">Salir</Button>
						</div>
					)}
				</>
			)}
		</div>
	);
}
export function Salir({ descartar, seguir }: { descartar(): void; seguir(): void }) {
	const ref = useRef<HTMLButtonElement>(null);
	useEffect(() => ref.current?.focus(), []);
	return (
		<>
			<h2 className="font-title text-base font-semibold leading-snug">¿Salir del tutorial?</h2>
			<p className="mt-1 text-sm leading-relaxed text-muted-foreground">Puedes repetirlo cuando quieras en Ajustes → General → «Repetir el tutorial».</p>
			<div className="mt-3 flex justify-end gap-2">
				<Button type="button" variant="outline" size="sm" onClick={descartar}>Salir</Button>
				<Button ref={ref} type="button" size="sm" onClick={seguir}>Seguir con el tutorial</Button>
			</div>
		</>
	);
}

/** Tarjeta centrada (bienvenida, cierre, pasos sin ancla): atenúa la ventana y toma el foco. */
export function TarjetaCentral({ def, texto, contador, confirmando, descartar, seguir, pedirSalir, alPrincipal, alSecundario, etiquetaSecundario, recorrido }: ComunGlobo & {
	def: PasoTutorial; texto?: string; alPrincipal(): void; alSecundario?(): void; etiquetaSecundario?: string; recorrido?: DatosRecorrido;
}) {
	const principal = useRef<HTMLButtonElement>(null);
	useEffect(() => { if (!confirmando) principal.current?.focus(); }, [confirmando, def.id]);
	return (
		<div className="pointer-events-auto fixed inset-0 z-[200] grid place-items-center bg-black/50 p-4 dark:bg-black/60">
			<div role="dialog" aria-modal="true" aria-labelledby="tutorial-titulo" data-tutorial-tarjeta="" className="w-full max-w-md rounded-2xl border border-border bg-popover p-6 font-prose text-popover-foreground shadow-2xl">
				{confirmando ? <Salir descartar={descartar} seguir={seguir} /> : (
					<>
						{recorrido ? <CabeceraRecorrido contador={contador} pedirSalir={pedirSalir} />
							: contador && <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{contador}</p>}
						<h2 id="tutorial-titulo" className="font-title text-xl font-semibold leading-snug">{def.titulo}</h2>
						<p className="mt-2 text-base leading-relaxed text-muted-foreground">{texto ?? def.texto}</p>
						{def.id === "bienvenida" && <p className="mt-3 text-sm text-muted-foreground">Si prefieres dejarlo, puedes verlo después en Ajustes → General.</p>}
						{recorrido ? <PieRecorrido recorrido={recorrido} siguienteRef={principal} /> : (
							<div className="mt-5 flex flex-wrap justify-end gap-2">
								{alSecundario && <Button type="button" variant="ghost" onClick={alSecundario}>{etiquetaSecundario}</Button>}
								<Button ref={principal} type="button" onClick={alPrincipal}>{def.boton ?? "Entendido"}</Button>
							</div>
						)}
					</>
				)}
			</div>
		</div>
	);
}

/** El ancla no aparece: no se rompe nada, se ofrece reintentar o saltar el paso. */
export function Recuperar({ contador, confirmando, descartar, seguir, reintentar, saltar }: ComunGlobo & { reintentar(): void; saltar(): void }) {
	return (
		<div role="region" aria-label="Tutorial" data-tutorial-recuperar="" className="pointer-events-auto fixed bottom-4 right-4 z-[200] w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-popover p-4 font-prose text-popover-foreground shadow-xl">
			{confirmando ? <Salir descartar={descartar} seguir={seguir} /> : (
				<>
					{contador && <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{contador}</p>}
					<h2 className="font-title text-base font-semibold leading-snug">No encuentro lo que toca</h2>
					<p className="mt-1 text-sm leading-relaxed text-muted-foreground">Puede que esta pantalla sea distinta de lo esperado. Reintenta o sigue con el siguiente paso.</p>
					<div className="mt-3 flex justify-end gap-2">
						<Button type="button" variant="ghost" size="sm" onClick={saltar}>Saltar este paso</Button>
						<Button type="button" size="sm" onClick={reintentar}>Reintentar</Button>
					</div>
				</>
			)}
		</div>
	);
}

/** El usuario se fue a otra parte: el tutorial espera y ofrece volver. */
export function Pildora({ seguir, salir }: { seguir(): void; salir(): void }) {
	return (
		<div role="region" aria-label="Tutorial en pausa" data-tutorial-pausa="" className="pointer-events-auto fixed bottom-4 right-4 z-[200] flex max-w-[calc(100vw-2rem)] items-center gap-1 rounded-full border border-border bg-popover py-1.5 pl-4 pr-2 font-prose text-sm text-popover-foreground shadow-lg">
			<span className="mr-1 text-muted-foreground">Tutorial en pausa</span>
			<Button type="button" size="xs" onClick={seguir}>Seguir con el tutorial</Button>
			<Button type="button" size="xs" variant="ghost" onClick={salir} aria-label="Salir del tutorial">Salir</Button>
		</div>
	);
}
