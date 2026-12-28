"use client";

/**
 * La barra lateral del armazón de estudio (ADR 0001, ticket 01), con el diseño de la referencia de quien estudia:
 *
 * Poda del 16-dic-2026 (D3 y D5, «Mínima interfaz, máxima claridad»; spec del rediseño del chat, puntos 11 y 12):
 *
 * - Cabecera: el espacio activo (inicial en un cuadrado, nombre y chevrón) como menú de espacios.
 * - «Nueva conversación», la primera acción, y el buscador de la paleta con su atajo (⌘K, ticket 08).
 * - La navegación diaria: Inicio, Pendiente (solo mientras hay algo: funde «Por decidir» y las Recomendaciones),
 *   Planes (con el árbol de cada plan: sus temas en orden, hasta cuatro y «Ver todo»), Biblioteca y Cuadernos.
 * - «Recientes»: las últimas conversaciones, sin icono por fila, con «Ver más» hacia la página de Conversaciones.
 * - «Más»: Progreso y Conocimiento, solo cuando tienen contenido.
 * - Favoritos: planes, documentos y cuadernos marcados (`favoritos.ts`), plegable; sin ninguno, no se pinta.
 * - Abajo, Ajustes; la actividad en segundo plano solo aparece mientras hay procesos en marcha.
 *
 * Lo que espera a quien estudia lo dice un punto o un número junto a su entrada (repasos de hoy en Inicio,
 * decisiones y recomendaciones por ver en Pendiente, una conversación que espera respuesta); sin nada, no hay nada.
 * Plegable a iconos con ⌘B (el núcleo despacha el atajo) o con un clic en el asa de su borde derecho, que también
 * cambia el ancho (asa-barra.tsx), o con su botón junto al espacio.
 *
 * `BarraLateralEstudio` es pura (datos dentro, marcado fuera) para que el render estático la fije; `BarraLateral` la
 * conecta con Estudio y el router.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
	BellIcon, ChartLineIcon, CheckIcon, ChevronDownIcon, ChevronUpIcon, FileTextIcon, HomeIcon, LayersIcon, LibraryBigIcon,
	MoreHorizontalIcon, NetworkIcon, NotebookIcon, SearchIcon, SettingsIcon, SquarePenIcon, StarIcon,
} from "lucide-react";
import {
	DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
	Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarHeader, SidebarMenu,
	SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger,
} from "@/components/ui/sidebar";
import { ActivitySection, toBlobs, useActivity, type ActivityFeed } from "@/components/activity-dock";
import { bindingForAction, formatBinding, kbdEventForAction } from "@/src/core";
import { useSettingsDialog } from "@/components/settings/settings-dialog.tsx";
import { useServerEvent, useServerResync } from "@/components/server-events";
import { useOptionalInteractionLayers } from "@/components/interaction-layers";
import { cn } from "@/lib/utils";
import { partirTitulo } from "./unidad";
import { llamarEstudio } from "./llamar";
import type { ElementoPlan, LecturaGrafo, LecturaInicio, LecturaPlanes, PlanLeido } from "./tipos";
import { rutaPlan } from "./plan";
import { RUTA_PLANES } from "./planes";
import { RUTA_CONVERSACIONES, RUTA_NUEVA_CONVERSACION } from "./conversaciones";
import { usePorDecidir } from "./por-decidir";
import { RUTA_RECOMENDACIONES, useRecomendaciones } from "./recomendacion-vigente";
import { conProgreso, pendiente as pendienteDe, recientes as recientesDe, repasosDeHoy, type FilaReciente } from "./avisos-barra";
import { useMetaConversaciones } from "./estado-conversaciones";
import type { ConversacionLista } from "./conversaciones";
import { RUTA_BIBLIOTECA } from "./documentos";
import { RUTA_CUADERNOS } from "./cuadernos";
import { RUTA_CONOCIMIENTO } from "./conocimiento-ruta";
import { rutaFavorito, useFavoritos, type Favorito } from "./favoritos";
import { planesDesplegados, recordarPlanesDesplegados, recordarPlegadas, seccionesPlegadas, type IdSeccion } from "./secciones";
import { AsaAnchoBarra, ProveedorAncho, useEstadoAncho } from "./asa-barra";

export interface Espacio {
	id: string;
	name: string;
	archived: boolean;
	revision?: number;
}

export interface DatosBarraLateral {
	/** null mientras carga o si Estudio no responde. */
	espacios: { areas: Espacio[]; activeAreaId: string | null } | null;
	/** Los planes del espacio activo; null mientras carga o si Estudio no responde. */
	planes: LecturaPlanes | null;
	ruta: string;
	/** El error de la última operación de espacios, si falló. */
	error?: string | null;
	/** El atajo de la paleta como se muestra («Ctrl+K», «⌘K»). */
	atajoPaleta?: string;
	/** Las secciones plegadas; las demás, desplegadas. */
	plegadas?: readonly IdSeccion[];
	/** «Pendiente»: se enseña mientras haya decisiones por tomar o recomendaciones vigentes, y avisa con cuántas esperan. */
	pendiente?: { visible: boolean; avisos: number };
	/** Las últimas conversaciones del espacio; sin ninguna, no se pinta «Recientes». */
	recientes?: { filas: readonly FilaReciente[]; hayMas: boolean };
	/** Cuántos repasos vencen hoy: un punto junto a Inicio; con cero, nada. */
	repasosHoy?: number;
	/** Progreso y Conocimiento viven bajo «Más» y solo se enseñan con contenido (o si es la página abierta). */
	conProgreso?: boolean;
	conConocimiento?: boolean;
	/** Los favoritos marcados, en el orden en que se marcaron. */
	favoritos?: readonly Favorito[];
	/** Los planes del árbol que quien estudia desplegó o plegó a mano; el resto, por defecto (el primero, desplegado). */
	desplegados?: Readonly<Record<string, boolean>>;
	/** Los procesos en segundo plano; por defecto, los del núcleo. */
	actividad?: ActivityFeed;
}

