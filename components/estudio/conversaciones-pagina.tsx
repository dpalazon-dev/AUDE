"use client";

/**
 * La página de conversaciones (`/conversaciones`): la lista que antes vivía en la barra lateral, con todo su
 * comportamiento (ticket 03 y 12 de la segunda ronda y harness conversacional): búsqueda por título, sesiones siempre
 * anidadas (plan, unidad, sesión; con su fecha), filtros por actividad y fecha, activas, fijadas y archivadas, y el menú de cada fila
 * (clic derecho, botón de «más» o la tecla de menú) para renombrarla en línea, exportarla como Markdown, resumirla,
 * fijarla, archivarla o borrarla; F2 sobre la fila la renombra. Las piezas son las del núcleo: `RenameRow`,
 * `DeleteSessionDialog`, la ruta de Markdown y el evento `lh:chat-renamed`.
 *
 * `ConversacionesEstudio` es pura (datos dentro, marcado fuera) para que el render estático la fije;
 * `PaginaConversaciones` la conecta con Estudio y el router.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronRightIcon, GraduationCapIcon, ListFilterIcon, Loader2Icon, MessageSquareIcon, MoreHorizontalIcon, QuoteIcon, SearchIcon, TargetIcon, XIcon } from "lucide-react";
import {
	DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
	DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { commitChatRename, downloadChatMarkdown, RenameRow } from "@/components/sidebar";
import { DeleteSessionDialog } from "@/components/delete-session-dialog";
import { useServerEvent, useServerResync } from "@/components/server-events";
import { cn } from "@/lib/utils";
import type { ChatListItem } from "@/src/core";
import {
	ACTIVIDADES, arbolConversaciones, fechaDeSesion, FECHAS, FILTROS_INICIALES, filtrosConversaciones, plegadosGuardados, recordarFiltros, recordarPlegados,
	RUTA_CONVERSACIONES, sesionesDePlan, textosDeSesion,
	type ConversacionLista, type FiltrosConversaciones, type NodoUnidad, type OrigenConversacion,
} from "./conversaciones";
import { llamarEstudio } from "./llamar";
import type { LecturaPlanes } from "./tipos";
import { BandaSuperior, CabeceraPagina, MARCO_LISTA } from "./marco";
import { anidarRamas, ETIQUETA_ESTADO, LINEA_ACTIVA, repartir, SIN_META, useMetaConversaciones, type MetaConversacion } from "./estado-conversaciones";

export { RUTA_CONVERSACIONES };

export interface AccionesConversaciones {
	navegar(ruta: string): void;
	renombrarConversacion(id: string, titulo: string): void;
	exportarConversacion(id: string): void;
	/** Pide ya el resumen de la conversación (tema, qué quedó abierto, qué sigue), sin esperar a la pausa. */
	resumirConversacion(id: string): void;
	/** Abre el diálogo de borrado del núcleo para esa conversación. */
	borrarConversacion(conversacion: ConversacionLista): void;
	/** Cambia un filtro de las conversaciones. */
	cambiarFiltros(filtros: FiltrosConversaciones): void;
	/** Harness conversacional: fija la conversación arriba o la quita de Fijadas. */
	fijarConversacion?(id: string, fijada: boolean): void;
	/** Harness conversacional: la manda a Archivadas o la devuelve a la lista. */
	archivarConversacion?(id: string, archivada: boolean): void;
}

export interface DatosConversaciones {
	/** null mientras carga o si Estudio no responde. */
	conversaciones: ConversacionLista[] | null;
	/** Los planes del espacio activo, para ordenar planes y unidades; null mientras cargan. */
	planes: LecturaPlanes | null;
	ahora?: Date;
	filtros?: FiltrosConversaciones;
	error?: string | null;
}

const ETIQUETA_ACTIVIDAD = Object.fromEntries(ACTIVIDADES.map(a => [a.id, a.etiqueta])) as Record<OrigenConversacion, string>;
const ICONO_ACTIVIDAD = { unidad: GraduationCapIcon, pasaje: QuoteIcon, intento: TargetIcon, libre: MessageSquareIcon } as const;

function IconoActividad({ origen }: { origen: OrigenConversacion }) {
	const Icono = ICONO_ACTIVIDAD[origen];
	return <Icono aria-hidden />;
}

const metaVacia = () => SIN_META;

