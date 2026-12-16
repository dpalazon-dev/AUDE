"use client";

/**
 * La página de un plan (spec `.scratch/planes`, rediseño `.scratch/rediseno-ux`): un objetivo con su itinerario de
 * temas, tareas e hitos en el orden real del plan, en una sola lista. Quien estudia lo edita directamente (añadir, renombrar,
 * marcar, mover arrastrando o con Alt+↑/↓, quitar con confirmación, fecha de un hito); un plan que propuso el tutor se
 * acepta o se descarta entero, y los cambios que el tutor propone a uno aceptado se aplican o se descartan aquí; las dos
 * propuestas son el componente de A2UI `PropuestaDePlan` / `CambioDelPlan`, el mismo que en el chat.
 * «Trabajar» convierte un tema en unidad, con su título; un tema con unidad la abre al pulsar su fila.
 *
 * Cinco pestañas (rediseño 27-nov-2026): Itinerario (la lista editable), Calendario (los hitos con fecha por mes),
 * Progreso (las marcas de quien estudia y el ciclo de cada tema con unidad), Recursos (fuentes y cuadernos de las unidades del
 * plan, que se leen al abrir la pestaña) y Configuración (objetivo, espacio, favoritos y archivar).
 *
 * «Continuar» (decisión de quien estudia, 27-nov-2026) lleva al primer elemento sin marcar en el orden del plan: abre la unidad
 * de un tema que la tiene, trabaja el tema que aún no la tiene y, en una tarea o un hito, lo señala en el itinerario.
 * El progreso es la marca de quien estudia; el ciclo de una unidad no la pone (ADR 0007).
 *
 * `PaginaPlanEstudio` es pura; `PaginaPlan` la conecta con Estudio.
 */
import { Suspense, useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
	ArrowDownIcon, ArrowRightIcon, ArrowUpIcon, BookOpenIcon, CalendarIcon, ChartColumnIcon, ChevronDownIcon, ChevronRightIcon,
	CircleCheckIcon, FileTextIcon, FlagIcon, GripVerticalIcon, LayersIcon, ListIcon, ListTodoIcon, NotebookPenIcon, PencilIcon, PlayIcon,
	PlusIcon, SettingsIcon, Trash2Icon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
	DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
	DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useServerEvent, useServerResync } from "@/components/server-events";
import { SuperficieDeRegistro } from "@/components/a2ui/superficie-de-registro";
import { cn } from "@/lib/utils";
import { GRUPOS, TEXTO_ESTADO } from "./ciclo";
import { EVENTO_DECISION, type DetalleDeDecision } from "@/src/core";
import { cambiarPlan, llamarEstudio, type CambioDelPlan } from "./llamar";
import { BandaSuperior, BarraProgreso, MenuMas, Migas, Vacio, useConfirmar } from "./marco";
import { esFavorito, useFavoritos } from "./favoritos";
import { partirTitulo } from "./unidad";
import { contarPlanes } from "./progreso";
import { RUTA_PLANES } from "./planes";
import { rutaLector } from "./documentos";
import { rutaCuaderno } from "./cuadernos";
import type { ElementoPlan, LecturaPlanes, LecturaUnidad, PlanLeido, TipoElemento } from "./tipos";
import { Checkbox } from "@/components/ui/checkbox";

export const rutaPlan = (id: string) => `/plan/${id}`;
const rutaUnidad = (id: string) => `/unidad/${id}`;
const RUTA_PROGRESO = "/progreso";

export const TIPO_ELEMENTO: Record<TipoElemento, { nombre: string; icono: typeof BookOpenIcon }> = {
	tema: { nombre: "Tema", icono: BookOpenIcon },
	tarea: { nombre: "Tarea", icono: ListTodoIcon },
	hito: { nombre: "Hito", icono: FlagIcon },
};
const TIPOS = Object.keys(TIPO_ELEMENTO) as TipoElemento[];
const PLURAL: Record<TipoElemento, string> = { tema: "Temas", tarea: "Tareas", hito: "Hitos" };

export interface AccionesPlan {
	cambiar(...ops: CambioDelPlan[]): void;
	editarObjetivo(objetivo: string): void;
	archivar(): void;
	trabajar(elementoId: string): void;
	/** Lleva el plan, con las unidades de sus temas, a otro espacio; null lo deja sin espacio. */
	moverAEspacio(areaId: string | null): void;
	navegar(ruta: string): void;
	/** Marca el plan como favorito (la barra lateral lo lista) o le quita la marca. */
	alternarFavorito?(): void;
	/** Lee una unidad entera (para la pestaña Recursos); sin ella, la pestaña no puede cargar nada. */
	leerUnidad?(id: string): Promise<LecturaUnidad>;
}