export interface AccionesBarraLateral {
	elegirEspacio(id: string | null): void;
	crearEspacio(nombre: string): void;
	renombrarEspacio(id: string, nombre: string): void;
	archivarEspacio(id: string): void;
	/** Devuelve un espacio archivado a la lista de espacios. */
	recuperarEspacio(id: string): void;
	/** Asigna al espacio activo las unidades, planes, documentos, cuadernos y conversaciones que no tienen ninguno. */
	traerSinEspacio(): void;
	abrirAjustes(): void;
	navegar(ruta: string): void;
	abrirPaleta(): void;
	/** Pliega una sección desplegada o despliega una plegada. */
	alternarSeccion(seccion: IdSeccion): void;
	/** Despliega (`true`) o pliega (`false`) un plan del árbol. */
	alternarPlan?(id: string, desplegar: boolean): void;
}

export const RUTA_PROGRESO = "/progreso";
export { RUTA_NUEVA_CONVERSACION };
/** Cuántos temas de un plan enseña su árbol antes de «Ver todo». */
export const MAXIMO_TEMAS_ARBOL = 4;

/** Pantallas dedicadas (ticket 06): practicar y un intento ocupan la ventana, sin barra lateral. */
export const sinBarraLateral = (ruta: string | null): boolean => ruta !== null && /^\/(practicar|intento)\//.test(ruta);

const rutaUnidad = (id: string) => `/unidad/${id}`;
/** A dónde lleva un tema del árbol: su unidad si ya la tiene; si no, la página del plan desplazada a ese tema
 * (`?tema=`: la página lo centra y lo resalta un momento), donde se trabaja. */
const rutaTema = (plan: PlanLeido, tema: ElementoPlan) => (tema.unidad ? rutaUnidad(tema.unidad.id) : `${rutaPlan(plan.id)}?tema=${encodeURIComponent(tema.id)}`);

/** Los temas que enseña el árbol de un plan: los cuatro primeros, en el orden del plan. Si la unidad abierta es otra
 * posterior, ocupa el último sitio: lo abierto siempre se ve. `masTemas`: hay más y se ofrece «Ver todo». */
export function temasDelArbol(plan: Pick<PlanLeido, "elementos">, ruta: string, maximo = MAXIMO_TEMAS_ARBOL): { visibles: ElementoPlan[]; masTemas: boolean } {
	const temas = plan.elementos.filter(e => e.tipo === "tema");
	const visibles = temas.slice(0, maximo);
	const abierto = temas.findIndex(t => t.unidad && ruta === rutaUnidad(t.unidad.id));
	if (abierto >= maximo) visibles[maximo - 1] = temas[abierto]!;
	return { visibles, masTemas: temas.length > maximo };
}

type Edicion = { modo: "crear" } | { modo: "renombrar"; id: string; nombre: string } | null;

/** Filas de la navegación principal, en la escala del tema: 32 px de alto, texto de 14 px e iconos de 16 px. Plegada la barra a iconos, solo el icono, centrado. */
const FILA = "h-8 hover:bg-foreground/[0.04] data-[active=true]:bg-foreground/[0.06] gap-2.5 rounded-md px-2.5 text-base [&>svg]:size-4 group-data-[collapsible=icon]:justify-center";
/** Las filas del árbol de un plan: un escalón por debajo, 32 px y texto de 13 px. */
const FILA_TEMA = "h-8 hover:bg-foreground/[0.04] data-[active=true]:bg-foreground/[0.06] gap-2.5 rounded-md px-3 text-sm [&>svg]:size-3.5";
/** Una fila de «Recientes»: 14 px y sin icono. */
const FILA_RECIENTE = "h-8 hover:bg-foreground/[0.04] data-[active=true]:bg-foreground/[0.06] gap-2 rounded-md px-2.5 text-base";
/** El rótulo de un grupo de la barra («Recientes», «Más»). */
const ROTULO_GRUPO = "truncate px-2.5 pb-1 text-sm text-muted-foreground group-data-[collapsible=icon]:hidden";
/** Las filas de favoritos. */
const FILA_FAVORITO = "h-8 hover:bg-foreground/[0.04] data-[active=true]:bg-foreground/[0.06] gap-2.5 rounded-md px-2.5 text-base [&>svg]:size-4 group-data-[collapsible=icon]:justify-center";
/** El texto de una fila se esconde con la barra plegada a iconos. */
const ETIQUETA = "truncate group-data-[collapsible=icon]:hidden";