/** Diseño 1A: giro mientras el tutor trabaja, punto ámbar si te espera; terminada, el icono de su origen (decisión de quien estudia). */
function IconoEstado({ estado, origen }: { estado: MetaConversacion["estado"]; origen: OrigenConversacion }) {
	if (estado === "trabajando") return <Loader2Icon aria-hidden className="animate-spin" data-estado="trabajando" />;
	if (estado === "te-espera") return <span aria-hidden data-estado="te-espera" className="flex size-4 shrink-0 items-center justify-center"><span className="size-2 rounded-full bg-warning" /></span>;
	return <IconoActividad origen={origen} />;
}

/** `RenameRow` del núcleo pide una fila de la lista de sesiones; de una conversación del espacio basta su título y
 * su fecha: sin turno en marcha ni pregunta pendiente, su segunda línea es «hace cuánto». */
export function comoFila(c: ConversacionLista): ChatListItem {
	return {
		id: c.id, title: c.title, createdAt: c.createdAt ?? c.updatedAt, updatedAt: c.updatedAt, kind: "teach", messageCount: 0, phase: "teach",
		pendingQuestion: false, pendingProblem: false, busy: false, compacting: false,
	} as ChatListItem;
}

const claseIcono = "relative flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent aria-pressed:bg-accent aria-pressed:text-foreground";

/** Filtros que recortan la lista. */
const filtrosActivos = (f: FiltrosConversaciones) => f.actividad !== FILTROS_INICIALES.actividad || f.fecha !== FILTROS_INICIALES.fecha;

/** Variante A (elegida por el proyecto el 24-nov-2026): lupa y filtro junto al título, en lugar de un buscador fijo y tres
 * selectores nativos. El filtro abre un menú con actividad y fecha; un punto avisa de que hay filtros puestos. */
