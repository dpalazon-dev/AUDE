"use client";

/**
 * La página de planes (`/planes`): todos los planes vivos del espacio activo (propuestos y activos) con su avance real
 * (`hechos/total`), cada uno enlazado a su página, y las unidades que no están en ningún plan. «Nuevo plan» crea uno
 * con su objetivo, igual que lo hacía el «+» de la barra lateral, y la estrella lo marca como favorito (la barra
 * lateral lista los favoritos, `favoritos.ts`).
 *
 * `PlanesEstudio` es pura (datos dentro, marcado fuera); `PaginaPlanes` la conecta con Estudio y el router.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { GraduationCapIcon, PlusIcon, StarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useServerEvent, useServerResync } from "@/components/server-events";
import { useOptionalInteractionLayers } from "@/components/interaction-layers";
import { cn } from "@/lib/utils";
import { esFavorito, useFavoritos, type Favorito } from "./favoritos";
import { llamarEstudio } from "./llamar";
import { BandaSuperior, BarraProgreso, CabeceraPagina, MARCO_LISTA, Vacio } from "./marco";
import { rutaPlan } from "./plan";
import { RUTA_PLANES } from "./planes";
import type { LecturaPlanes } from "./tipos";

export { RUTA_PLANES };

export interface AccionesPlanes {
	navegar(ruta: string): void;
	/** Crea un plan en el espacio activo con su objetivo y lo abre. */
	crearPlan(objetivo: string): void;
	alternarFavorito(favorito: Favorito): void;
}