export function BarraLateralEstudio({
	espacios, planes, ruta, error, atajoPaleta = "Ctrl+K", plegadas = [], pendiente = { visible: false, avisos: 0 }, recientes = { filas: [], hayMas: false },
	repasosHoy = 0, conProgreso: hayProgreso = false, conConocimiento = false, favoritos = [], desplegados = {}, actividad, acciones,
}: DatosBarraLateral & { acciones: AccionesBarraLateral }) {
	const [edicion, setEdicion] = useState<Edicion>(null);
	/** Al elegir «Nuevo» o «Renombrar», el menú no devuelve el foco a su botón: va al campo. */
	const editarAlCerrar = useRef(false);
	const visibles = espacios?.areas.filter(a => !a.archived) ?? [];
	const archivados = espacios?.areas.filter(a => a.archived) ?? [];
	const activo = visibles.find(a => a.id === espacios?.activeAreaId) ?? null;
	const nombre = espacios === null ? "Estudio" : activo?.name ?? "Todos los espacios";
	const { feed: feedNucleo } = useActivity();
	const feed = actividad ?? feedNucleo;
	const hayActividad = toBlobs(feed).length > 0;
	const favoritosPlegados = plegadas.includes("favoritos");
	const enProgreso = ruta.startsWith(RUTA_PROGRESO);
	const enConocimiento = ruta.startsWith(RUTA_CONOCIMIENTO);
	const verProgreso = hayProgreso || enProgreso;
	const verConocimiento = conConocimiento || enConocimiento;
	const enPendiente = ruta.startsWith(RUTA_RECOMENDACIONES);

	return (
		<Sidebar collapsible="icon" className="border-r border-sidebar-border font-prose [&_[data-slot=sidebar-inner]]:bg-[color-mix(in_oklab,var(--foreground)_2.5%,var(--background))]">
			<SidebarHeader className="lh-drag gap-0 px-5 pb-0 pt-[26px] group-data-[collapsible=icon]:px-1.5">
				{edicion ? (
					<CampoEspacio
						inicial={edicion.modo === "renombrar" ? edicion.nombre : ""}
						etiqueta={edicion.modo === "crear" ? "Nombre del espacio nuevo" : "Nuevo nombre del espacio"}
						onAceptar={(valor) => {
							if (edicion.modo === "crear") acciones.crearEspacio(valor);
							else acciones.renombrarEspacio(edicion.id, valor);
							setEdicion(null);
						}}
						onCancelar={() => setEdicion(null)}
					/>
				) : (
					<div className="flex items-center justify-between gap-2 px-2 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-2 group-data-[collapsible=icon]:px-0">
						<DropdownMenu>
							<DropdownMenuTrigger asChild disabled={espacios === null}>
								<SidebarMenuButton
									data-testid="menu-espacio"
									tooltip={nombre}
									className="h-8 w-auto min-w-0 justify-start gap-2.5 rounded-[10px] p-0 text-base font-semibold hover:bg-transparent data-[state=open]:bg-transparent group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:justify-center"
								>
									<span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-primary text-lg font-semibold text-primary-foreground">
										{nombre.charAt(0).toLocaleUpperCase("es")}
									</span>
									<span className="truncate group-data-[collapsible=icon]:hidden">{nombre}</span>
									<ChevronDownIcon aria-hidden className="-ml-2 size-4 shrink-0 text-muted-foreground group-data-[collapsible=icon]:hidden" />
								</SidebarMenuButton>
							</DropdownMenuTrigger>
							<DropdownMenuContent
								className="w-60 font-prose"
								align="start"
								onCloseAutoFocus={(e) => {
									if (editarAlCerrar.current) e.preventDefault();
									editarAlCerrar.current = false;
								}}
							>
								<DropdownMenuLabel className="text-xs text-muted-foreground">Espacios</DropdownMenuLabel>
								{visibles.map(a => (
									<DropdownMenuItem key={a.id} onSelect={() => acciones.elegirEspacio(a.id)}>
										<span className="flex-1 truncate">{a.name}</span>
										{a.id === activo?.id && <CheckIcon className="size-4" />}
									</DropdownMenuItem>
								))}
								<DropdownMenuItem onSelect={() => acciones.elegirEspacio(null)}>
									<span className="flex-1">Todos</span>
									{activo === null && <CheckIcon className="size-4" />}
								</DropdownMenuItem>
								<DropdownMenuSeparator />
								<DropdownMenuItem onSelect={() => { editarAlCerrar.current = true; setEdicion({ modo: "crear" }); }}>
									Nuevo espacio…
								</DropdownMenuItem>
								{activo && <>
									<DropdownMenuItem onSelect={() => { editarAlCerrar.current = true; setEdicion({ modo: "renombrar", id: activo.id, nombre: activo.name }); }}>
										Renombrar «{activo.name}»…
									</DropdownMenuItem>
									<DropdownMenuItem onSelect={acciones.traerSinEspacio}>Traer aquí lo que no tiene espacio</DropdownMenuItem>
									<DropdownMenuItem onSelect={() => acciones.archivarEspacio(activo.id)}>
										Archivar «{activo.name}»
									</DropdownMenuItem>
								</>}
								{archivados.length > 0 && <>
									<DropdownMenuSeparator />
									<DropdownMenuLabel className="text-xs text-muted-foreground">Archivados</DropdownMenuLabel>
									{archivados.map(a => (
										<DropdownMenuItem key={a.id} onSelect={() => acciones.recuperarEspacio(a.id)}>
											<span className="truncate">Recuperar «{a.name}»</span>
										</DropdownMenuItem>
									))}
								</>}
							</DropdownMenuContent>
						</DropdownMenu>
						{/* Plegar a iconos (también con ⌘B o con un clic en el borde). */}
						<SidebarTrigger
							aria-label="Plegar o desplegar la barra lateral"
							title="Plegar o desplegar la barra lateral"
							data-testid="plegar-barra"
							className="-mr-2 size-8 shrink-0 rounded-[10px] text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground [&_svg]:size-4"
						/>
					</div>
				)}
				{error && <p role="alert" className="mt-2 px-2 text-xs text-destructive group-data-[collapsible=icon]:hidden">{error}</p>}
				<BotonNuevaConversacion onAbrir={() => acciones.navegar(RUTA_NUEVA_CONVERSACION)} />
				<BotonPaleta atajo={atajoPaleta} onAbrir={acciones.abrirPaleta} />
			</SidebarHeader>

			<SidebarContent className="gap-0 px-5 pt-[23px] group-data-[collapsible=icon]:px-1.5">
				<SidebarGroup className="p-0">
					<SidebarMenu className="gap-0">
						<SidebarMenuItem>
							<SidebarMenuButton
								isActive={ruta === "/"}
								aria-current={ruta === "/" ? "page" : undefined}
								aria-label={repasosHoy > 0 ? `Inicio: ${repasosHoy} ${repasosHoy === 1 ? "repaso" : "repasos"} para hoy` : undefined}
								onClick={() => acciones.navegar("/")}
								tooltip="Inicio"
								data-testid="inicio"
								className={FILA}
							>
								<HomeIcon /><span className={ETIQUETA}>Inicio</span>
								{repasosHoy > 0 && <Punto testid="inicio-aviso" />}
							</SidebarMenuButton>
						</SidebarMenuItem>
						{(pendiente.visible || enPendiente) && (
							<SidebarMenuItem>
								<SidebarMenuButton
									isActive={enPendiente}
									aria-current={enPendiente ? "page" : undefined}
									aria-label={pendiente.avisos > 0 ? `Pendiente: ${pendiente.avisos} ${pendiente.avisos === 1 ? "cosa espera" : "cosas esperan"} tu decisión` : undefined}
									onClick={() => acciones.navegar(RUTA_RECOMENDACIONES)}
									tooltip="Pendiente"
									data-testid="pendiente"
									className={FILA}
								>
									<BellIcon /><span className={ETIQUETA}>Pendiente</span>
									{pendiente.avisos > 0 && (
										<span aria-hidden data-testid="pendiente-aviso" className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-xs leading-none text-primary-foreground tabular-nums group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:right-0.5 group-data-[collapsible=icon]:top-0.5 group-data-[collapsible=icon]:ml-0">
											{pendiente.avisos > 9 ? "9+" : pendiente.avisos}
										</span>
									)}
								</SidebarMenuButton>
							</SidebarMenuItem>
						)}
						<SidebarMenuItem data-elementos="planes">
							<SidebarMenuButton
								isActive={ruta === RUTA_PLANES}
								aria-current={ruta === RUTA_PLANES ? "page" : undefined}
								onClick={() => acciones.navegar(RUTA_PLANES)}
								tooltip="Planes"
								data-testid="planes"
								className={FILA}
							>
								<LayersIcon /><span className={ETIQUETA}>Planes</span>
							</SidebarMenuButton>
							<ArbolPlanes planes={planes} ruta={ruta} desplegados={desplegados} acciones={acciones} />
						</SidebarMenuItem>
						<SidebarMenuItem>
							<SidebarMenuButton
								isActive={ruta === RUTA_BIBLIOTECA || ruta.startsWith(`${RUTA_BIBLIOTECA}/`)}
								onClick={() => acciones.navegar(RUTA_BIBLIOTECA)}
								tooltip="Biblioteca"
								data-testid="biblioteca"
								className={FILA}
							>
								<LibraryBigIcon /><span className={ETIQUETA}>Biblioteca</span>
							</SidebarMenuButton>
						</SidebarMenuItem>
						<SidebarMenuItem>
							<SidebarMenuButton
								isActive={ruta === RUTA_CUADERNOS || ruta.startsWith(`${RUTA_CUADERNOS}/`)}
								onClick={() => acciones.navegar(RUTA_CUADERNOS)}
								tooltip="Cuadernos"
								data-testid="cuadernos"
								className={FILA}
							>
								<NotebookIcon /><span className={ETIQUETA}>Cuadernos</span>
							</SidebarMenuButton>
						</SidebarMenuItem>
					</SidebarMenu>
				</SidebarGroup>

				{recientes.filas.length > 0 && (
					<SidebarGroup className="mt-[18px] p-0 group-data-[collapsible=icon]:hidden" data-testid="recientes">
						<p className={ROTULO_GRUPO}>Recientes</p>
						<SidebarMenu className="gap-0">
							{recientes.filas.map(f => {
								const destino = `/chat/${f.id}`;
								const activa = ruta === destino;
								return (
									<SidebarMenuItem key={f.id} data-reciente={f.id}>
										<SidebarMenuButton isActive={activa} aria-current={activa ? "page" : undefined} onClick={() => acciones.navegar(destino)} title={f.titulo} className={FILA_RECIENTE}>
											<span className="truncate">{f.titulo}</span>
											{f.espera && <Punto testid="reciente-espera" etiqueta="espera tu respuesta" />}
										</SidebarMenuButton>
									</SidebarMenuItem>
								);
							})}
							{recientes.hayMas && (
								<SidebarMenuItem>
									<SidebarMenuButton
										isActive={ruta === RUTA_CONVERSACIONES}
										onClick={() => acciones.navegar(RUTA_CONVERSACIONES)}
										data-testid="ver-mas-conversaciones"
										className={cn(FILA_RECIENTE, "text-muted-foreground")}
									>
										<span className="truncate">Ver más</span>
									</SidebarMenuButton>
								</SidebarMenuItem>
							)}
						</SidebarMenu>
					</SidebarGroup>
				)}

				{(verProgreso || verConocimiento) && (
					<SidebarGroup className="mt-[18px] p-0" data-testid="mas">
						<p className={ROTULO_GRUPO}>Más</p>
						<SidebarMenu className="gap-0">
							{verProgreso && (
								<SidebarMenuItem>
									<SidebarMenuButton isActive={enProgreso} onClick={() => acciones.navegar(RUTA_PROGRESO)} tooltip="Progreso" data-testid="progreso" className={FILA}>
										<ChartLineIcon /><span className={ETIQUETA}>Progreso</span>
									</SidebarMenuButton>
								</SidebarMenuItem>
							)}
							{verConocimiento && (
								<SidebarMenuItem>
									<SidebarMenuButton isActive={enConocimiento} onClick={() => acciones.navegar(RUTA_CONOCIMIENTO)} tooltip="Conocimiento" data-testid="conocimiento" className={FILA}>
										<NetworkIcon /><span className={ETIQUETA}>Conocimiento</span>
									</SidebarMenuButton>
								</SidebarMenuItem>
							)}
						</SidebarMenu>
					</SidebarGroup>
				)}

				{favoritos.length > 0 && (
					<SidebarGroup className="mt-[18px] border-t border-sidebar-border p-0 pt-2.5" data-testid="favoritos">
						<button
							type="button"
							aria-expanded={!favoritosPlegados}
							aria-controls="seccion-favoritos"
							onClick={() => acciones.alternarSeccion("favoritos")}
							data-seccion="favoritos"
							className="flex h-9 w-full items-center justify-between rounded-[10px] px-2.5 text-left text-base font-normal text-muted-foreground outline-none hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:hidden"
						>
							Favoritos
							{favoritosPlegados ? <ChevronDownIcon aria-hidden className="size-4 shrink-0" /> : <ChevronUpIcon aria-hidden className="size-4 shrink-0" />}
						</button>
						{/* Plegada la sección, sus elementos siguen en la barra de iconos. */}
						<div id="seccion-favoritos" data-elementos="favoritos" className={cn(favoritosPlegados && "hidden group-data-[collapsible=icon]:block")}>
							<SidebarMenu className="gap-0">
								{favoritos.map(f => {
									const destino = rutaFavorito(f);
									const activa = ruta === destino || (f.tipo !== "plan" && ruta.startsWith(`${destino}/`));
									return (
										<SidebarMenuItem key={`${f.tipo}:${f.id}`} data-favorito={`${f.tipo}:${f.id}`}>
											<SidebarMenuButton isActive={activa} aria-current={activa ? "page" : undefined} onClick={() => acciones.navegar(destino)} tooltip={f.titulo} className={FILA_FAVORITO}>
												{f.tipo === "plan" ? <StarIcon /> : <FileTextIcon />}
												<span className={ETIQUETA}>{f.titulo}</span>
											</SidebarMenuButton>
										</SidebarMenuItem>
									);
								})}
							</SidebarMenu>
						</div>
					</SidebarGroup>
				)}
			</SidebarContent>

			<SidebarFooter className="gap-0 px-5 pb-[34px] pt-2 group-data-[collapsible=icon]:px-1.5">
				{/* Los procesos en segundo plano (ActivitySection del núcleo): solo mientras los hay; plegada la barra, no se ven. */}
				{hayActividad && (
					<div className="-mx-5 group-data-[collapsible=icon]:hidden">
						<ActivitySection feed={feed} />
					</div>
				)}
				<SidebarMenu className="gap-0">
					<SidebarMenuItem>
						<SidebarMenuButton onClick={acciones.abrirAjustes} tooltip="Ajustes" data-testid="settings-entry" className={FILA}>
							<SettingsIcon /><span className={ETIQUETA}>Ajustes</span>
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarFooter>
			<AsaAnchoBarra />
		</Sidebar>
	);
}