export function AccionesConversaciones({ buscando, onBuscar, filtros, onCambiar }: {
	buscando: boolean;
	onBuscar(): void;
	filtros: FiltrosConversaciones;
	onCambiar(filtros: FiltrosConversaciones): void;
}) {
	const activos = filtrosActivos(filtros);
	return (
		<div className="flex shrink-0 items-center gap-0.5">
			<button type="button" onClick={onBuscar} aria-pressed={buscando} aria-label="Buscar conversaciones" title="Buscar conversaciones" data-testid="lupa-conversaciones" className={claseIcono}>
				<SearchIcon className="size-4" />
			</button>
			<DropdownMenu>
				<DropdownMenuTrigger
					aria-label={activos ? "Filtrar conversaciones (hay filtros puestos)" : "Filtrar conversaciones"}
					title="Filtrar"
					data-testid="filtro-conversaciones"
					data-filtros-activos={activos || undefined}
					className={claseIcono}
				>
					<ListFilterIcon className="size-4" />
					{activos && <span aria-hidden className="absolute right-1 top-1 size-1.5 rounded-full bg-primary" />}
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="w-52">
					<DropdownMenuLabel className="text-xs text-muted-foreground">Actividad</DropdownMenuLabel>
					<DropdownMenuRadioGroup value={filtros.actividad} onValueChange={(v) => onCambiar({ ...filtros, actividad: v as FiltrosConversaciones["actividad"] })}>
						<DropdownMenuRadioItem value="toda">Toda</DropdownMenuRadioItem>
						{ACTIVIDADES.map(a => <DropdownMenuRadioItem key={a.id} value={a.id}>{a.etiqueta}</DropdownMenuRadioItem>)}
					</DropdownMenuRadioGroup>
					<DropdownMenuSeparator />
					<DropdownMenuLabel className="text-xs text-muted-foreground">Fecha</DropdownMenuLabel>
					<DropdownMenuRadioGroup value={filtros.fecha} onValueChange={(v) => onCambiar({ ...filtros, fecha: v as FiltrosConversaciones["fecha"] })}>
						{FECHAS.map(f => <DropdownMenuRadioItem key={f.id} value={f.id}>{f.etiqueta}</DropdownMenuRadioItem>)}
					</DropdownMenuRadioGroup>
					{activos && <>
						<DropdownMenuSeparator />
						<DropdownMenuItem onSelect={() => onCambiar({ ...filtros, actividad: FILTROS_INICIALES.actividad, fecha: FILTROS_INICIALES.fecha })}>Quitar filtros</DropdownMenuItem>
					</>}
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
}

/** Los filtros puestos, como fichas que se quitan con ✕; sin filtros no ocupa nada. */
export function FichasFiltros({ filtros, onCambiar }: { filtros: FiltrosConversaciones; onCambiar(filtros: FiltrosConversaciones): void }) {
	const fichas: { clave: string; etiqueta: string; quitar(): void }[] = [];
	if (filtros.actividad !== FILTROS_INICIALES.actividad) {
		fichas.push({ clave: "actividad", etiqueta: ETIQUETA_ACTIVIDAD[filtros.actividad as OrigenConversacion], quitar: () => onCambiar({ ...filtros, actividad: FILTROS_INICIALES.actividad }) });
	}
	if (filtros.fecha !== FILTROS_INICIALES.fecha) {
		fichas.push({ clave: "fecha", etiqueta: FECHAS.find(f => f.id === filtros.fecha)?.etiqueta ?? filtros.fecha, quitar: () => onCambiar({ ...filtros, fecha: FILTROS_INICIALES.fecha }) });
	}
	if (fichas.length === 0) return null;
	return (
		<div className="flex flex-wrap gap-1.5 pb-2" data-testid="fichas-filtros">
			{fichas.map(f => (
				<span key={f.clave} data-ficha-filtro={f.clave} className="inline-flex items-center gap-0.5 rounded-full bg-accent py-0.5 pl-2.5 pr-1 text-xs text-foreground">
					{f.etiqueta}
					<button type="button" onClick={f.quitar} aria-label={`Quitar el filtro ${f.etiqueta}`} className="anillo-foco rounded-full p-0.5 text-muted-foreground hover:text-foreground">
						<XIcon className="size-3" />
					</button>
				</span>
			))}
		</div>
	);
}

/** Un grupo plegable del árbol: botón con chevron, nombre y número de sesiones; su contenido, con una línea guía
 * a la izquierda. `forzado` lo mantiene desplegado (búsqueda) y deja el botón sin efecto. */
function Pliegue({ clave, nivel, etiqueta, total, plegado, forzado, onAlternar, children }: {
	clave: string; nivel: 0 | 1; etiqueta: string; total: number; plegado: boolean; forzado: boolean; onAlternar(): void; children: ReactNode;
}) {
	const id = useId();
	const cerrado = plegado && !forzado;
	return (
		<div data-pliegue={clave} data-nivel-arbol={nivel} className={nivel === 0 ? "mb-2" : undefined}>
			<button
				type="button"
				aria-expanded={!cerrado}
				aria-controls={id}
				disabled={forzado}
				onClick={onAlternar}
				title={etiqueta}
				className={cn(
					"anillo-foco flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left hover:bg-accent/60 disabled:hover:bg-transparent",
					nivel === 0 ? "text-base font-semibold text-foreground" : "text-sm text-foreground",
				)}
			>
				<ChevronRightIcon aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform", !cerrado && "rotate-90")} />
				<span className="min-w-0 flex-1 truncate">{etiqueta}</span>
				<span className="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">{total} {total === 1 ? "sesión" : "sesiones"}</span>
			</button>
			<div id={id} hidden={cerrado} className="ml-[15px] border-l border-border pl-1.5">{children}</div>
		</div>
	);
}

export function ConversacionesEstudio({
	conversaciones, planes, ahora, filtros = FILTROS_INICIALES, error, acciones, ruta = RUTA_CONVERSACIONES, meta = metaVacia,
}: DatosConversaciones & {
	acciones: AccionesConversaciones;
	/** La ruta abierta, para marcar la conversación que está a la vista. */
	ruta?: string;
	/** Estado en vivo y marcas de cada conversación (núcleo). */
	meta?: (id: string) => MetaConversacion;
}) {
	/** La conversación con su menú abierto y la que se está renombrando en su fila. */
	const [menu, setMenu] = useState<string | null>(null);
	const [renombrando, setRenombrando] = useState<string | null>(null);
	/** «Renombrar» desde el menú: el campo aparece cuando el menú ya ha cerrado, o su foco devuelto al botón lo cerraría. */
	const renombrarAlCerrar = useRef<string | null>(null);
	// Harness conversacional (diseño 1A): búsqueda, Fijadas arriba y Archivadas aparte; el resto, en los grupos de siempre.
	const [busqueda, setBusqueda] = useState("");
	// Variante A de los filtros (24-nov-2026): el buscador solo se ve tras pulsar la lupa o mientras tiene texto.
	const [buscando, setBuscando] = useState(false);
	const [verArchivadas, setVerArchivadas] = useState(false);
	const reparto = conversaciones ? repartir(conversaciones, meta, busqueda) : null;
	const ahoraActual = ahora ?? new Date();
	const arbol = reparto ? arbolConversaciones(reparto.resto, filtros, { ahora: ahoraActual, planes }) : null;
	const hayArbol = arbol !== null && (arbol.planes.length > 0 || arbol.unidadesSinPlan.length > 0 || arbol.otras.length > 0);
	// Grupos plegados: se recuerdan en este navegador; se leen al montar porque el servidor no ve el almacenamiento.
	const [plegados, setPlegados] = useState<ReadonlySet<string>>(new Set());
	useEffect(() => { setPlegados(plegadosGuardados()); }, []);
	const alternar = (clave: string) => {
		const siguiente = new Set(plegados);
		if (!siguiente.delete(clave)) siguiente.add(clave);
		setPlegados(siguiente);
		recordarPlegados(siguiente);
	};
	// Con búsqueda no se esconde nada: lo que se busca no puede quedar dentro de un grupo plegado.
	const buscandoTexto = busqueda.trim() !== "";
	const pliegue = (clave: string, nivel: 0 | 1, etiqueta: string, total: number, hijos: ReactNode) => (
		<Pliegue key={clave} clave={clave} nivel={nivel} etiqueta={etiqueta} total={total} plegado={plegados.has(clave)} forzado={buscandoTexto} onAlternar={() => alternar(clave)}>{hijos}</Pliegue>
	);
	const unidad = (u: NodoUnidad, planId: string | null) => pliegue(`u:${planId ?? "-"}/${u.id}`, 1, u.titulo, u.sesiones.length,
		<ul>{anidarRamas(u.sesiones, meta).map(({ conversacion: c, nivel }) => fila(c, { nivel }))}</ul>);

	/** Una fila de conversación: en Activas, Fijadas, el árbol o Archivadas; `nivel` sangra las ramas bajo su origen y
	 * `conRuta` añade «Plan › Unidad» (en el árbol ya lo dicen los grupos). */
	const fila = (c: ConversacionLista, { nivel = 0, activa = false, conRuta = false }: { nivel?: number; activa?: boolean; conRuta?: boolean } = {}) => {
		const t = textosDeSesion(c, ahoraActual);
		const camino = [c.plan?.objetivo, c.unidad?.titulo].filter(Boolean).join(" › ");
		const fecha = <time dateTime={fechaDeSesion(c)}>{t.fecha}</time>;
		return (
		<li key={c.id} className="group/fila relative" style={nivel > 0 ? { paddingLeft: `${nivel * 16}px` } : undefined} data-nivel-rama={nivel || undefined}>
			{renombrando === c.id ? (
				<RenameRow
					chat={comoFila(c)}
					onCommit={(titulo) => {
						setRenombrando(null);
						if (titulo.trim() && titulo.trim() !== c.title) acciones.renombrarConversacion(c.id, titulo);
					}}
					onCancel={() => setRenombrando(null)}
				/>
			) : <>
				<button
					type="button"
					data-active={ruta === `/chat/${c.id}`}
					onClick={() => acciones.navegar(`/chat/${c.id}`)}
					onContextMenu={(e) => { e.preventDefault(); setMenu(c.id); }}
					onKeyDown={(e) => {
						// F2 renombra la fila enfocada, no la conversación abierta en la cabecera.
						if (e.key === "F2" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
							e.preventDefault();
							setRenombrando(c.id);
						}
						// La tecla de menú y Mayús+F10 abren el menú de la fila, como el clic derecho.
						if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey)) {
							e.preventDefault();
							setMenu(c.id);
						}
					}}
					data-testid="conversacion"
					data-conversacion={c.id}
					data-actividad={c.origen}
					title={c.unidad ? `${ETIQUETA_ACTIVIDAD[c.origen]}: ${c.unidad.titulo}` : ETIQUETA_ACTIVIDAD[c.origen]}
					className={cn(
						"anillo-foco flex w-full items-center gap-3 rounded-lg px-3 py-2 pr-11 text-left text-base text-foreground hover:bg-accent data-[active=true]:bg-accent [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground",
						activa && "py-2.5",
					)}
				>
					<IconoEstado estado={meta(c.id).estado} origen={c.origen} />
					<span className="grid min-w-0 flex-1">
						<span className="truncate"><span className="sr-only">{ETIQUETA_ACTIVIDAD[c.origen]}{meta(c.id).estado !== "terminada" ? ` (${ETIQUETA_ESTADO[meta(c.id).estado]})` : ""}: </span>{t.fechaEsPrincipal ? fecha : t.principal}</span>
						{((conRuta && camino) || !t.fechaEsPrincipal) && (
							<span className="flex min-w-0 justify-between gap-3 text-xs text-muted-foreground">
								{conRuta && camino && <span className="truncate" title={camino}>{camino}</span>}
								{!t.fechaEsPrincipal && <span className="shrink-0 tabular-nums">{fecha}</span>}
							</span>
						)}
						{activa && meta(c.id).estado !== "terminada" && <span aria-hidden className="truncate text-xs text-muted-foreground">{LINEA_ACTIVA[meta(c.id).estado as Exclude<MetaConversacion["estado"], "terminada">]}</span>}
					</span>
				</button>
				<DropdownMenu open={menu === c.id} onOpenChange={(abierto) => setMenu(abierto ? c.id : null)}>
					<DropdownMenuTrigger asChild>
						<button
							type="button"
							aria-label={`Más acciones de «${c.title}»`}
							title="Más acciones"
							data-testid="conversacion-mas"
							className={cn(claseIcono, "absolute right-2 top-1/2 -translate-y-1/2 opacity-0 focus-visible:opacity-100 group-hover/fila:opacity-100 data-[state=open]:opacity-100")}
						>
							<MoreHorizontalIcon className="size-4" />
						</button>
					</DropdownMenuTrigger>
					<DropdownMenuContent
						side="bottom"
						align="end"
						className="w-56 font-prose"
						data-testid="menu-conversacion"
						onCloseAutoFocus={(e) => {
							const id = renombrarAlCerrar.current;
							renombrarAlCerrar.current = null;
							if (id) { e.preventDefault(); setRenombrando(id); }
						}}
					>
						<DropdownMenuItem onSelect={() => { renombrarAlCerrar.current = c.id; }}>
							Renombrar<DropdownMenuShortcut>F2</DropdownMenuShortcut>
						</DropdownMenuItem>
						<DropdownMenuItem onSelect={() => acciones.exportarConversacion(c.id)}>Exportar como Markdown</DropdownMenuItem>
						<DropdownMenuItem onSelect={() => acciones.resumirConversacion(c.id)}>Resumir ahora</DropdownMenuItem>
						{acciones.fijarConversacion && <DropdownMenuItem onSelect={() => acciones.fijarConversacion?.(c.id, !meta(c.id).fijada)}>{meta(c.id).fijada ? "Quitar de fijadas" : "Fijar arriba"}</DropdownMenuItem>}
						{acciones.archivarConversacion && <DropdownMenuItem onSelect={() => acciones.archivarConversacion?.(c.id, !meta(c.id).archivada)}>{meta(c.id).archivada ? "Sacar de archivadas" : "Archivar"}</DropdownMenuItem>}
						<DropdownMenuSeparator />
						<DropdownMenuItem variant="destructive" onSelect={() => acciones.borrarConversacion(c)}>Borrar…</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</>}
		</li>
		);
	};

	return (
		<div className={`${MARCO_LISTA} font-prose`} data-testid="conversaciones-pagina">
			<CabeceraPagina
				titulo="Conversaciones"
				descripcion="Las que has tenido con el tutor en este espacio."
				acciones={conversaciones && conversaciones.length > 0 && (
					<AccionesConversaciones
						buscando={buscando || busqueda !== ""}
						onBuscar={() => {
							if (buscando || busqueda !== "") { setBusqueda(""); setBuscando(false); } else setBuscando(true);
						}}
						filtros={filtros}
						onCambiar={acciones.cambiarFiltros}
					/>
				)}
			/>
			{error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
			<div className="mt-6" data-tutorial="conversaciones-lista">
				{conversaciones === null ? (
					<p className="text-sm text-muted-foreground" role="status">Cargando…</p>
				) : conversaciones.length === 0 ? (
					<p className="text-sm text-muted-foreground">Aún no hay conversaciones en este espacio.</p>
				) : <>
					{(buscando || busqueda !== "") && (
						<div className="pb-3">
							<div className="flex h-9 items-center gap-2 rounded-lg border border-border bg-background px-3 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background">
								<SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
								<input
									type="search"
									autoFocus
									value={busqueda}
									onChange={(e) => setBusqueda(e.target.value)}
									onBlur={() => { if (!busqueda) setBuscando(false); }}
									onKeyDown={(e) => {
										if (e.key !== "Escape") return;
										e.preventDefault(); e.stopPropagation();
										setBusqueda(""); setBuscando(false);
									}}
									placeholder="Buscar por título"
									aria-label="Buscar conversaciones por título"
									data-testid="buscar-conversaciones"
									className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
								/>
							</div>
						</div>
					)}
					<FichasFiltros filtros={filtros} onCambiar={acciones.cambiarFiltros} />
					{reparto && reparto.activas.length > 0 && (
						<div className="mb-4" data-testid="conversaciones-activas">
							<p className="truncate px-3 pb-1 pt-2 text-sm text-muted-foreground">Activas</p>
							<ul>{reparto.activas.map(c => fila(c, { activa: true, conRuta: true }))}</ul>
						</div>
					)}
					{reparto && reparto.fijadas.length > 0 && (
						<div className="mb-4" data-testid="conversaciones-fijadas">
							<p className="truncate px-3 pb-1 pt-2 text-sm text-muted-foreground">Fijadas</p>
							<ul>{anidarRamas(reparto.fijadas, meta).map(({ conversacion: c, nivel }) => fila(c, { nivel, conRuta: true }))}</ul>
						</div>
					)}
					{!hayArbol && reparto?.fijadas.length === 0 && reparto?.activas.length === 0 && <p className="px-3 pt-1 text-sm text-muted-foreground">{busqueda.trim() ? "Ninguna conversación con ese título." : "Ninguna conversación con estos filtros."}</p>}
					{arbol && hayArbol && (
						<div className="mb-4" data-testid="conversaciones-arbol">
							{arbol.planes.map(p => pliegue(`p:${p.id}`, 0, p.objetivo, sesionesDePlan(p), <>
								{p.sesiones.length > 0 && <ul>{anidarRamas(p.sesiones, meta).map(({ conversacion: c, nivel }) => fila(c, { nivel }))}</ul>}
								{p.unidades.map(u => unidad(u, p.id))}
							</>))}
							{arbol.unidadesSinPlan.length > 0 && pliegue("sin-plan", 0, "Unidades sin plan", arbol.unidadesSinPlan.reduce((n, u) => n + u.sesiones.length, 0),
								arbol.unidadesSinPlan.map(u => unidad(u, null)))}
							{arbol.otras.length > 0 && pliegue("otras", 0, "Otras conversaciones", arbol.otras.length,
								<ul>{anidarRamas(arbol.otras, meta).map(({ conversacion: c, nivel }) => fila(c, { nivel }))}</ul>)}
						</div>
					)}
					{reparto && reparto.archivadas.length > 0 && (
						<div className="mb-4" data-testid="conversaciones-archivadas">
							<button
								type="button"
								aria-expanded={verArchivadas || busqueda.trim() !== ""}
								onClick={() => setVerArchivadas(v => !v)}
								className="anillo-foco w-full rounded-md px-3 pb-1 pt-2 text-left text-sm text-muted-foreground underline-offset-2 hover:underline"
							>
								Archivadas ({reparto.archivadas.length})
							</button>
							{(verArchivadas || busqueda.trim() !== "") && <ul>{reparto.archivadas.map(c => fila(c, { conRuta: true }))}</ul>}
						</div>
					)}
				</>}
			</div>
		</div>
	);
}