const fechaLarga = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const fechaHito = (dia: string) => fechaLarga.format(new Date(`${dia}T00:00:00Z`));
const fechaCorta = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const fechaCortaSinAnio = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" });
/** «12 ene»; con año («12 ene 2027») si no es el actual. */
const fechaHitoCorta = (dia: string, anio = new Date().getFullYear()) => {
	const f = new Date(`${dia}T00:00:00Z`);
	return (f.getUTCFullYear() === anio ? fechaCortaSinAnio : fechaCorta).format(f).replace(/\./g, "");
};
const nombreMes = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric", timeZone: "UTC" });
const capitalizar = (t: string) => t.charAt(0).toLocaleUpperCase("es-ES") + t.slice(1);
const aDia = (f: Date) => `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;

/** Qué hace «Continuar»: el primer elemento sin marcar, y qué se hace con él. null si todo está marcado. */
export type Continuacion =
	| { tipo: "abrir"; elemento: ElementoPlan; unidadId: string }
	| { tipo: "trabajar"; elemento: ElementoPlan }
	| { tipo: "senalar"; elemento: ElementoPlan };
export function continuacionDelPlan(p: Pick<PlanLeido, "elementos">): Continuacion | null {
	const e = p.elementos.find(x => !x.hecho);
	if (!e) return null;
	if (e.tipo === "tema") return e.unidad ? { tipo: "abrir", elemento: e, unidadId: e.unidad.id } : { tipo: "trabajar", elemento: e };
	return { tipo: "senalar", elemento: e };
}

type FiltroEstado = "todos" | "pendientes" | "hechos";
const ESTADOS: Record<FiltroEstado, string> = { todos: "Todos los estados", pendientes: "Pendientes", hechos: "Hechos" };

const idFila = (elementoId: string) => `elemento-${elementoId}`;

/** Cuánto dura el resalte de la fila a la que lleva un tema de la barra lateral. */
const MS_RESALTE_TEMA = 2500;

/** La segunda línea de una fila: el estado real del tema (su unidad y su ciclo), sin inventar descripciones. */
export function lineaDeEstado(e: ElementoPlan): string | null {
	if (e.tipo !== "tema") return null;
	const u = e.unidad;
	if (!u) return "Sin empezar";
	if (u.estado === "propuesta") return "Unidad propuesta por el tutor";
	if (u.estado === "archivada") return "Unidad archivada";
	const pendiente = GRUPOS.find(g => u.ciclo[g.id] === "pendiente");
	if (pendiente) return `${pendiente.nombre} pendiente`;
	const hechos = GRUPOS.filter(g => u.ciclo[g.id] === "hecho").length;
	if (hechos === 0) return "Unidad sin empezar";
	if (hechos === GRUPOS.length) return "Las cuatro fases con evidencia";
	return `${hechos} de ${GRUPOS.length} fases con evidencia`;
}

export type PestanaPlan = "itinerario" | "calendario" | "progreso" | "recursos" | "configuracion";
const PESTANAS: { id: PestanaPlan; nombre: string; icono: typeof ListIcon }[] = [
	{ id: "itinerario", nombre: "Itinerario", icono: ListIcon },
	{ id: "calendario", nombre: "Calendario", icono: CalendarIcon },
	{ id: "progreso", nombre: "Progreso", icono: ChartColumnIcon },
	{ id: "recursos", nombre: "Recursos", icono: FileTextIcon },
	{ id: "configuracion", nombre: "Configuración", icono: SettingsIcon },
];
export const esPestanaPlan = (v: string | null | undefined): v is PestanaPlan => PESTANAS.some(p => p.id === v);

export function PaginaPlanEstudio({ plan: p, espacios = null, favorito = false, ocupado, error, acciones, pestana: pedida, alCambiarPestana, tema = null, alConsumirTema, ahora }: {
	plan: PlanLeido;
	/** El plan está entre los favoritos de la barra lateral. */
	favorito?: boolean;
	/** Los espacios no archivados a los que se puede llevar el plan; null mientras cargan. */
	espacios?: { id: string; name: string }[] | null;
	ocupado: boolean;
	error: string | null;
	acciones: AccionesPlan;
	/** La pestaña a la vista; sin ella, la página la lleva sola. `alCambiarPestana` avisa de lo que elige quien estudia. */
	pestana?: PestanaPlan;
	alCambiarPestana?: (p: PestanaPlan) => void;
	/** El elemento al que se pidió llegar (`?tema=`, desde la barra lateral): se centra en el itinerario y se resalta un momento. */
	tema?: string | null;
	/** Avisa de que el elemento pedido ya se atendió, para que quien monta la página retire el parámetro. */
	alConsumirTema?: () => void;
	ahora?: Date;
}) {
	const propuesto = p.estado === "propuesto";
	const [local, setLocal] = useState<PestanaPlan>("itinerario");
	const pestana = pedida ?? local;
	const [tipo, setTipo] = useState<TipoElemento | "todos">("todos");
	const [estado, setEstado] = useState<FiltroEstado>("todos");
	const [anadiendo, setAnadiendo] = useState<TipoElemento | null>(null);
	const [senalado, setSenalado] = useState<string | null>(null);
	const [aviso, setAviso] = useState("");
	const [confirmacion, confirmar] = useConfirmar();
	// Mover deshabilita los controles mientras se guarda y el foco se pierde: vuelve a la fila al terminar, para
	// poder seguir moviéndola con el teclado.
	const [enfocar, setEnfocar] = useState<string | null>(null);
	useEffect(() => {
		if (ocupado || !enfocar) return;
		document.getElementById(idFila(enfocar))?.focus({ preventScroll: false });
		setEnfocar(null);
	}, [ocupado, enfocar, p]);

	const elegirPestana = (n: PestanaPlan) => { setLocal(n); alCambiarPestana?.(n); };

	// Llegar a un tema: el itinerario sin filtros, la fila al centro y resaltada un momento. Si el plan aún no trae
	// el elemento (todavía carga, o ya no existe), espera a la siguiente lectura.
	const [llegando, setLlegando] = useState<string | null>(null);
	const existe = tema !== null && p.elementos.some(e => e.id === tema);
	useEffect(() => {
		if (tema === null || !existe) return;
		setTipo("todos");
		setEstado("todos");
		if (pestana !== "itinerario") elegirPestana("itinerario");
		setLlegando(tema);
		alConsumirTema?.();
		// (se atiende una vez por tema pedido: solo depende de él y de que exista)
	}, [tema, existe]);
	useEffect(() => {
		if (llegando === null || pestana !== "itinerario") return;
		const fila = document.getElementById(idFila(llegando));
		fila?.scrollIntoView({ block: "center", behavior: "smooth" });
		fila?.focus({ preventScroll: true });
		setSenalado(llegando);
		const t = setTimeout(() => { setSenalado(s => (s === llegando ? null : s)); setLlegando(null); }, MS_RESALTE_TEMA);
		return () => clearTimeout(t);
	}, [llegando, pestana]);
	const siguiente = continuacionDelPlan(p);
	const visibles = p.elementos
		.map((e, indice) => ({ e, indice }))
		.filter(({ e }) => (tipo === "todos" || e.tipo === tipo) && (estado === "todos" || (estado === "hechos") === e.hecho));
	const filtrado = tipo !== "todos" || estado !== "todos";
	const titulo = partirTitulo(p.objetivo);
	const porcentaje = p.total > 0 ? Math.round((p.hechos / p.total) * 100) : 0;

	const continuar = () => {
		if (!siguiente) return;
		if (siguiente.tipo === "abrir") acciones.navegar(rutaUnidad(siguiente.unidadId));
		else if (siguiente.tipo === "trabajar") acciones.trabajar(siguiente.elemento.id);
		else {
			setTipo("todos");
			setEstado("todos");
			elegirPestana("itinerario");
			setSenalado(siguiente.elemento.id);
			requestAnimationFrame(() => {
				const fila = document.getElementById(idFila(siguiente.elemento.id));
				fila?.scrollIntoView({ block: "center", behavior: "smooth" });
				fila?.focus({ preventScroll: true });
			});
		}
	};

	/** Lleva un elemento a la posición `destino` del plan entero; el aviso es para lectores de pantalla. */
	const mover = (e: ElementoPlan, destino: number) => {
		if (destino < 0 || destino >= p.elementos.length || p.elementos[destino]!.id === e.id) return;
		acciones.cambiar({ op: "move", elementoId: e.id, index: destino });
		setEnfocar(e.id);
		setAviso(`«${e.titulo}» pasa a la posición ${destino + 1} de ${p.elementos.length}.`);
	};
	const quitar = (e: ElementoPlan) => confirmar({
		titulo: `¿Quitar «${e.titulo}» del plan?`,
		texto: e.unidad
			? "El elemento desaparece del plan y no se puede recuperar. Su unidad, con lo que hayas trabajado en ella, se conserva."
			: "El elemento desaparece del plan y no se puede recuperar.",
		boton: "Quitar",
		hacer: () => acciones.cambiar({ op: "remove", elementoId: e.id }),
	});
	const pedirArchivar = () => confirmar({
		titulo: "¿Archivar el plan?",
		texto: "Deja de aparecer en la barra lateral y en Inicio. Sus unidades y lo que hayas trabajado en ellas se conservan.",
		boton: "Archivar",
		hacer: acciones.archivar,
	});

	return (
		<>
			<BandaSuperior className="h-16 items-start pl-8 pt-5">
				<div className="pt-2">
					<Migas migas={[{ etiqueta: "Planes", ruta: RUTA_PLANES }, { etiqueta: titulo.titulo }]} navegar={acciones.navegar} />
				</div>
			</BandaSuperior>
			<article className="w-full max-w-[96rem] px-8 pb-24 pt-3">
				<header>
					<p className="flex items-center gap-3 text-base text-foreground/80">
						<LayersIcon aria-hidden="true" strokeWidth={1.5} className="size-6 shrink-0" />
						{propuesto ? "Plan propuesto por el tutor" : "Plan de aprendizaje"}
					</p>
					<Objetivo key={p.objetivo} objetivo={p.objetivo} ocupado={ocupado} guardar={acciones.editarObjetivo} />
					{titulo.subtitulo && <p data-testid="subtitulo-plan" className="mt-1.5 text-lg leading-snug text-muted-foreground">{titulo.subtitulo}</p>}

					<div className="mt-6 flex flex-wrap items-start gap-x-8 gap-y-4">
						<div className="min-w-60 flex-1 pt-3">
							<BarraProgreso valor={p.hechos} total={p.total} etiqueta="Elementos del plan marcados como hechos" className="h-2.5" />
							<p className="mt-2.5 flex justify-between gap-4 text-base text-muted-foreground" data-testid="progreso-plan">
								<span>{p.total === 0 ? "Sin elementos" : `${p.hechos} de ${p.total} ${p.total === 1 ? "elemento completado" : "elementos completados"}`}</span>
								{p.total > 0 && <span className="tabular-nums">{porcentaje} %</span>}
							</p>
						</div>
						{!propuesto && (
							<div className="flex items-center gap-3">
								<Button
									disabled={ocupado || !siguiente}
									onClick={continuar}
									// Lo siguiente va en la descripción emergente: la referencia no lleva la línea «Sigue con».
							title={siguiente ? `Sigue con «${partirTitulo(siguiente.elemento.titulo).titulo}»` : "Todos los elementos están marcados"}
									data-continuar={siguiente?.tipo ?? "nada"}
									className="h-9 gap-2.5 rounded-[10px] px-6 text-base"
								>
									<PlayIcon className="size-4 fill-current" />Continuar
								</Button>
								<MenuMas etiqueta="Más acciones del plan" variante="contorno" className="size-9" disabled={ocupado}>
									{acciones.alternarFavorito && (
										<DropdownMenuItem onSelect={acciones.alternarFavorito} data-testid="alternar-favorito">
											{favorito ? "Quitar de favoritos" : "Añadir a favoritos"}
										</DropdownMenuItem>
									)}
									{espacios && espacios.length > 0 && (
										<DropdownMenuSub>
											<DropdownMenuSubTrigger>Llevar a otro espacio</DropdownMenuSubTrigger>
											<DropdownMenuSubContent>
												{espacios.map(a => <DropdownMenuItem key={a.id} onSelect={() => acciones.moverAEspacio(a.id)}>{a.name}</DropdownMenuItem>)}
												<DropdownMenuSeparator />
												<DropdownMenuItem onSelect={() => acciones.moverAEspacio(null)}>Sin espacio</DropdownMenuItem>
											</DropdownMenuSubContent>
										</DropdownMenuSub>
									)}
									<DropdownMenuItem variant="destructive" onSelect={pedirArchivar}>Archivar el plan…</DropdownMenuItem>
								</MenuMas>
							</div>
						)}
					</div>
				</header>

				{error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}

				{/* Lo que el tutor propone sobre este plan (A2UI, ticket 22): el mismo componente que en el chat, leído del registro. */}
				{propuesto && (
					<div className="mt-6" data-testid="plan-propuesto">
						<SuperficieDeRegistro componente="PropuestaDePlan" id={p.id} />
						<p className="mt-1 text-sm text-muted-foreground">Puedes retocarlo antes de aceptarlo; nada cuenta hasta entonces.</p>
					</div>
				)}

				{p.cambios.length > 0 && (
					<section className="mt-6 space-y-4" aria-label="Cambios propuestos por el tutor" data-testid="cambios-propuestos">
						{p.cambios.map(c => <SuperficieDeRegistro key={c.id} componente="CambioDelPlan" id={c.id} />)}
					</section>
				)}

				<div className="mt-7">
					<PestanasPlan actual={pestana} elegir={elegirPestana} />
				</div>

				<div role="tabpanel" id={`panel-plan-${pestana}`} aria-labelledby={`pestana-plan-${pestana}`} className="pt-8" data-pestana={pestana}>
					{pestana === "itinerario" && (
						<section aria-labelledby="titulo-itinerario">
							<div className="flex flex-wrap items-end gap-x-4 gap-y-3">
								<div className="mr-auto min-w-0">
									<h2 id="titulo-itinerario" className="font-title text-xl font-semibold leading-tight tracking-tight">Itinerario de aprendizaje</h2>
									<p className="mt-1 text-base text-muted-foreground">Secuencia de temas, tareas e hitos del plan.</p>
								</div>
								<div className="flex flex-wrap items-center gap-3">
									{p.elementos.length > 0 && (
										<>
											<Filtro
												etiqueta="Filtrar por tipo"
												icono={LayersIcon}
												valor={tipo}
												opciones={[["todos", "Todos los tipos"], ...TIPOS.map(t => [t, PLURAL[t]] as [string, string])]}
												cambiar={(v) => setTipo(v as TipoElemento | "todos")}
											/>
											<Filtro
												etiqueta="Filtrar por estado"
												icono={CircleCheckIcon}
												valor={estado}
												opciones={Object.entries(ESTADOS)}
												cambiar={(v) => setEstado(v as FiltroEstado)}
											/>
										</>
									)}
									<DropdownMenu>
										<DropdownMenuTrigger asChild disabled={ocupado}>
											<Button variant="outline" className={BOTON_BARRA}>
												<PlusIcon className="size-4" />Añadir elemento<ChevronDownIcon className="size-4 text-muted-foreground" />
											</Button>
										</DropdownMenuTrigger>
										<DropdownMenuContent align="end">
											{TIPOS.map(t => {
												const Icono = TIPO_ELEMENTO[t].icono;
												return <DropdownMenuItem key={t} onSelect={() => setAnadiendo(t)}><Icono />{TIPO_ELEMENTO[t].nombre}</DropdownMenuItem>;
											})}
										</DropdownMenuContent>
									</DropdownMenu>
								</div>
							</div>

							{p.elementos.length === 0 && !anadiendo ? (
								<Vacio className="mt-5" accion={<Button size="sm" variant="secondary" disabled={ocupado} onClick={() => setAnadiendo("tema")}><PlusIcon className="size-4" />Añadir un tema</Button>}>
									El plan aún no tiene elementos. Añade el primero o pídeselo al tutor.
								</Vacio>
							) : (
								<ol className="mt-5 overflow-hidden rounded-[14px] border border-border bg-background" aria-label="Itinerario del plan" data-testid="itinerario">
									{visibles.map(({ e, indice }, i) => (
										<FilaItinerario
											key={e.id}
											elemento={e}
											indice={indice}
											anterior={visibles[i - 1]?.indice ?? null}
											siguiente={visibles[i + 1]?.indice ?? null}
											ocupado={ocupado}
											propuesto={propuesto}
											senalado={senalado === e.id}
											acciones={acciones}
											mover={mover}
											quitar={quitar}
											soltar={(id, destino) => { const x = p.elementos.find(y => y.id === id); if (x) mover(x, destino); }}
										/>
									))}
									{visibles.length === 0 && (
										<li className="flex items-center gap-3 px-4 py-4 text-sm text-muted-foreground">
											Ningún elemento con estos filtros.
											<Button size="sm" variant="link" className="h-auto p-0" onClick={() => { setTipo("todos"); setEstado("todos"); }}>Quitar filtros</Button>
										</li>
									)}
									{anadiendo && (
										<NuevoElemento
											tipo={anadiendo}
											ocupado={ocupado}
											cambiarTipo={setAnadiendo}
											anadir={(op) => acciones.cambiar(op)}
											cerrar={() => setAnadiendo(null)}
										/>
									)}
								</ol>
							)}
							{filtrado && visibles.length > 0 && (
								<p className="mt-2 text-sm text-muted-foreground">Se ven {visibles.length} de {p.elementos.length} elementos.</p>
							)}
						</section>
					)}
					{pestana === "calendario" && <Calendario plan={p} ahora={ahora ?? new Date()} />}
					{pestana === "progreso" && <ProgresoDelPlan plan={p} acciones={acciones} />}
					{pestana === "recursos" && <Recursos plan={p} acciones={acciones} />}
					{pestana === "configuracion" && (
						<Configuracion
							plan={p} propuesto={propuesto} favorito={favorito} espacios={espacios} ocupado={ocupado} acciones={acciones} pedirArchivar={pedirArchivar}
						/>
					)}
				</div>

				<p className="sr-only" aria-live="polite">{aviso}</p>
				{confirmacion}
			</article>
		</>
	);
}

const BOTON_BARRA = "h-9 gap-2.5 rounded-[10px] px-3.5 text-base font-normal";

/** Las pestañas de la página, con icono y subrayado. Flechas, Inicio y Fin las recorren (patrón de pestañas de WAI-ARIA). */
function PestanasPlan({ actual, elegir }: { actual: PestanaPlan; elegir(p: PestanaPlan): void }) {
	const teclas = (ev: KeyboardEvent<HTMLButtonElement>, i: number) => {
		const n = PESTANAS.length;
		const destino = ev.key === "ArrowRight" ? (i + 1) % n : ev.key === "ArrowLeft" ? (i - 1 + n) % n : ev.key === "Home" ? 0 : ev.key === "End" ? n - 1 : null;
		if (destino === null) return;
		ev.preventDefault();
		elegir(PESTANAS[destino]!.id);
		document.getElementById(`pestana-plan-${PESTANAS[destino]!.id}`)?.focus();
	};
	return (
		<div role="tablist" aria-label="Secciones del plan" className="flex gap-3 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_0_var(--color-border)]">
			{PESTANAS.map((t, i) => {
				const elegida = t.id === actual;
				const Icono = t.icono;
				return (
					<button
						key={t.id}
						type="button"
						role="tab"
						id={`pestana-plan-${t.id}`}
						aria-selected={elegida}
						aria-controls={`panel-plan-${t.id}`}
						tabIndex={elegida ? 0 : -1}
						onClick={() => elegir(t.id)}
						onKeyDown={(ev) => teclas(ev, i)}
						className={cn(
							"flex shrink-0 items-center gap-3 rounded-t-md px-4 py-4 text-left text-lg outline-none focus-visible:bg-foreground/[0.06]",
							// El subrayado es una sombra interior: en esta app `* { border-color }` (sin capa) gana a `border-foreground`.
							elegida ? "font-semibold text-foreground shadow-[inset_0_-3px_0_0_var(--color-foreground)]" : "text-foreground/75 hover:text-foreground",
						)}
					>
						<Icono aria-hidden="true" strokeWidth={elegida ? 2 : 1.5} className="size-4 shrink-0" />{t.nombre}
					</button>
				);
			})}
		</div>
	);
}

/**
 * El objetivo es el título de la página. Si tiene «:», se ve solo la parte corta (el resto es el subtítulo) y, al editar,
 * el texto entero.
 */
function Objetivo({ objetivo, ocupado, guardar }: { objetivo: string; ocupado: boolean; guardar(objetivo: string): void }) {
	const [texto, setTexto] = useState(objetivo);
	const [editando, setEditando] = useState(false);
	const confirmar = () => { setEditando(false); const t = texto.trim(); if (t && t !== objetivo) guardar(t); else setTexto(objetivo); };
	return (
		<textarea
			aria-label="Objetivo del plan"
			value={editando ? texto : partirTitulo(texto).titulo}
			disabled={ocupado}
			rows={1}
			onFocus={() => setEditando(true)}
			onChange={(e) => setTexto(e.target.value)}
			onBlur={confirmar}
			onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } if (e.key === "Escape") setTexto(objetivo); }}
			className="mt-1 field-sizing-content block w-full resize-none overflow-hidden rounded-md bg-transparent font-title titulo-pagina font-semibold leading-[1.15] tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-100"
		/>
	);
}

function Filtro({ etiqueta, icono: Icono, valor, opciones, cambiar }: {
	etiqueta: string; icono: typeof LayersIcon; valor: string; opciones: [string, string][]; cambiar(v: string): void;
}) {
	const actual = opciones.find(([v]) => v === valor)?.[1] ?? "";
	const puesto = valor !== opciones[0]![0];
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="outline" aria-label={`${etiqueta}: ${actual}`} className={cn(BOTON_BARRA, puesto && "border-foreground/40 bg-accent")}>
					<Icono aria-hidden="true" className="size-4" />{actual}<ChevronDownIcon className="size-4 text-muted-foreground" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				<DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{etiqueta}</DropdownMenuLabel>
				<DropdownMenuRadioGroup value={valor} onValueChange={cambiar}>
					{opciones.map(([v, t]) => <DropdownMenuRadioItem key={v} value={v}>{t}</DropdownMenuRadioItem>)}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/**
 * Una fila del itinerario. Pulsar el título abre la unidad de un tema que la tiene; en una tarea o un hito, que no
 * tienen otra página, lo renombra. Los controles de ordenar y quitar viven en su menú y en el asa, que aparecen al
 * pasar o enfocar la fila. `anterior` y `siguiente` son los índices del plan entero de sus vecinas visibles.
 * El título se parte en dos con `partirTitulo` («Vectores: suma, producto…»): la línea principal es la parte corta y,
 * debajo, el resto; sin «:», el estado real del elemento. Renombrar edita el título entero.
 */
function FilaItinerario({ elemento: e, indice, anterior, siguiente, ocupado, propuesto, senalado, acciones, mover, quitar, soltar }: {
	elemento: ElementoPlan; indice: number; anterior: number | null; siguiente: number | null;
	ocupado: boolean; propuesto: boolean; senalado: boolean; acciones: AccionesPlan;
	mover(e: ElementoPlan, destino: number): void; quitar(e: ElementoPlan): void; soltar(id: string, destino: number): void;
}) {
	const { nombre, icono: Icono } = TIPO_ELEMENTO[e.tipo];
	const [renombrando, setRenombrando] = useState(false);
	const [fechando, setFechando] = useState(false);
	const [encima, setEncima] = useState(false);
	const unidad = e.unidad;
	const puedeTrabajar = e.tipo === "tema" && !unidad;
	const partido = partirTitulo(e.titulo);
	const estadoReal = lineaDeEstado(e);
	const linea = partido.subtitulo ?? estadoReal ?? (e.tipo === "hito" ? (e.fecha ? fechaHito(e.fecha) : nombre) : nombre);
	const abrir = () => { if (unidad) acciones.navegar(rutaUnidad(unidad.id)); else setRenombrando(true); };

	return (
		<li
			id={idFila(e.id)}
			tabIndex={-1}
			data-elemento={e.tipo}
			data-elemento-id={e.id}
			// El estado del ciclo no se pierde cuando la segunda línea es el subtítulo.
			title={partido.subtitulo && estadoReal ? `${e.titulo}. ${estadoReal}` : undefined}
			draggable={!ocupado && !renombrando && !fechando}
			onDragStart={(ev) => { ev.dataTransfer.setData("text/x-elemento", e.id); ev.dataTransfer.effectAllowed = "move"; }}
			onDragOver={(ev) => { if (ev.dataTransfer.types.includes("text/x-elemento")) { ev.preventDefault(); setEncima(true); } }}
			onDragLeave={() => setEncima(false)}
			onDrop={(ev) => { ev.preventDefault(); setEncima(false); const id = ev.dataTransfer.getData("text/x-elemento"); if (id && id !== e.id) soltar(id, indice); }}
			onKeyDown={(ev) => {
				if (ev.altKey && ev.key === "ArrowUp" && anterior !== null) { ev.preventDefault(); mover(e, anterior); }
				if (ev.altKey && ev.key === "ArrowDown" && siguiente !== null) { ev.preventDefault(); mover(e, siguiente); }
				if (ev.key === "F2" && !renombrando) { ev.preventDefault(); setRenombrando(true); }
			}}
			className={cn(
				"group relative flex min-h-14 items-center gap-4 border-b border-border px-4 py-3 outline-none last:border-b-0",
				"hover:bg-foreground/[0.03] focus-within:bg-foreground/[0.03] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
				encima && "shadow-[inset_0_2px_0_0_var(--color-ring)]",
				"transition-colors duration-700",
				senalado && "bg-foreground/[0.06]",
			)}
		>
			<GripVerticalIcon
				aria-hidden="true"
				className="size-4 shrink-0 cursor-grab text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-60"
			/>
			<span className="relative z-10 flex size-6 shrink-0 items-center justify-center">
				<Checkbox
					checked={e.hecho}
					disabled={ocupado}
					aria-label={`${e.hecho ? "Desmarcar" : "Marcar"} «${e.titulo}» como hecho`}
					onCheckedChange={() => acciones.cambiar({ op: "edit", elementoId: e.id, hecho: !e.hecho })}
				/>
			</span>
			<Icono aria-hidden="true" strokeWidth={1.5} className="size-4 shrink-0 text-foreground/80" />
			<div className="min-w-0 flex-1">
				{renombrando ? (
					<Renombrar titulo={e.titulo} nombre={nombre} guardar={(t) => { setRenombrando(false); if (t !== e.titulo) acciones.cambiar({ op: "edit", elementoId: e.id, titulo: t }); }} cancelar={() => setRenombrando(false)} />
				) : unidad ? (
					<a
						href={rutaUnidad(unidad.id)}
						onClick={(ev) => { ev.preventDefault(); abrir(); }}
						className={cn("anillo-foco block rounded-sm text-base font-semibold leading-snug after:absolute after:inset-0 after:content-['']", e.hecho && "text-muted-foreground line-through")}
					>{partido.titulo}</a>
				) : (
					<button
						type="button"
						onClick={abrir}
						disabled={ocupado}
						title="Renombrar"
						className={cn("anillo-foco block rounded-sm text-left text-base font-semibold leading-snug", e.hecho && "text-muted-foreground line-through")}
					>{partido.titulo}</button>
				)}
				{!renombrando && <p className="mt-0.5 truncate text-base text-muted-foreground" data-linea-estado>{linea}</p>}
			</div>
			{/* Lo que va por encima del enlace estirado de la fila: metadatos y controles, en columnas fijas. */}
			<div className="relative z-10 flex shrink-0 items-center gap-4">
				{puedeTrabajar && (
					<Button
						size="sm"
						variant="outline"
						disabled={ocupado || propuesto}
						title={propuesto ? "Acepta primero el plan" : undefined}
						onClick={() => acciones.trabajar(e.id)}
						className="pointer-events-none absolute right-full mr-2 opacity-0 transition-opacity focus-visible:pointer-events-auto focus-visible:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
					>
						Trabajar<ArrowRightIcon className="size-3.5" />
					</Button>
				)}
				<span className="w-[68px] rounded-full bg-foreground/[0.06] py-1 text-center text-base text-foreground/80" data-tipo-fila>{nombre}</span>
				<span className="flex justify-start lg:w-32">
					{e.tipo === "hito" && fechando ? (
						<input
							type="date"
							autoFocus
							aria-label={`Fecha de «${e.titulo}»`}
							defaultValue={e.fecha ?? ""}
							disabled={ocupado}
							onChange={(ev) => acciones.cambiar({ op: "edit", elementoId: e.id, fecha: ev.target.value || null })}
							onBlur={() => setFechando(false)}
							onKeyDown={(ev) => { if (ev.key === "Escape" || ev.key === "Enter") setFechando(false); }}
							className="lh-input rounded-md border border-border bg-background px-1.5 py-0.5 text-sm text-foreground"
						/>
					) : e.tipo === "hito" ? (
						<button
							type="button"
							disabled={ocupado}
							onClick={() => setFechando(true)}
							aria-label={e.fecha ? `Fecha de «${e.titulo}»: ${fechaHito(e.fecha)}. Cambiar` : `Poner fecha a «${e.titulo}»`}
							className="anillo-foco flex items-center gap-2.5 rounded-md px-1.5 py-0.5 text-base tabular-nums text-foreground/80 hover:bg-accent hover:text-foreground"
						><CalendarIcon aria-hidden="true" strokeWidth={1.5} className="size-5" />{e.fecha ? fechaHitoCorta(e.fecha) : "—"}</button>
					) : (
						<span className="flex items-center gap-2.5 px-1.5 py-0.5 text-base text-muted-foreground" data-sin-fecha>
							<CalendarIcon aria-hidden="true" strokeWidth={1.5} className="size-5" />
							<span aria-hidden="true">—</span><span className="sr-only">Sin fecha</span>
						</span>
					)}
				</span>
				<MenuMas
					etiqueta={`Acciones de «${e.titulo}»`}
					disabled={ocupado}
					className="text-foreground/70"
				>
					{unidad && <DropdownMenuItem onSelect={abrir}><ChevronRightIcon />Abrir la unidad</DropdownMenuItem>}
					{puedeTrabajar && <DropdownMenuItem disabled={propuesto} onSelect={() => acciones.trabajar(e.id)}><ArrowRightIcon />Trabajar este tema</DropdownMenuItem>}
					<DropdownMenuItem onSelect={() => setRenombrando(true)}><PencilIcon />Renombrar<span className="ml-auto text-xs text-muted-foreground">F2</span></DropdownMenuItem>
					{e.tipo === "hito" && <DropdownMenuItem onSelect={() => setFechando(true)}><CalendarIcon />{e.fecha ? "Cambiar la fecha" : "Poner fecha"}</DropdownMenuItem>}
					{e.tipo === "hito" && e.fecha && <DropdownMenuItem onSelect={() => acciones.cambiar({ op: "edit", elementoId: e.id, fecha: null })}>Quitar la fecha</DropdownMenuItem>}
					<DropdownMenuSeparator />
					<DropdownMenuItem disabled={anterior === null} onSelect={() => anterior !== null && mover(e, anterior)}><ArrowUpIcon />Subir<span className="ml-auto text-xs text-muted-foreground">Alt+↑</span></DropdownMenuItem>
					<DropdownMenuItem disabled={siguiente === null} onSelect={() => siguiente !== null && mover(e, siguiente)}><ArrowDownIcon />Bajar<span className="ml-auto text-xs text-muted-foreground">Alt+↓</span></DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem variant="destructive" onSelect={() => quitar(e)}><Trash2Icon />Quitar del plan…</DropdownMenuItem>
				</MenuMas>
			</div>
		</li>
	);
}

function Renombrar({ titulo, nombre, guardar, cancelar }: { titulo: string; nombre: string; guardar(t: string): void; cancelar(): void }) {
	const [texto, setTexto] = useState(titulo);
	const hecho = useRef(false);
	const terminar = (guardando: boolean) => {
		if (hecho.current) return;
		hecho.current = true;
		const t = texto.trim();
		if (guardando && t) guardar(t); else cancelar();
	};
	return (
		<input
			autoFocus
			aria-label={`Título del ${nombre.toLowerCase()}`}
			value={texto}
			onChange={(ev) => setTexto(ev.target.value)}
			onFocus={(ev) => ev.target.select()}
			onBlur={() => terminar(true)}
			onKeyDown={(ev) => { if (ev.key === "Enter") terminar(true); if (ev.key === "Escape") { ev.stopPropagation(); terminar(false); } }}
			className="lh-input relative z-10 w-full rounded-md border border-border bg-background px-2 py-1 text-base font-semibold text-foreground"
		/>
	);
}

/** La fila para añadir, al final del itinerario: se escribe, Intro añade y deja la fila lista para el siguiente. */
function NuevoElemento({ tipo, ocupado, cambiarTipo, anadir, cerrar }: {
	tipo: TipoElemento; ocupado: boolean; cambiarTipo(t: TipoElemento): void; anadir(op: CambioDelPlan): void; cerrar(): void;
}) {
	const [titulo, setTitulo] = useState("");
	const [fecha, setFecha] = useState("");
	const valido = titulo.trim() !== "";
	const Icono = TIPO_ELEMENTO[tipo].icono;
	return (
		<li className="border-t border-border bg-background/60 px-4 py-3">
			<form
				className="flex flex-wrap items-center gap-2"
				data-testid="nuevo-elemento"
				onSubmit={(ev) => {
					ev.preventDefault();
					if (!valido) return;
					anadir({ op: "add", tipo, titulo: titulo.trim(), ...(tipo === "hito" && fecha ? { fecha } : {}) });
					setTitulo("");
					setFecha("");
				}}
				onKeyDown={(ev) => { if (ev.key === "Escape") cerrar(); }}
			>
				<Icono aria-hidden="true" className="ml-7 size-4 shrink-0 text-muted-foreground" />
				<Select value={tipo} disabled={ocupado} onValueChange={(v) => cambiarTipo(v as TipoElemento)}>
					<SelectTrigger size="sm" aria-label="Tipo del elemento" className="w-auto"><SelectValue /></SelectTrigger>
					<SelectContent>
						{TIPOS.map(t => <SelectItem key={t} value={t}>{TIPO_ELEMENTO[t].nombre}</SelectItem>)}
					</SelectContent>
				</Select>
				<input
					autoFocus
					aria-label="Título del elemento nuevo"
					value={titulo}
					disabled={ocupado}
					onChange={(ev) => setTitulo(ev.target.value)}
					placeholder={tipo === "tema" ? "Qué aprender" : tipo === "tarea" ? "Qué hacer" : "Qué hito"}
					className="lh-input min-w-40 flex-1 rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground"
				/>
				{tipo === "hito" && <input type="date" aria-label="Fecha del hito nuevo" value={fecha} disabled={ocupado} onChange={(ev) => setFecha(ev.target.value)}
					className="lh-input rounded-md border border-border bg-background px-1.5 py-1 text-sm text-foreground" />}
				<Button type="submit" size="sm" disabled={ocupado || !valido}>Añadir</Button>
				<Button type="button" size="sm" variant="ghost" onClick={cerrar}>Cerrar</Button>
			</form>
		</li>
	);
}

/** Calendario: los hitos con fecha por mes (con hoy marcado) y, aparte, los hitos que aún no la tienen. */
export function Calendario({ plan: p, ahora }: { plan: PlanLeido; ahora: Date }) {
	const hoy = aDia(ahora);
	const hitos = p.elementos.filter(e => e.tipo === "hito");
	const conFecha = hitos.filter(h => h.fecha).sort((a, b) => a.fecha!.localeCompare(b.fecha!));
	const sinFecha = hitos.filter(h => !h.fecha);
	const meses = new Map<string, ElementoPlan[]>();
	for (const h of conFecha) meses.set(h.fecha!.slice(0, 7), [...(meses.get(h.fecha!.slice(0, 7)) ?? []), h]);
	return (
		<section aria-labelledby="titulo-calendario">
			<div className="mb-5 flex flex-wrap items-end gap-x-4 gap-y-1">
				<div className="mr-auto">
					<h2 id="titulo-calendario" className="font-title text-xl font-semibold leading-tight tracking-tight">Calendario</h2>
					<p className="mt-1 text-base text-muted-foreground">Los hitos del plan con fecha, por mes.</p>
				</div>
				<p className="flex items-center gap-2 text-base text-muted-foreground" data-testid="hoy">
					<CalendarIcon aria-hidden="true" className="size-4" />Hoy: {fechaHito(hoy)}
				</p>
			</div>
			{conFecha.length === 0 ? (
				<Vacio>Ningún hito tiene fecha todavía. Ponle una desde el itinerario para verlo aquí.</Vacio>
			) : (
				<div className="space-y-6">
					{[...meses].map(([mes, lista]) => (
						<section key={mes} aria-label={capitalizar(nombreMes.format(new Date(`${mes}-01T00:00:00Z`)))} data-mes={mes}>
							<h3 className="mb-2 text-base font-semibold">{capitalizar(nombreMes.format(new Date(`${mes}-01T00:00:00Z`)))}</h3>
							<ul className="divide-y divide-border overflow-hidden rounded-[14px] border border-border">
								{lista.map(h => {
									const esHoy = h.fecha === hoy;
									const vencido = !h.hecho && h.fecha! < hoy;
									return (
										<li key={h.id} data-hito-fecha={h.fecha} className={cn("flex items-center gap-4 px-4 py-3", esHoy && "bg-foreground/[0.06]")}>
											<span className="w-16 shrink-0 text-base tabular-nums text-foreground/80">{fechaHitoCorta(h.fecha!, ahora.getFullYear())}</span>
											<FlagIcon aria-hidden="true" strokeWidth={1.5} className="size-5 shrink-0 text-foreground/80" />
											<span className={cn("min-w-0 flex-1 text-base font-semibold", h.hecho && "text-muted-foreground line-through")}>{h.titulo}</span>
											{esHoy && <span className="rounded-full bg-foreground px-2.5 py-0.5 text-sm text-background" data-hoy>Hoy</span>}
											{vencido && <span className="text-sm text-muted-foreground">Vencido</span>}
											<span className="w-20 shrink-0 text-right text-base text-muted-foreground">{h.hecho ? "Hecho" : "Pendiente"}</span>
										</li>
									);
								})}
							</ul>
						</section>
					))}
				</div>
			)}
			{sinFecha.length > 0 && (
				<section className="mt-8" aria-label="Sin fecha" data-sin-fecha-seccion>
					<h3 className="mb-2 text-base font-semibold">Sin fecha</h3>
					<ul className="divide-y divide-border overflow-hidden rounded-[14px] border border-border">
						{sinFecha.map(h => (
							<li key={h.id} className="flex items-center gap-4 px-4 py-3">
								<FlagIcon aria-hidden="true" strokeWidth={1.5} className="size-5 shrink-0 text-foreground/80" />
								<span className={cn("min-w-0 flex-1 text-base", h.hecho && "text-muted-foreground line-through")}>{h.titulo}</span>
								<span className="text-base text-muted-foreground">{h.hecho ? "Hecho" : "Pendiente"}</span>
							</li>
						))}
					</ul>
					<p className="mt-2 text-sm text-muted-foreground">Solo los hitos llevan fecha; los temas y las tareas siguen el orden del itinerario.</p>
				</section>
			)}
		</section>
	);
}

const PUNTO_FASE = { hecho: "bg-foreground border-foreground", pendiente: "bg-background border-foreground border-2", vacio: "bg-background border-foreground/30" } as const;

/** Progreso del plan: las marcas de quien estudia y, de cada tema con unidad, el estado de sus cuatro fases. */
export function ProgresoDelPlan({ plan: p, acciones }: { plan: PlanLeido; acciones: AccionesPlan }) {
	// `contarPlanes` solo cuenta planes activos; aquí se cuenta este, sea cual sea su estado.
	const c = contarPlanes({ planes: [{ ...p, estado: "activo" }], sinPlan: [] } satisfies LecturaPlanes);
	const cifras = [
		["Temas trabajados", c.temas.trabajados, c.temas.total],
		["Tareas hechas", c.tareas.hechas, c.tareas.total],
		["Hitos alcanzados", c.hitos.hechos, c.hitos.total],
	] as const;
	const temas = p.elementos.filter(e => e.tipo === "tema" && e.unidad && e.unidad.estado !== "archivada");
	return (
		<section aria-labelledby="titulo-progreso">
			<div className="mb-5 flex flex-wrap items-end gap-x-4 gap-y-1">
				<div className="mr-auto">
					<h2 id="titulo-progreso" className="font-title text-xl font-semibold leading-tight tracking-tight">Progreso</h2>
					<p className="mt-1 text-base text-muted-foreground">Son marcas tuyas y la evidencia de cada unidad, no una medida de dominio.</p>
				</div>
				<a href={RUTA_PROGRESO} onClick={(ev) => { ev.preventDefault(); acciones.navegar(RUTA_PROGRESO); }} className="anillo-foco rounded-sm text-base underline-offset-4 hover:underline">
					Ver progreso completo →
				</a>
			</div>
			<dl className="grid gap-3 sm:grid-cols-3" data-testid="cifras-plan">
				{cifras.map(([titulo, n, total]) => (
					<div key={titulo} className="rounded-[14px] border border-border px-5 py-4">
						<dt className="text-base text-muted-foreground">{titulo}</dt>
						<dd className="mt-1 font-title text-xl font-semibold leading-none tabular-nums" data-cifra={titulo}>{n}/{total}</dd>
					</div>
				))}
			</dl>
			<h3 className="mb-2 mt-8 text-base font-semibold">Ciclo de cada tema con unidad</h3>
			{temas.length === 0 ? (
				<Vacio>Ningún tema tiene unidad todavía. Trabaja un tema desde el itinerario para ver aquí su ciclo.</Vacio>
			) : (
				<ul className="divide-y divide-border overflow-hidden rounded-[14px] border border-border" data-testid="ciclos-plan">
					{temas.map(e => {
						const u = e.unidad!;
						const partido = partirTitulo(e.titulo);
						return (
							<li key={e.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3" data-tema-ciclo={u.id}>
								<div className="min-w-0 flex-1 basis-56">
									<a href={rutaUnidad(u.id)} onClick={(ev) => { ev.preventDefault(); acciones.navegar(rutaUnidad(u.id)); }}
										title={partido.subtitulo ? e.titulo : undefined} className="anillo-foco block rounded-sm text-base font-semibold leading-snug">{partido.titulo}</a>
									<p className="truncate text-base text-muted-foreground">{lineaDeEstado(e)}</p>
								</div>
								<ul className="flex flex-wrap gap-x-5 gap-y-1" aria-label={`Ciclo de «${e.titulo}»`}>
									{GRUPOS.map(g => (
										<li key={g.id} className="flex items-center gap-2 text-base" data-fase={g.id} data-estado={u.ciclo[g.id]}>
											<span aria-hidden="true" className={cn("size-3 rounded-full border", PUNTO_FASE[u.ciclo[g.id]])} />
											<span>{g.nombre}<span className="sr-only">: {TEXTO_ESTADO[u.ciclo[g.id]]}</span></span>
											<span aria-hidden="true" className="text-muted-foreground">{TEXTO_ESTADO[u.ciclo[g.id]]}</span>
										</li>
									))}
								</ul>
							</li>
						);
					})}
				</ul>
			)}
		</section>
	);
}

/** Recursos: las fuentes y los cuadernos vinculados a las unidades del plan. Se leen al abrir la pestaña, unidad a unidad. */
export function Recursos({ plan: p, acciones }: { plan: PlanLeido; acciones: AccionesPlan }) {
	const unidades = [...new Map(p.elementos.filter(e => e.unidad && e.unidad.estado !== "archivada").map(e => [e.unidad!.id, { id: e.unidad!.id, titulo: partirTitulo(e.titulo).titulo }])).values()];
	const [datos, setDatos] = useState<Record<string, LecturaUnidad | "error">>({});
	const pedidas = useRef(new Set<string>());
	const viva = useRef(true);
	const leer = acciones.leerUnidad;
	const claves = unidades.map(u => u.id).join(",");
	useEffect(() => {
		viva.current = true;
		if (leer) {
			for (const id of claves ? claves.split(",") : []) {
				if (pedidas.current.has(id)) continue;
				pedidas.current.add(id);
				leer(id).then(
					(u) => { if (viva.current) setDatos(d => ({ ...d, [id]: u })); },
					() => { if (viva.current) setDatos(d => ({ ...d, [id]: "error" })); },
				);
			}
		}
		return () => { viva.current = false; };
	}, [claves, leer]);

	const cargando = unidades.filter(u => !(u.id in datos));
	const lecturas = unidades.map(u => ({ ...u, lectura: datos[u.id] })).filter((x): x is typeof x & { lectura: LecturaUnidad } => typeof x.lectura === "object");
	const conRecursos = lecturas.filter(x => x.lectura.fuentes.length + x.lectura.cuadernos.length > 0);
	const fallidas = unidades.filter(u => datos[u.id] === "error");
	return (
		<section aria-labelledby="titulo-recursos">
			<div className="mb-5">
				<h2 id="titulo-recursos" className="font-title text-xl font-semibold leading-tight tracking-tight">Recursos</h2>
				<p className="mt-1 text-base text-muted-foreground">Fuentes y cuadernos vinculados a las unidades de este plan.</p>
			</div>
			{unidades.length === 0 ? (
				<Vacio>Ningún tema tiene unidad todavía, así que no hay fuentes ni cuadernos que mostrar. Trabaja un tema desde el itinerario.</Vacio>
			) : (
				<div className="space-y-6">
					{cargando.length > 0 && <p role="status" className="text-sm text-muted-foreground">Cargando recursos…</p>}
					{fallidas.length > 0 && <p role="alert" className="text-sm text-destructive">No se pudieron leer los recursos de {fallidas.map(u => `«${u.titulo}»`).join(", ")}.</p>}
					{cargando.length === 0 && conRecursos.length === 0 && fallidas.length === 0 && (
						<Vacio>Las unidades de este plan aún no tienen fuentes ni cuadernos vinculados. Vincula un documento desde la Biblioteca o crea un cuaderno desde la unidad.</Vacio>
					)}
					{conRecursos.map(({ id, titulo, lectura: u }) => (
						<section key={id} aria-label={titulo} data-recursos-unidad={id}>
							<h3 className="mb-2 flex items-center gap-2 text-base font-semibold">
								<a href={rutaUnidad(id)} onClick={(ev) => { ev.preventDefault(); acciones.navegar(rutaUnidad(id)); }} className="anillo-foco rounded-sm hover:underline">{titulo}</a>
							</h3>
							<ul className="divide-y divide-border overflow-hidden rounded-[14px] border border-border">
								{u.fuentes.map(f => {
									const ruta = f.documentoId ? rutaLector(f.documentoId, { unidad: u.id }) : null;
									const contenido = (
										<>
											<BookOpenIcon aria-hidden="true" strokeWidth={1.5} className="size-5 shrink-0 text-foreground/80" />
											<span className="min-w-0 flex-1 text-base">{f.titulo}{f.localizador && <span className="text-muted-foreground">, {f.localizador}</span>}</span>
											<span className="shrink-0 text-sm text-muted-foreground">Fuente</span>
										</>
									);
									return (
										<li key={`${f.path}#${f.localizador ?? ""}`}>
											{ruta ? (
												<a href={ruta} onClick={(ev) => { ev.preventDefault(); acciones.navegar(ruta); }} className="anillo-foco flex items-center gap-3 px-4 py-3 hover:bg-foreground/[0.03]">{contenido}</a>
											) : <div className="flex items-center gap-3 px-4 py-3">{contenido}</div>}
										</li>
									);
								})}
								{u.cuadernos.map(c => (
									<li key={c.id} data-notebook-id={c.id}>
										<a href={rutaCuaderno(c.id)} onClick={(ev) => { ev.preventDefault(); acciones.navegar(rutaCuaderno(c.id)); }} className="anillo-foco flex items-center gap-3 px-4 py-3 hover:bg-foreground/[0.03]">
											<NotebookPenIcon aria-hidden="true" strokeWidth={1.5} className="size-5 shrink-0 text-foreground/80" />
											<span className="min-w-0 flex-1 truncate text-base">{c.titulo}</span>
											<span className="shrink-0 text-sm text-muted-foreground">Cuaderno</span>
										</a>
									</li>
								))}
							</ul>
						</section>
					))}
				</div>
			)}
		</section>
	);
}