/** Bajo «Planes», cada plan del espacio como subelemento plegable (el primero, el más reciente, desplegado por
 * defecto) con sus temas en orden; la unidad abierta, resaltada. Con la barra plegada a iconos no se ve. */
function ArbolPlanes({ planes, ruta, desplegados, acciones }: {
	planes: LecturaPlanes | null;
	ruta: string;
	desplegados: Readonly<Record<string, boolean>>;
	acciones: Pick<AccionesBarraLateral, "navegar" | "alternarPlan">;
}) {
	if (planes === null) return null;
	if (planes.planes.length === 0) return null;
	return (
		<ul data-testid="arbol-planes" className="mb-3.5 ml-7 flex flex-col group-data-[collapsible=icon]:hidden">
			{planes.planes.map((p, indice) => {
				const propuesto = p.estado === "propuesto";
				const { visibles, masTemas } = temasDelArbol(p, ruta);
				const contieneAbierta = p.elementos.some(e => e.unidad && ruta === rutaUnidad(e.unidad.id));
				const abierto = desplegados[p.id] ?? (indice === 0 || contieneAbierta);
				const idTemas = `arbol-${p.id}`;
				return (
					<li key={p.id} data-plan={p.id} className="relative">
						<SidebarMenuButton
							isActive={ruta === rutaPlan(p.id)}
							aria-current={ruta === rutaPlan(p.id) ? "page" : undefined}
							onClick={() => acciones.navegar(rutaPlan(p.id))}
							title={propuesto ? `${p.objetivo} (propuesto)` : p.objetivo}
							data-testid="plan-arbol"
							className={cn(FILA, "-ml-7 w-[calc(100%+1.75rem)]")}
						>
							<span aria-hidden className="size-4 shrink-0" />
							<span className={cn("truncate", propuesto && "italic text-muted-foreground")}>{p.objetivo}</span>
						</SidebarMenuButton>
						<button
							type="button"
							aria-expanded={abierto}
							aria-controls={idTemas}
							aria-label={`${abierto ? "Plegar" : "Desplegar"} los temas de «${p.objetivo}»`}
							onClick={() => acciones.alternarPlan?.(p.id, !abierto)}
							data-testid="plan-arbol-alternar"
							className="absolute -left-7 top-[9.5px] ml-[18px] flex size-4 items-center justify-center rounded-md text-foreground outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring"
						>
							<ChevronDownIcon aria-hidden className={cn("size-4 transition-transform", !abierto && "-rotate-90")} />
						</button>
						<div id={idTemas} hidden={!abierto}>
							{abierto && (
								<ul className="flex flex-col">
									{visibles.map(t => {
										const destino = rutaTema(p, t);
										const activo = t.unidad !== null && ruta === destino;
										return (
											<li key={t.id} data-tema={t.id}>
												<SidebarMenuButton isActive={activo} aria-current={activo ? "page" : undefined} onClick={() => acciones.navegar(destino)} title={t.titulo} className={FILA_TEMA}>
													<FileTextIcon aria-hidden /><span className="truncate">{partirTitulo(t.titulo).titulo}</span>
												</SidebarMenuButton>
											</li>
										);
									})}
									{masTemas && (
										<li>
											<SidebarMenuButton onClick={() => acciones.navegar(rutaPlan(p.id))} data-testid="ver-todo" className={cn(FILA_TEMA, "text-sidebar-foreground")}>
												<MoreHorizontalIcon aria-hidden /><span className="truncate">Ver todo</span>
											</SidebarMenuButton>
										</li>
									)}
								</ul>
							)}
						</div>
					</li>
				);
			})}
		</ul>
	);
}