export function PlanesEstudio({ planes, favoritos = [], error, acciones }: {
	/** null mientras carga o si Estudio no responde. */
	planes: LecturaPlanes | null;
	favoritos?: readonly Favorito[];
	error?: string | null;
	acciones: AccionesPlanes;
}) {
	const [creando, setCreando] = useState(false);
	return (
		<div className={`${MARCO_LISTA} font-prose`} data-testid="planes-pagina">
			<CabeceraPagina
				titulo="Planes"
				descripcion="Lo que quieres conseguir en este espacio y cuánto llevas."
				acciones={<Button onClick={() => setCreando(true)} data-testid="nuevo-plan"><PlusIcon className="size-4" />Nuevo plan</Button>}
			/>

			{creando && (
				<CampoObjetivo
					onAceptar={(objetivo) => { setCreando(false); acciones.crearPlan(objetivo); }}
					onCancelar={() => setCreando(false)}
				/>
			)}
			{error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}

			<section className="mt-8" aria-label="Planes del espacio" data-tutorial="lista-planes">
				{planes === null ? (
					<p className="text-sm text-muted-foreground" role="status">Cargando…</p>
				) : planes.planes.length === 0 ? (
					<Vacio>Este espacio aún no tiene plan. Escribe en Inicio qué quieres conseguir y el tutor te propondrá uno, o créalo con «Nuevo plan».</Vacio>
				) : (
					<ul className="divide-y divide-border rounded-xl border border-border bg-card">
						{planes.planes.map(p => {
							const propuesto = p.estado === "propuesto";
							const favorito = esFavorito(favoritos, "plan", p.id);
							return (
								<li key={p.id} data-plan={p.id} className="flex items-center gap-3 px-4 py-3">
									<button
										type="button"
										onClick={() => acciones.navegar(rutaPlan(p.id))}
										data-testid="plan-enlace"
										className="anillo-foco grid min-w-0 flex-1 gap-2 rounded-md py-1 text-left"
									>
										<span className="flex min-w-0 items-baseline gap-2">
											<span className={cn("truncate text-lg font-semibold", propuesto && "italic text-muted-foreground")}>{p.objetivo}</span>
											{propuesto && <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs text-muted-foreground">Propuesto</span>}
										</span>
										<span className="flex items-center gap-3">
											<BarraProgreso valor={p.hechos} total={p.total} etiqueta={`Elementos hechos del plan «${p.objetivo}»`} className="max-w-sm flex-1" />
											<span className="text-sm tabular-nums text-muted-foreground">
												{p.total === 0 ? "Sin elementos" : `${p.hechos}/${p.total}`}
											</span>
										</span>
									</button>
									<button
										type="button"
										onClick={() => acciones.alternarFavorito({ tipo: "plan", id: p.id, titulo: p.objetivo })}
										aria-pressed={favorito}
										aria-label={favorito ? `Quitar «${p.objetivo}» de favoritos` : `Añadir «${p.objetivo}» a favoritos`}
										title={favorito ? "Quitar de favoritos" : "Añadir a favoritos"}
										data-testid="favorito-plan"
										className="anillo-foco flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
									>
										<StarIcon className={cn("size-4", favorito && "fill-current text-foreground")} />
									</button>
								</li>
							);
						})}
					</ul>
				)}
			</section>

			{planes !== null && planes.sinPlan.length > 0 && (
				<section className="mt-10" aria-labelledby="unidades-sin-plan" data-testid="unidades-sin-plan">
					<h2 id="unidades-sin-plan" className="text-lg font-semibold">Unidades sin plan</h2>
					<ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-card">
						{planes.sinPlan.map(u => (
							<li key={u.id}>
								<button
									type="button"
									onClick={() => acciones.navegar(`/unidad/${u.id}`)}
									className="anillo-foco flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-accent/50"
								>
									<GraduationCapIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
									<span className={cn("min-w-0 flex-1 truncate text-base", u.propuesta && "italic text-muted-foreground")}>{u.titulo}</span>
									{u.propuesta && <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs text-muted-foreground">Propuesta</span>}
								</button>
							</li>
						))}
					</ul>
				</section>
			)}
		</div>
	);
}

/** Campo en línea para el objetivo de un plan nuevo: Intro acepta, Escape cancela. */
function CampoObjetivo({ onAceptar, onCancelar }: { onAceptar(objetivo: string): void; onCancelar(): void }) {
	const [valor, setValor] = useState("");
	const ref = useRef<HTMLInputElement>(null);
	const capas = useOptionalInteractionLayers();
	useEffect(() => { ref.current?.focus(); }, []);
	return (
		<form
			className="mt-6 flex items-center gap-2"
			onSubmit={(e) => { e.preventDefault(); if (valor.trim()) onAceptar(valor.trim()); else onCancelar(); }}
		>
			<input
				ref={ref}
				value={valor}
				aria-label="Objetivo del plan nuevo"
				placeholder="¿Qué quieres conseguir?"
				data-testid="objetivo-plan-nuevo"
				spellCheck={false}
				onChange={(e) => setValor(e.target.value)}
				onKeyDown={(e) => {
					if (e.key !== "Escape") return;
					if (capas && !capas.isElementEligible(e.currentTarget)) return;
					capas?.claimEscape(e);
					e.stopPropagation();
					onCancelar();
				}}
				className="lh-input h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-base outline-none focus:border-ring"
			/>
			<Button type="submit" disabled={!valor.trim()}>Crear</Button>
			<Button type="button" variant="ghost" onClick={onCancelar}>Cancelar</Button>
		</form>
	);
}

/** La página conectada: lee los planes del espacio activo y se refresca con los avisos de Estudio. */
export function PaginaPlanes() {
	const router = useRouter();
	const pathname = usePathname();
	// El plan se crea en segundo plano: si mientras tanto te fuiste de Planes, su navegación llegaría tarde y pisaría la tuya.
	const enPlanes = useRef(false);
	useEffect(() => {
		enPlanes.current = pathname === RUTA_PLANES;
		return () => { enPlanes.current = false; };
	}, [pathname]);
	// Vigilancia de la creación en curso; `crearPlan` la pone, y se retira al responder, al navegar desde Planes o al desmontar.
	const soltarVigilancia = useRef<(() => void) | null>(null);
	useEffect(() => () => soltarVigilancia.current?.(), []);
	const raiz = useRef<HTMLDivElement>(null);
	const [planes, setPlanes] = useState<LecturaPlanes | null>(null);
	const [error, setError] = useState<string | null>(null);
	const favoritos = useFavoritos();

	const leer = useCallback(async () => {
		try {
			setPlanes(await llamarEstudio<LecturaPlanes>("planes"));
		} catch (e) {
			setPlanes(prev => prev ?? { planes: [], sinPlan: [] });
			setError(e instanceof Error ? e.message : "No se pudieron leer los planes.");
		}
	}, []);
	useEffect(() => { void leer(); }, [leer]);
	useServerEvent("estudio-changed", () => { void leer(); });
	useServerResync(() => void leer());

	return (
		<div ref={raiz} className="relative h-dvh overflow-y-auto font-prose">
			<BandaSuperior />
			<PlanesEstudio
				planes={planes}
				favoritos={favoritos.favoritos}
				error={error}
				acciones={{
					navegar: (ruta) => { soltarVigilancia.current?.(); router.push(ruta); },
					crearPlan: (objetivo) => void (async () => {
						setError(null);
						soltarVigilancia.current?.();
						// `usePathname` solo cambia cuando la navegación nueva termina de cargar: hasta entonces, la pulsación en la barra
						// lateral, un enlace o la paleta es la única señal de que te vas, y el salto al plan pisaría esa navegación.
						let tePasaste = false;
						const alPulsar = (e: Event) => {
							const destino = e.target instanceof Element ? e.target.closest('a[href], button, [role="menuitem"], [role="option"]') : null;
							// Lo de dentro de Planes que navega pasa por `navegar`; fuera, cualquier enlace o control cuenta como intención.
							if (destino && !raiz.current?.contains(destino)) tePasaste = true;
						};
						document.addEventListener("click", alPulsar, true);
						const soltar = () => {
							document.removeEventListener("click", alPulsar, true);
							if (soltarVigilancia.current === soltar) soltarVigilancia.current = null;
						};
						soltarVigilancia.current = soltar;
						try {
							const plan = await llamarEstudio<{ id: string }>("crear-plan", { goal: objetivo });
							if (enPlanes.current && !tePasaste && soltarVigilancia.current === soltar) router.push(rutaPlan(plan.id));
						} catch (e) {
							setError(e instanceof Error ? e.message : "No se pudo crear el plan.");
							await leer();
						} finally {
							soltar();
						}
					})(),
					alternarFavorito: favoritos.alternar,
				}}
			/>
		</div>
	);
}