/** La página conectada: lee conversaciones, planes y el espacio activo de Estudio y se refresca con los avisos del
 * servidor; renombrar, exportar, resumir, fijar, archivar y borrar son las operaciones de siempre. */
export function PaginaConversaciones() {
	const router = useRouter();
	const [conversaciones, setConversaciones] = useState<ConversacionLista[] | null>(null);
	const [planes, setPlanes] = useState<LecturaPlanes | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [borrando, setBorrando] = useState<ConversacionLista | null>(null);
	const [filtros, setFiltros] = useState<FiltrosConversaciones>(FILTROS_INICIALES);
	// Como la preferencia de la barra del núcleo: se lee al montar, porque el servidor no ve el almacenamiento.
	useEffect(() => { setFiltros(filtrosConversaciones()); }, []);
	const cambiarFiltros = useCallback((siguientes: FiltrosConversaciones) => { recordarFiltros(siguientes); setFiltros(siguientes); }, []);
	const meta = useMetaConversaciones();

	const leer = useCallback(async () => {
		try {
			// Los planes van aparte: si su lectura falla, las conversaciones siguen.
			const plan = llamarEstudio<LecturaPlanes>("planes").then(setPlanes, () => setPlanes(null));
			setConversaciones(await llamarEstudio<ConversacionLista[]>("conversaciones"));
			await plan;
		} catch {
			setConversaciones(prev => prev ?? []);
		}
	}, []);

	const pendiente = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const leerPronto = useCallback(() => {
		if (pendiente.current) clearTimeout(pendiente.current);
		pendiente.current = setTimeout(() => { pendiente.current = undefined; void leer(); }, 250);
	}, [leer]);
	useEffect(() => () => { if (pendiente.current) clearTimeout(pendiente.current); }, []);
	useEffect(() => { void leer(); }, [leer]);
	useServerEvent("chats-changed", leerPronto);
	useServerEvent("turn-settled", leerPronto);
	useServerEvent("estudio-changed", () => { leerPronto(); });
	useServerResync(() => void leer());
	// Renombrar desde la cabecera del chat, desde esta lista o desde otra pieza: el título cambia al momento.
	useEffect(() => {
		const renombrada = (e: Event) => {
			const { id, title } = (e as CustomEvent<{ id: string; title: string }>).detail;
			setConversaciones(prev => prev?.map(c => (c.id === id ? { ...c, title } : c)) ?? prev);
		};
		window.addEventListener("lh:chat-renamed", renombrada);
		return () => window.removeEventListener("lh:chat-renamed", renombrada);
	}, []);

	/** Como en la barra del núcleo: fuera de la lista al momento. */
	const borrada = useCallback((id: string, _modo: unknown, graphRevision: number) => {
		setBorrando(null);
		setConversaciones(prev => prev?.filter(c => c.id !== id) ?? prev);
		window.dispatchEvent(new CustomEvent("lh:graph-revision", { detail: { revision: graphRevision } }));
	}, []);

	const resumir = useCallback(async (id: string) => {
		setError(null);
		try { await llamarEstudio("resumir-conversacion", { chatId: id }); }
		catch (e) { setError(e instanceof Error ? e.message : "No se pudo completar la acción."); }
		await leer();
	}, [leer]);
	/** Fijar y archivar viven en el registro del núcleo; la lista se refresca con chats-changed. */
	const marcar = useCallback(async (id: string, marcas: { pinned?: boolean; archived?: boolean }) => {
		setError(null);
		try {
			const res = await fetch(`/api/chats/${encodeURIComponent(id)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(marcas) });
			if (!res.ok) throw new Error();
		} catch {
			setError("No se pudo cambiar la conversación.");
		}
	}, []);

	return (
		<div className="relative h-dvh overflow-y-auto font-prose">
			<BandaSuperior />
			<ConversacionesEstudio
				conversaciones={conversaciones}
				planes={planes}
				filtros={filtros}
				error={error}
				meta={meta}
				acciones={{
					navegar: (destino) => router.push(destino),
					renombrarConversacion: (id, titulo) => void commitChatRename(id, titulo),
					exportarConversacion: (id) => downloadChatMarkdown(id),
					resumirConversacion: (id) => void resumir(id),
					borrarConversacion: (c) => setBorrando(c),
					cambiarFiltros,
					fijarConversacion: (id, fijada) => void marcar(id, { pinned: fijada }),
					archivarConversacion: (id, archivada) => void marcar(id, { archived: archivada }),
				}}
			/>
			<DeleteSessionDialog chat={borrando} onClose={() => setBorrando(null)} onDeleted={borrada} />
		</div>
	);
}