/** El punto discreto junto a lo que espera a quien estudia. Plegada la barra a iconos, sobre la esquina del icono. */
function Punto({ testid, etiqueta }: { testid: string; etiqueta?: string }) {
	return (
		<span data-testid={testid} className="ml-auto size-2 shrink-0 rounded-full bg-primary group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:right-1.5 group-data-[collapsible=icon]:top-1.5 group-data-[collapsible=icon]:ml-0">
			{etiqueta ? <span className="sr-only">{etiqueta}</span> : null}
		</span>
	);
}

/** «Nueva conversación», la primera acción de la barra: una conversación vacía, que no se crea hasta enviar el primer mensaje. */
function BotonNuevaConversacion({ onAbrir }: { onAbrir(): void }) {
	return (
		<button
			type="button"
			onClick={onAbrir}
			title="Nueva conversación"
			aria-label="Nueva conversación"
			data-testid="nueva-conversacion"
			className="mt-[23px] flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-base text-foreground outline-none hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
		>
			<SquarePenIcon aria-hidden className="size-4 shrink-0" />
			<span className="truncate group-data-[collapsible=icon]:hidden">Nueva conversación</span>
		</button>
	);
}

/** El buscador que abre la paleta (ticket 08), con su atajo; plegada la barra, solo la lupa. */
function BotonPaleta({ atajo, onAbrir }: { atajo: string; onAbrir(): void }) {
	return (
		<button
			type="button"
			onClick={onAbrir}
			aria-label={`Buscar o hacer (${atajo})`}
			title={`Buscar o hacer (${atajo})`}
			data-testid="abrir-paleta"
			className="mt-3 flex h-8 w-full items-center gap-2.5 rounded-[10px] border border-sidebar-border bg-background pl-3.5 pr-3 text-base text-muted-foreground outline-none transition-colors hover:border-border hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:mt-3 group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
		>
			<SearchIcon aria-hidden className="size-4 shrink-0 text-foreground" />
			<span className="flex-1 truncate text-left group-data-[collapsible=icon]:hidden">Buscar...</span>
			<kbd className="shrink-0 font-sans text-base group-data-[collapsible=icon]:hidden">{atajo}</kbd>
		</button>
	);
}