/** Configuración: el objetivo, el espacio, los favoritos y archivar; lo mismo que el menú «…», con sitio para explicarlo. */
function Configuracion({ plan: p, propuesto, favorito, espacios, ocupado, acciones, pedirArchivar }: {
	plan: PlanLeido; propuesto: boolean; favorito: boolean; espacios: { id: string; name: string }[] | null; ocupado: boolean;
	acciones: AccionesPlan; pedirArchivar(): void;
}) {
	const [objetivo, setObjetivo] = useState(p.objetivo);
	const [espacio, setEspacio] = useState("");
	const cambiado = objetivo.trim() !== "" && objetivo.trim() !== p.objetivo;
	const fila = "flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4";
	return (
		<section aria-labelledby="titulo-configuracion">
			<div className="mb-5">
				<h2 id="titulo-configuracion" className="font-title text-xl font-semibold leading-tight tracking-tight">Configuración</h2>
				<p className="mt-1 text-base text-muted-foreground">Ajustes del plan.</p>
			</div>
			<div className="divide-y divide-border overflow-hidden rounded-[14px] border border-border" data-testid="configuracion-plan">
				<form
					className={fila}
					onSubmit={(ev) => { ev.preventDefault(); if (cambiado) acciones.editarObjetivo(objetivo.trim()); }}
				>
					<div className="min-w-0 flex-1 basis-80">
						<label htmlFor="config-objetivo" className="block text-base font-semibold">Objetivo</label>
						<p className="text-base text-muted-foreground">Es el título del plan.</p>
					</div>
					<input
						id="config-objetivo"
						value={objetivo}
						disabled={ocupado}
						onChange={(ev) => setObjetivo(ev.target.value)}
						className="lh-input h-9 min-w-72 flex-1 basis-96 rounded-[10px] border border-border bg-background px-3 text-base text-foreground"
					/>
					<Button type="submit" variant="outline" disabled={ocupado || !cambiado} className="h-9 rounded-[10px] px-5">Guardar</Button>
				</form>
				{!propuesto && (
					<>
						{espacios && espacios.length > 0 && (
							<div className={fila}>
								<div className="min-w-0 flex-1 basis-80">
									<label htmlFor="config-espacio" className="block text-base font-semibold">Espacio</label>
									<p className="text-base text-muted-foreground">Lleva el plan, con las unidades de sus temas, a otro espacio.</p>
								</div>
								<Select value={espacio} disabled={ocupado} onValueChange={setEspacio}>
									<SelectTrigger id="config-espacio" className="w-auto min-w-56"><SelectValue placeholder="Elige un espacio" /></SelectTrigger>
									<SelectContent>
										{espacios.map(a => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
										<SelectItem value="__ninguno">Sin espacio</SelectItem>
									</SelectContent>
								</Select>
								<Button
									variant="outline" disabled={ocupado || espacio === ""} className="h-9 rounded-[10px] px-5"
									onClick={() => { acciones.moverAEspacio(espacio === "__ninguno" ? null : espacio); setEspacio(""); }}
								>Llevar</Button>
							</div>
						)}
						{acciones.alternarFavorito && (
							<div className={fila}>
								<div className="min-w-0 flex-1 basis-80">
									<p className="text-base font-semibold">Favoritos</p>
									<p className="text-base text-muted-foreground">Los favoritos aparecen en la barra lateral.</p>
								</div>
								<Button variant="outline" disabled={ocupado} aria-pressed={favorito} onClick={acciones.alternarFavorito} className="h-9 rounded-[10px] px-5" data-testid="config-favorito">
									{favorito ? "Quitar de favoritos" : "Añadir a favoritos"}
								</Button>
							</div>
						)}
						<div className={fila}>
							<div className="min-w-0 flex-1 basis-80">
								<p className="text-base font-semibold">Archivar el plan</p>
								<p className="text-base text-muted-foreground">Deja de aparecer en la barra lateral y en Inicio. Sus unidades y lo que hayas trabajado en ellas se conservan.</p>
							</div>
							<Button variant="outline" disabled={ocupado} onClick={pedirArchivar} className="h-9 rounded-[10px] px-5 text-destructive" data-testid="config-archivar">Archivar el plan…</Button>
						</div>
					</>
				)}
			</div>
			{propuesto && <p className="mt-3 text-base text-muted-foreground">Espacio, favoritos y archivar están disponibles cuando aceptes el plan.</p>}
		</section>
	);
}

/** Lee `?tema=` de la URL y lo pasa a la página; con la barra lateral, el parámetro cambia sin recargar la página. */
function TemaPedido({ alLeer }: { alLeer: (tema: string | null) => void }) {
	const pedido = useSearchParams().get("tema");
	useEffect(() => { if (pedido) alLeer(pedido); }, [pedido, alLeer]);
	return null;
}

/** La página conectada: lee el plan entre los del espacio activo y se refresca con los avisos de Estudio. */
export function PaginaPlan({ id }: { id: string }) {
	const router = useRouter();
	const [plan, setPlan] = useState<PlanLeido | null>(null);
	const [falta, setFalta] = useState(false);
	const [ocupado, setOcupado] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [espacios, setEspacios] = useState<{ id: string; name: string; archived: boolean }[] | null>(null);
	const [activo, setActivo] = useState<string | null>(null);
	const [pestana, setPestana] = useState<PestanaPlan>("itinerario");
	const [tema, setTema] = useState<string | null>(null);
	const favoritos = useFavoritos();

	// La pestaña vive en la URL (`?pestana=`): se lee al montar, en el navegador, y se escribe sin añadir historial.
	useEffect(() => {
		const v = new URLSearchParams(window.location.search).get("pestana");
		if (esPestanaPlan(v)) setPestana(v);
	}, []);
	const cambiarPestana = useCallback((n: PestanaPlan) => {
		setPestana(n);
		const url = new URL(window.location.href);
		if (n === "itinerario") url.searchParams.delete("pestana"); else url.searchParams.set("pestana", n);
		window.history.replaceState(window.history.state, "", url);
	}, []);
	// El tema pedido (`?tema=`) se atiende y se retira de la URL, sin añadir historial: pulsar el mismo tema otra vez
	// vuelve a llevar a él.
	const consumirTema = useCallback(() => {
		setTema(null);
		const url = new URL(window.location.href);
		if (!url.searchParams.has("tema")) return;
		url.searchParams.delete("tema");
		window.history.replaceState(window.history.state, "", url);
	}, []);
	const leerUnidad = useCallback((unidadId: string) => llamarEstudio<LecturaUnidad>("unidad", { id: unidadId }), []);

	const ultima = useRef(0);
	const leer = useCallback(async () => {
		const esta = ++ultima.current;
		void llamarEstudio<{ areas: { id: string; name: string; archived: boolean }[]; activeAreaId: string | null }>("espacios")
			.then(e => { if (esta === ultima.current) { setEspacios(e.areas); setActivo(e.activeAreaId); } }, () => setEspacios(null));
		try {
			const l = await llamarEstudio<LecturaPlanes>("planes");
			if (esta !== ultima.current) return;
			const encontrado = l.planes.find(p => p.id === id) ?? null;
			setPlan(encontrado);
			setFalta(encontrado === null);
		} catch (e) {
			if (esta !== ultima.current) return;
			setPlan(null);
			setFalta(true);
			setError(e instanceof Error ? e.message : "No se pudo leer el plan.");
		}
	}, [id]);
	useEffect(() => { void leer(); }, [leer]);
	useServerEvent("estudio-changed", () => { void leer(); });
	useServerResync(() => void leer());
	// Descartar el plan propuesto (la propuesta de A2UI) lleva a Inicio, como cuando era un botón de la página.
	useEffect(() => {
		const alDecidir = (e: Event) => {
			const d = (e as CustomEvent<DetalleDeDecision>).detail;
			if (d?.operacion === "descartar-plan" && d.id === id) router.push("/");
		};
		window.addEventListener(EVENTO_DECISION, alDecidir);
		return () => window.removeEventListener(EVENTO_DECISION, alDecidir);
	}, [id, router]);

	const operar = async (fn: (p: PlanLeido) => Promise<unknown>, despues?: (r: unknown) => void) => {
		if (!plan) return;
		setOcupado(true);
		setError(null);
		try {
			const r = await fn(plan);
			despues?.(r);
		} catch (e) {
			setError(e instanceof Error ? e.message : "No se pudo cambiar el plan.");
		}
		await leer();
		setOcupado(false);
	};

	return (
		<div className="relative h-dvh overflow-y-auto font-prose">
			<Suspense fallback={null}><TemaPedido alLeer={setTema} /></Suspense>
			{plan ? (
				<PaginaPlanEstudio
					plan={plan}
					espacios={espacios?.filter(a => !a.archived && a.id !== activo) ?? null}
					favorito={esFavorito(favoritos.favoritos, "plan", plan.id)}
					ocupado={ocupado}
					error={error}
					pestana={pestana}
					alCambiarPestana={cambiarPestana}
					tema={tema}
					alConsumirTema={consumirTema}
					acciones={{
						cambiar: (...ops) => void operar(p => cambiarPlan(p, ...ops)),
						editarObjetivo: (goal) => void operar(p => llamarEstudio("editar-plan", { id: p.id, expectedRevision: p.revision, goal })),
						archivar: () => void operar(p => llamarEstudio("editar-plan", { id: p.id, expectedRevision: p.revision, estado: "archivado" }), () => router.push("/")),
						trabajar: (elementoId) => void operar(p => llamarEstudio<{ id: string }>("trabajar-tema", { planId: p.id, elementoId }), (u) => router.push(rutaUnidad((u as { id: string }).id))),
						moverAEspacio: (areaId) => void operar(p => llamarEstudio("mover-a-espacio", { kind: "plan", id: p.id, areaId })),
						navegar: (ruta) => router.push(ruta),
						alternarFavorito: () => favoritos.alternar({ tipo: "plan", id: plan.id, titulo: plan.objetivo }),
						leerUnidad,
					}}
				/>
			) : (
				<>
					<BandaSuperior className="h-16 items-start pl-8 pt-5" />
					{falta ? (
						<div className="mx-auto max-w-4xl px-8 pt-4">
							{error && <p role="alert" className="mb-2 text-sm text-destructive">{error}</p>}
							<p className="text-muted-foreground">Este plan no está en el espacio activo, o ya se archivó o descartó. Elige su espacio en el menú de la barra lateral.</p>
							<Button variant="link" className="h-auto p-0" onClick={() => router.push("/")}>Ir a Inicio</Button>
						</div>
					) : (
						<p className="mx-auto max-w-4xl px-8 pt-4 text-sm text-muted-foreground" role="status">Cargando…</p>
					)}
				</>
			)}
		</div>
	);
}