/** Campo en línea para nombrar un espacio: Intro acepta, Escape cancela. */
function CampoEspacio({ inicial, etiqueta, onAceptar, onCancelar }: {
	inicial: string;
	etiqueta: string;
	onAceptar: (valor: string) => void;
	onCancelar: () => void;
}) {
	const [valor, setValor] = useState(inicial);
	const ref = useRef<HTMLInputElement>(null);
	const capas = useOptionalInteractionLayers();
	useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
	return (
		<input
			ref={ref}
			data-tutorial="campo-espacio"
			value={valor}
			aria-label={etiqueta}
			placeholder={etiqueta}
			spellCheck={false}
			onChange={(e) => setValor(e.target.value)}
			onBlur={onCancelar}
			onKeyDown={(e) => {
				if (e.key === "Enter") {
					e.preventDefault();
					if (valor.trim()) onAceptar(valor.trim());
					else onCancelar();
				}
				if (e.key === "Escape") {
					if (capas && !capas.isElementEligible(e.currentTarget)) return;
					// Reclamado: que no llegue también a la cadena de Escape de la conversación.
					capas?.claimEscape(e);
					e.stopPropagation();
					onCancelar();
				}
			}}
			className="lh-input h-12 w-full rounded-md border border-sidebar-border bg-background px-3 text-sm outline-none focus:border-ring group-data-[collapsible=icon]:hidden"
		/>
	);
}

/** El proveedor de la barra de shadcn, gobernado por el estado del núcleo
 * (preferencia guardada, cierre en ventana estrecha y ⌘B). El núcleo aplica
 * la preferencia guardada después de montar; sin animación hasta entonces, la
 * barra no se despliega a la vista en cada carga. */
export function ProveedorBarraLateral({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: React.ReactNode }) {
	const [animar, setAnimar] = useState(false);
	useEffect(() => {
		// Dos fotogramas: el primero ya pinta el estado guardado, el segundo activa las transiciones.
		let segundo = 0;
		const primero = requestAnimationFrame(() => { segundo = requestAnimationFrame(() => setAnimar(true)); });
		return () => { cancelAnimationFrame(primero); cancelAnimationFrame(segundo); };
	}, []);
	// El ancho que quien estudia fija arrastrando el borde (asa-barra.tsx); arrastrando, sin transiciones.
	const ancho = useEstadoAncho();
	return (
		<ProveedorAncho value={ancho}>
			<SidebarProvider
				open={open}
				onOpenChange={(siguiente) => { if (siguiente !== open) onToggle(); }}
				className={cn("min-h-0 h-dvh", (!animar || ancho.arrastrando) && "[&_*]:transition-none")}
				style={{ "--sidebar-width": `${ancho.ancho}px` } as React.CSSProperties}
			>
				{children}
			</SidebarProvider>
		</ProveedorAncho>
	);
}

/** La barra conectada: lee espacios, planes, conversaciones, repasos y conocimiento de Estudio y se refresca con los
 * avisos del servidor; lo pendiente de decidir, con `usePorDecidir`; los favoritos, de `useFavoritos`. */
export function BarraLateral() {
	const ruta = usePathname();
	const router = useRouter();
	const { open: abrirAjustes } = useSettingsDialog();
	const [espacios, setEspacios] = useState<DatosBarraLateral["espacios"]>(null);
	const [planes, setPlanes] = useState<LecturaPlanes | null>(null);
	const [conversaciones, setConversaciones] = useState<ConversacionLista[] | null>(null);
	const [inicio, setInicio] = useState<LecturaInicio | null>(null);
	const [conConocimiento, setConConocimiento] = useState(false);
	const meta = useMetaConversaciones();
	const porDecidir = usePorDecidir();
	const recomendaciones = useRecomendaciones();
	const [error, setError] = useState<string | null>(null);
	const guardados = useFavoritos();
	// Como la preferencia de la barra del núcleo: se lee al montar, porque el servidor no ve el almacenamiento.
	const [plegadas, setPlegadas] = useState<IdSeccion[]>([]);
	const [desplegados, setDesplegados] = useState<Record<string, boolean>>({});
	useEffect(() => { setPlegadas(seccionesPlegadas()); setDesplegados(planesDesplegados()); }, []);
	const alternarSeccion = useCallback((seccion: IdSeccion) => {
		const siguiente = plegadas.includes(seccion) ? plegadas.filter(s => s !== seccion) : [...plegadas, seccion];
		recordarPlegadas(siguiente);
		setPlegadas(siguiente);
	}, [plegadas]);
	const alternarPlan = useCallback((id: string, desplegar: boolean) => {
		const siguiente = { ...desplegados, [id]: desplegar };
		recordarPlanesDesplegados(siguiente);
		setDesplegados(siguiente);
	}, [desplegados]);

	const leer = useCallback(async () => {
		try {
			// Los planes van aparte: si su lectura falla, el menú de espacios sigue.
			const plan = Promise.all([
					llamarEstudio<LecturaPlanes>("planes").then(setPlanes, () => setPlanes(null)),
					llamarEstudio<ConversacionLista[]>("conversaciones").then(setConversaciones, () => setConversaciones(null)),
					llamarEstudio<LecturaInicio>("inicio").then(setInicio, () => setInicio(null)),
					llamarEstudio<LecturaGrafo>("kb-grafo").then(g => setConConocimiento(g.nodos.length > 0), () => setConConocimiento(false)),
				]);
			setEspacios(await llamarEstudio<NonNullable<DatosBarraLateral["espacios"]>>("espacios"));
			await plan;
		} catch {
			setEspacios(null);
		}
	}, []);

	const pendiente = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const leerPronto = useCallback(() => {
		if (pendiente.current) clearTimeout(pendiente.current);
		pendiente.current = setTimeout(() => { pendiente.current = undefined; void leer(); }, 250);
	}, [leer]);
	useEffect(() => () => { if (pendiente.current) clearTimeout(pendiente.current); }, []);
	useEffect(() => { void leer(); }, [leer, ruta]);
	useServerEvent("chats-changed", leerPronto);
	useServerEvent("turn-settled", leerPronto);
	useServerEvent("estudio-changed", () => { leerPronto(); });
	useServerResync(() => void leer());

	const operar = useCallback(async (operation: string, input: unknown) => {
		setError(null);
		try {
			await llamarEstudio(operation, input);
		} catch (e) {
			setError(e instanceof Error ? e.message : "No se pudo completar la acción.");
		}
		await leer();
	}, [leer]);

	const revision = (id: string) => espacios?.areas.find(a => a.id === id)?.revision;
	// El título de un plan favorito es el actual del plan, si se ha leído; si no, el que se guardó.
	const favoritos = guardados.favoritos.map(f => (f.tipo === "plan" ? { ...f, titulo: planes?.planes.find(p => p.id === f.id)?.objetivo ?? f.titulo } : f));
	// El atajo admite cambios del usuario y depende del sistema: se calcula en el cliente.
	const [atajoPaleta, setAtajoPaleta] = useState("Ctrl+K");
	useEffect(() => { setAtajoPaleta(formatBinding(bindingForAction("command-palette"))); }, []);

	return (<>
		<BarraLateralEstudio
			espacios={espacios}
			planes={planes}
			ruta={ruta}
			error={error}
			atajoPaleta={atajoPaleta}
			plegadas={plegadas}
			pendiente={pendienteDe({ porDecidir: porDecidir.total, recomendaciones })}
			recientes={recientesDe(conversaciones, meta)}
			repasosHoy={repasosDeHoy(inicio)}
			conProgreso={conProgreso(planes)}
			conConocimiento={conConocimiento}
			favoritos={favoritos}
			desplegados={desplegados}
			acciones={{
				elegirEspacio: (id) => void operar("activar-espacio", { areaId: id }),
				crearEspacio: (nombre) => void operar("crear-espacio", { name: nombre }),
				renombrarEspacio: (id, nombre) => void operar("editar-espacio", { id, expectedRevision: revision(id), name: nombre }),
				archivarEspacio: (id) => void operar("editar-espacio", { id, expectedRevision: revision(id), archived: true }),
				recuperarEspacio: (id) => void operar("editar-espacio", { id, expectedRevision: revision(id), archived: false }),
				traerSinEspacio: () => void operar("traer-sin-espacio", {}),
				abrirAjustes: () => abrirAjustes(),
				navegar: (destino) => router.push(destino),
				abrirPaleta: () => window.dispatchEvent(new CustomEvent(kbdEventForAction("command-palette"))),
				alternarSeccion,
				alternarPlan,
			}}
		/>
	</>);
}
