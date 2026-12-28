"use client";

/**
 * La página de una unidad (ticket 02, ADR 0002; rediseño `.scratch/rediseno-ux`): un espacio de trabajo con tres
 * regiones, la barra global, el área de la unidad y un panel de contexto plegable con sus fuentes, cuadernos, notas,
 * preguntas y conversaciones.
 *
 * El ciclo no es una secuencia (GLOSSARY): la página enseña solo la parte en curso, con su nombre, y «Ver otras partes de la
 * unidad» despliega las cuatro, sin números, cada una con el estado que sale de la evidencia (hecho, pendiente, sin
 * empezar). Cambiar de parte no cambia nada. La página se abre en la parte a la que apunta el paso propuesto (ADR 0004).
 * Una sola acción principal (decisión de quien estudia, 16-dic-2026): el paso propuesto hasta que se hace; después,
 * «Estudiar con el tutor».
 *
 * - Orientar: el volcado inicial, sin IA (ticket 04). Se escribe con un borrador que solo vive en este equipo y se
 *   confirma una vez; después no se cambia.
 * - Exponer y capturar: las fuentes, que abren el lector con la unidad (ticket 05), y sus cuadernos (ticket 09).
 * - Reconstruir y contrastar: lo capturado pendiente de reconstruir, el intento a medias y la práctica (ticket 06).
 *   Se pueden ocultar el panel y el tutor para reconstruir sin ayudas.
 * - Mantener y usar: el próximo repaso, las preguntas de recuperación y los intentos, que se discuten con el tutor.
 *
 * El tipo de conocimiento, la forma de practicar, Conocimiento, el espacio y archivar viven en el menú «Más acciones». Una unidad
 * propuesta se confirma o se archiva, y la capacidad y el criterio que sugirió el tutor se aceptan o se descartan.
 * «Estudiar con el tutor» abre una conversación nueva con la unidad como contexto (ticket 03, ADR 0003).
 *
 * `PaginaUnidadEstudio` es pura; `PaginaUnidad` la conecta con Estudio, la barra lateral y el modo concentración.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useRouter } from "next/navigation";
import {
	ArrowRightIcon, BoldIcon, BookOpenIcon, BoxIcon, ChevronDownIcon, ChevronRightIcon, CircleAlertIcon, CircleIcon,
	CodeIcon, EyeOffIcon, FileTextIcon, HelpCircleIcon, InfoIcon, ItalicIcon, LibraryIcon, LinkIcon, ListIcon, Loader2Icon, ListOrderedIcon,
	MaximizeIcon, MessageCircleIcon, MinimizeIcon, NotebookPenIcon, PanelRightIcon, PencilLineIcon, PlayIcon, PlusIcon, Redo2Icon,
	StickyNoteIcon, StrikethroughIcon, UnderlineIcon, Undo2Icon, ZapIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
	DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub,
	DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSidebar } from "@/components/ui/sidebar";
import { useServerEvent, useServerResync } from "@/components/server-events";
import { cn } from "@/lib/utils";
import { GRUPOS, TEXTO_ESTADO } from "./ciclo";
import { SuperficieDeRegistro } from "@/components/a2ui/superficie-de-registro";
import { llamarEstudio } from "./llamar";
import { fechaDeSesion, textosDeSesion } from "./conversaciones";
import { rutaPlan } from "./plan";
import { useAbrirConversacion } from "./abrir-conversacion";
import { TextoDelCriterio } from "./criterio";
import { FIDELIDAD, TAREA, rutaIntento, rutaPracticar } from "./intento";
import { DefinirUnidad } from "./definir";
import { RequisitoUnidad } from "./requisito";
import type { CicloUnidad, EstadoGrupo, LecturaUnidad, Paso, PracticaUnidad, Tarea, TipoUnidad } from "./tipos";
import { ANCLA_VOLCADO, destinoDelPaso } from "./paso";
import { RUTA_BIBLIOTECA, rutaLector } from "./documentos";
import { crearCuaderno, rutaCuaderno } from "./cuadernos";
import { RUTA_CONOCIMIENTO } from "./conocimiento-ruta";
import { tintaDe } from "./pagina";
import { EditorMarkdown, editarEnlace } from "./editor-markdown";
import { TextoConMates } from "./texto-con-mates";
import { BandaSuperior, MenuMas, Migas, PanelLateral, Vacio, useConfirmar, type Miga } from "./marco";
import { ComoSeCalcula, EscaleraDeIntervalos, Origen } from "./origen";
import { TrazaRegulador, diaCorto } from "./traza";

export const TIPO: Record<TipoUnidad, string> = { concepto: "Concepto", procedimiento: "Procedimiento", argumento: "Argumento", modelo: "Modelo o sistema" };
export const PRACTICA: Record<PracticaUnidad, string> = {
	recordar: "Recordar: pregunta directa", reconstruir: "Reconstruir: explicarlo sin mirar",
	ejecutar: "Ejecutar: casos aplicados", localizar: "Solo saber dónde está: sin repasos",
};
const ESTADO_INTENTO = { open: "En curso", frozen: "Sin valorar", abandoned: "Abandonado" } as const;

export type Grupo = keyof CicloUnidad;

export interface AccionesUnidad {
	ajustar(cambios: { kind?: TipoUnidad | null; policy?: PracticaUnidad | null }): void;
	confirmar(): void;
	archivar(): void;
	/** Copia a la unidad la capacidad y el criterio que sugirió el tutor. */
	/** Lleva la unidad a otro espacio; null la deja sin espacio. */
	moverAEspacio(areaId: string | null): void;
	/** Abre una conversación nueva con la unidad como contexto. */
	estudiar(): void;
	/** Abre una conversación nueva con el intento terminado como contexto. */
	discutir(attemptId: string): void;
	/** Guarda el volcado inicial; no se cambia después. */
	guardarVolcado(texto: string): void;
	/** Ejecuta el paso propuesto de la unidad (el del volcado lo resuelve la página: lleva a su pestaña). */
	paso(paso: Paso): void;
	/** Guarda la Capacidad y el Criterio que quien estudia escribió en el paso «definir». */
	definir(definicion: { capacidad: string; criterio: string }): void;
	/** Abre una conversación nueva con la unidad como contexto y le pide al tutor una Propuesta de Capacidad y Criterio. */
	pedirPropuesta(): void;
	/** Guarda el Requisito completo de la unidad (lo que conviene trabajar antes); una lista vacía lo quita. */
	guardarRequisito(ids: string[]): void;
	/** Suma al Requisito las unidades que propuso el tutor, o descarta la propuesta. */
	decidirRequisito(acepta: boolean): void;
	/** Crea un cuaderno vinculado a la unidad y lo abre. */
	nuevoCuaderno(): void;
	/** Abre el cuaderno más reciente de la unidad (o crea uno) con una nota nueva al final, lista para escribir. */
	nuevaNota(): void;
	/** Igual, con una pregunta de recuperación nueva. */
	nuevaPregunta(): void;
	/** Genera preguntas de recuperación de una fuente (un documento de la biblioteca) y abre el cuaderno donde quedan. */
	generarPreguntas(documentoId: string, titulo: string): void;
	navegar(ruta: string): void;
}

const mes = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" });
const corta = (d: Date) => mes.format(d).replace(".", "");

/** Una fecha local `AAAA-MM-DD` dicha respecto de hoy. */
function cuando(dia: string, ahora: Date): string {
	const [a, m, d] = dia.split("-").map(Number);
	const fecha = new Date(a!, m! - 1, d!);
	const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
	const dias = Math.round((fecha.getTime() - hoy.getTime()) / 86_400_000);
	if (dias < 0) return `vencido desde el ${corta(fecha)}`;
	if (dias === 0) return "hoy";
	if (dias === 1) return "mañana";
	return corta(fecha);
}

const notas = (n: number) => (n === 1 ? "1 nota" : `${n} notas`);
const preguntas = (n: number) => (n === 1 ? "1 pregunta" : `${n} preguntas`);

/** La pestaña con la que se abre la unidad: la del paso propuesto; sin paso, la primera pendiente, luego la primera
 * sin empezar. No marca nada: solo elige qué se ve. */
export function pestanaInicial(u: Pick<LecturaUnidad, "paso" | "ciclo">): Grupo {
	switch (u.paso?.tipo) {
		case "volcado": case "decidir": case "definir": return "orientar";
		case "tutor": return "exponer";
		case "reconstruir": return "reconstruir";
		case "repasar": return "mantener";
	}
	return GRUPOS.find(g => u.ciclo[g.id] === "pendiente")?.id ?? GRUPOS.find(g => u.ciclo[g.id] === "vacio")?.id ?? "orientar";
}

/** «Vectores: suma, producto…» se dice en dos: el título corto («Vectores») y, con la primera letra en mayúscula, lo
 * que va tras los dos puntos. Sin «:» (o sin nada a un lado) el título queda entero y sin subtítulo. */
export function partirTitulo(titulo: string): { titulo: string; subtitulo: string | null } {
	const entero = titulo.trim();
	const i = entero.indexOf(":");
	const corto = i > 0 ? entero.slice(0, i).trim() : "";
	const resto = i > 0 ? entero.slice(i + 1).trim() : "";
	if (!corto || !resto) return { titulo: entero, subtitulo: null };
	return { titulo: corto, subtitulo: resto.charAt(0).toLocaleUpperCase("es-ES") + resto.slice(1) };
}

export function PaginaUnidadEstudio({
	unidad: u, espacios = null, ahora = new Date(), ocupado, generando = null, error, acciones, pestana: pedida, panelAbierto = true, alternarPanel, banda,
}: {
	unidad: LecturaUnidad;
	/** Los espacios no archivados a los que se puede llevar la unidad; null mientras cargan. */
	espacios?: { id: string; name: string }[] | null;
	ahora?: Date;
	/** Una operación en curso: los controles esperan. */
	ocupado: boolean;
	/** El documento del que se están generando preguntas, si alguno: su botón espera. */
	generando?: string | null;
	error: string | null;
	acciones: AccionesUnidad;
	/** La pestaña con la que se abre; por defecto, `pestanaInicial`. */
	pestana?: Grupo;
	/** El panel de contexto: lo decide la página conectada (se recuerda y el modo concentración lo cierra). */
	panelAbierto?: boolean;
	alternarPanel?: () => void;
	/** La banda superior de la página conectada, encima del contenido y a la izquierda del panel de contexto (que va a
	 * toda la altura); recibe si el panel está abierto. */
	banda?: (conPanel: boolean) => ReactNode;
}) {
	const [pestana, setPestana] = useState<Grupo>(() => pedida ?? pestanaInicial(u));
	// Solo la parte en curso se ve; las demás se despliegan a petición y se pliegan al elegir una.
	const [verPartes, setVerPartes] = useState(false);
	// «Añadir requisito…» (menú «…»): hasta que haya uno, el requisito no ocupa sitio en la página.
	const [anadiendoRequisito, setAnadiendoRequisito] = useState(false);
	const [sinAyudas, setSinAyudas] = useState(false);
	const [confirmacion, confirmar] = useConfirmar();
	// «Confirmar y continuar»: pasa a Exponer cuando la lectura ya trae el volcado; si la operación falla, se queda.
	const [pasarAlConfirmar, setPasarAlConfirmar] = useState(false);
	useEffect(() => {
		if (!pasarAlConfirmar) return;
		if (error) setPasarAlConfirmar(false);
		else if (u.volcado) { setPasarAlConfirmar(false); setPestana("exponer"); setSinAyudas(false); }
	}, [pasarAlConfirmar, error, u.volcado]);
	const titulo = partirTitulo(u.titulo);
	const activa = u.estado === "activa";
	const editable = u.estado !== "archivada";
	const enCurso = u.intentos.find(i => i.estado === "open" || i.estado === "frozen") ?? null;

	const irA = (g: Grupo) => { setPestana(g); setVerPartes(false); if (g !== "reconstruir") setSinAyudas(false); };
	const ejecutarPaso = (p: Paso) => {
		if (p.tipo === "volcado") { irA("orientar"); requestAnimationFrame(enfocarVolcado); return; }
		if (p.tipo === "reconstruir") irA("reconstruir");
		if (p.tipo === "repasar") irA("mantener");
		acciones.paso(p);
	};
	const practicar = () => acciones.navegar(enCurso ? rutaIntento(enCurso.id) : rutaPracticar(u.id));
	const textoPracticar = enCurso ? (enCurso.estado === "open" ? "Retomar el intento" : "Valorar el intento") : "Practicar";
	// Una sola acción principal (D4): el paso propuesto hasta que se hace; después, el tutor (o practicar, en las partes de práctica).
	// El paso de hablar con el tutor es el botón de la cabecera, no una tarjeta más; el del volcado, en su editor, ya tiene el suyo.
	const hayPaso = activa && u.paso !== null && u.paso.tipo !== "decidir";
	// Con una propuesta del tutor sin decidir, la acción principal es «Aceptar», en su recuadro.
	const porDecidir = u.sugerencia !== null && editable;
	const pasoVisible = hayPaso && u.paso!.tipo !== "tutor" && !(u.paso!.tipo === "volcado" && pestana === "orientar");
	const principal: "tutor" | "practicar" | null = !activa || porDecidir ? null
		: hayPaso ? (u.paso!.tipo === "tutor" ? "tutor" : null)
		: pestana === "reconstruir" || pestana === "mantener" ? "practicar" : "tutor";
	const conPanel = panelAbierto && !sinAyudas;
	const tutorPrimario = principal === "tutor";

	return (
		<div className="relative flex min-h-0 flex-1">
			<div className="flex min-w-0 flex-1 flex-col">
			{banda?.(conPanel)}
			<div className="min-h-0 flex-1 overflow-y-auto">
				<article className="w-full max-w-[96rem] px-8 pb-24 pt-3">
					<header>
						<div className="flex items-center gap-4">
							<BoxIcon aria-hidden="true" strokeWidth={1.5} className="size-8 shrink-0" />
							<h1 className="min-w-0 font-title titulo-pagina font-semibold leading-tight tracking-tight">{titulo.titulo}</h1>
						</div>
						<div className="mt-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
							<div className="min-w-0 flex-1 basis-[24rem] pt-0.5">
								{titulo.subtitulo && <p data-testid="subtitulo-unidad" className="text-lg leading-snug text-muted-foreground">{titulo.subtitulo}</p>}
							</div>
							<div className="ml-auto flex flex-wrap items-center gap-3 pt-0.5">
								{activa && !sinAyudas && (
									<Button
										variant={tutorPrimario ? "default" : "outline"} disabled={ocupado} onClick={acciones.estudiar}
										className="h-9 gap-2.5 rounded-[10px] px-5 text-base"
									>
										<PlayIcon className="size-4 fill-current" />Estudiar con el tutor
									</Button>
								)}
								{activa && (
									<Button
										variant={principal === "practicar" ? "default" : "outline"} disabled={ocupado} onClick={practicar}
										className="h-9 gap-2.5 rounded-[10px] px-5 text-base"
									>
										<ZapIcon className="size-4" />{textoPracticar}
									</Button>
								)}
								<MenuMas etiqueta="Más acciones de la unidad" variante="contorno" disabled={ocupado}>
									<DropdownMenuItem onSelect={() => acciones.navegar(`${RUTA_CONOCIMIENTO}?unidad=${encodeURIComponent(u.id)}`)}>Ver en Conocimiento</DropdownMenuItem>
									{editable && (
										<DropdownMenuSub>
											<DropdownMenuSubTrigger>Tipo de conocimiento</DropdownMenuSubTrigger>
											<DropdownMenuSubContent>
												<DropdownMenuRadioGroup value={u.tipo ?? ""} onValueChange={(v) => acciones.ajustar({ kind: (v || null) as TipoUnidad | null })}>
													<DropdownMenuRadioItem value="">Sin indicar</DropdownMenuRadioItem>
													{(Object.keys(TIPO) as TipoUnidad[]).map(k => <DropdownMenuRadioItem key={k} value={k}>{TIPO[k]}</DropdownMenuRadioItem>)}
												</DropdownMenuRadioGroup>
											</DropdownMenuSubContent>
										</DropdownMenuSub>
									)}
									{editable && (
										<DropdownMenuSub>
											<DropdownMenuSubTrigger>Forma de practicar</DropdownMenuSubTrigger>
											<DropdownMenuSubContent>
												<DropdownMenuRadioGroup value={u.practica ?? ""} onValueChange={(v) => acciones.ajustar({ policy: (v || null) as PracticaUnidad | null })}>
													<DropdownMenuRadioItem value="">Según el tipo: {u.practicaEfectiva}</DropdownMenuRadioItem>
													{(Object.keys(PRACTICA) as PracticaUnidad[]).map(k => <DropdownMenuRadioItem key={k} value={k}>{PRACTICA[k]}</DropdownMenuRadioItem>)}
												</DropdownMenuRadioGroup>
											</DropdownMenuSubContent>
										</DropdownMenuSub>
									)}
									{editable && activa && !!u.candidatas.length && (
										<DropdownMenuItem onSelect={() => setAnadiendoRequisito(true)}>Añadir requisito…</DropdownMenuItem>
									)}
									{espacios && (
										<DropdownMenuSub>
											<DropdownMenuSubTrigger>Espacio</DropdownMenuSubTrigger>
											<DropdownMenuSubContent>
												<DropdownMenuRadioGroup value={u.areaId ?? ""} onValueChange={(v) => acciones.moverAEspacio(v || null)}>
													{espacios.map(a => <DropdownMenuRadioItem key={a.id} value={a.id}>{a.name}</DropdownMenuRadioItem>)}
													<DropdownMenuRadioItem value="">Sin espacio</DropdownMenuRadioItem>
												</DropdownMenuRadioGroup>
											</DropdownMenuSubContent>
										</DropdownMenuSub>
									)}
									{activa && <DropdownMenuSeparator />}
									{activa && (
										<DropdownMenuItem
											variant="destructive"
											onSelect={() => confirmar({
												titulo: "¿Archivar la unidad?",
												texto: "Deja de aparecer en el plan y en Inicio, y no se le programan repasos. Lo que hayas trabajado en ella se conserva.",
												boton: "Archivar",
												hacer: acciones.archivar,
											})}
										>Archivar la unidad…</DropdownMenuItem>
									)}
								</MenuMas>
							</div>
						</div>
						{/* «Objetivo» es del Plan: la Unidad dice qué podrás hacer y cómo lo sabrás, y no pinta lo que aún no está escrito. */}
						{(u.capacidad || u.criterio) && (
							<div className="mt-4 max-w-[47rem] space-y-2">
								{u.capacidad && <p className="text-base leading-relaxed"><b className="font-semibold">Qué podrás hacer:</b> {u.capacidad}</p>}
								{u.criterio && <ComoLoSabras criterio={u.criterio} />}
							</div>
						)}
					</header>

					<div className="mt-6 flex items-start gap-8">
						<div className="flex min-w-0 flex-1 flex-col gap-8">
							{error && <p role="alert" className="text-sm text-destructive">{error}</p>}

							{u.estado === "propuesta" && (
								<Aviso>
									<p className="min-w-0 flex-1 text-sm">El tutor propuso esta unidad. Confírmala para trabajarla o archívala.</p>
									<Origen origen="lectura-del-modelo" autoria="del tutor" />
									<Button size="sm" disabled={ocupado} onClick={acciones.confirmar}>Confirmar</Button>
									<Button size="sm" variant="ghost" disabled={ocupado} onClick={acciones.archivar}>Archivar</Button>
								</Aviso>
							)}
							{porDecidir && (
								// La capacidad propuesta es el componente de A2UI, el mismo que en el chat y en «Por decidir» (ticket 23), sobre el
								// fondo de lo que el tutor propone y espera respuesta. Se lee en la columna de lectura.
								<div className="max-w-[47rem] rounded-xl bg-[var(--lh-prusia-suave)] p-5" data-testid="sugerencia">
									<SuperficieDeRegistro componente="PropuestaDeCapacidad" id={u.id} />
								</div>
							)}

							{/* Lo que conviene trabajar antes: una anotación de quien estudia; no bloquea ni cambia el paso. */}
							{editable && (u.requiere.length > 0 || u.propuestaRequisito !== null || anadiendoRequisito) && (
								<RequisitoUnidad
									requiere={u.requiere} candidatas={u.candidatas} propuesta={u.propuestaRequisito} ocupado={ocupado}
									guardar={acciones.guardarRequisito} aceptar={() => acciones.decidirRequisito(true)} descartar={() => acciones.decidirRequisito(false)}
									abrir={(id) => acciones.navegar(`/unidad/${encodeURIComponent(id)}`)}
								/>
							)}

							{/* Una propuesta ya se decide en su recuadro de arriba: su paso no se repite. Escribir el volcado tampoco
							    se repite cuando su editor ya está a la vista. */}
							{pasoVisible && u.paso && (
								<div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-border bg-card px-4 py-3" data-paso={u.paso.tipo}>
									<ArrowRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
									<div className="min-w-0 flex-1">
										<p className="font-semibold">{u.paso.accion}</p>
										<p className="text-sm text-muted-foreground">{u.paso.motivo}</p>
									</div>
									{u.paso.tipo === "definir"
										? <DefinirUnidad capacidad={u.capacidad} criterio={u.criterio} ocupado={ocupado} escribir={acciones.definir} pedirPropuesta={acciones.pedirPropuesta} />
										: <Button disabled={ocupado} onClick={() => ejecutarPaso(u.paso!)}>{u.paso.boton}</Button>}
								</div>
							)}

							<PartesDelCiclo ciclo={u.ciclo} actual={pestana} elegir={irA} verTodas={verPartes} alternar={() => setVerPartes(v => !v)} />

							<div role="tabpanel" id={`panel-${pestana}`} aria-labelledby={verPartes ? `pestana-${pestana}` : `parte-${pestana}`} data-pestana={pestana}>
								{pestana === "orientar" && (
									<Orientar
										unidad={u} ocupado={ocupado} editable={editable}
										confirmarYContinuar={(texto) => { setPasarAlConfirmar(true); acciones.guardarVolcado(texto); }}
									/>
								)}
								{pestana === "exponer" && <Exponer unidad={u} ocupado={ocupado} generando={generando} acciones={acciones} />}
								{pestana === "reconstruir" && (
									<Reconstruir
										unidad={u} ocupado={ocupado} enCurso={enCurso} textoPracticar={textoPracticar} practicar={practicar}
										sinAyudas={sinAyudas} alternarAyudas={() => setSinAyudas(s => !s)} acciones={acciones}
									/>
								)}
								{pestana === "mantener" && <Mantener unidad={u} ahora={ahora} ocupado={ocupado} enCurso={enCurso !== null} acciones={acciones} />}
							</div>
						</div>
					</div>
				</article>
			</div>
			</div>
			{conPanel && <PanelContexto unidad={u} ahora={ahora} ocupado={ocupado} acciones={acciones} cerrar={alternarPanel} />}
			{confirmacion}
		</div>
	);
}

function Aviso({ children }: { children: ReactNode }) {
	return <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4">{children}</div>;
}

/** El criterio ya aceptado: si es corto va seguido; si es largo se pliega, para que la cabecera no tape el trabajo. */
function ComoLoSabras({ criterio }: { criterio: string }) {
	if (criterio.length <= 160) return <p className="text-base leading-relaxed text-muted-foreground"><b className="font-semibold text-foreground">Cómo lo sabrás:</b> {criterio}</p>;
	return (
		<Collapsible>
			<CollapsibleTrigger className="anillo-foco group flex items-center gap-1 rounded-sm text-base font-semibold">
				Cómo lo sabrás<ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-90" />
			</CollapsibleTrigger>
			<CollapsibleContent><div className="pt-2 text-base text-muted-foreground"><TextoDelCriterio criterio={criterio} /></div></CollapsibleContent>
		</Collapsible>
	);
}

/** La parte del ciclo en curso, con su nombre, y «Ver otras partes de la unidad» para desplegar las cuatro (R6: solo la fase
 * actual). Desplegadas son pestañas sin números, con el estado que sale de la evidencia; elegir una las pliega otra vez.
 * Flechas, Inicio y Fin las recorren (patrón de pestañas de WAI-ARIA). */
function PartesDelCiclo({ ciclo, actual, elegir, verTodas, alternar }: {
	ciclo: CicloUnidad; actual: Grupo; elegir(g: Grupo): void; verTodas: boolean; alternar(): void;
}) {
	const teclas = (ev: KeyboardEvent<HTMLButtonElement>, i: number) => {
		const n = GRUPOS.length;
		const destino = ev.key === "ArrowRight" ? (i + 1) % n : ev.key === "ArrowLeft" ? (i - 1 + n) % n : ev.key === "Home" ? 0 : ev.key === "End" ? n - 1 : null;
		if (destino === null) return;
		ev.preventDefault();
		elegir(GRUPOS[destino]!.id);
		document.getElementById(`pestana-${GRUPOS[destino]!.id}`)?.focus();
	};
	if (!verTodas) {
		const g = GRUPOS.find(x => x.id === actual)!;
		return (
			<div className="flex flex-wrap items-center gap-x-4 gap-y-1 shadow-[inset_0_-2px_0_0_var(--color-border)] pb-4" data-ciclo-plegado>
				<h2 id={`parte-${g.id}`} data-grupo={g.id} data-estado={ciclo[g.id]} className="font-title text-xl font-semibold tracking-tight">
					{g.nombre}<span className="sr-only">, {TEXTO_ESTADO[ciclo[g.id]]}</span>
				</h2>
				<Button variant="ghost" size="sm" aria-expanded={false} onClick={alternar} className="text-muted-foreground">Ver otras partes de la unidad</Button>
			</div>
		);
	}
	return (
		<div role="tablist" aria-label="Partes de la unidad" className="flex justify-between gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-2px_0_0_var(--color-border)]">
			{GRUPOS.map((g, i) => {
				const e = ciclo[g.id];
				const elegida = g.id === actual;
				return (
					<button
						key={g.id}
						type="button"
						role="tab"
						id={`pestana-${g.id}`}
						aria-selected={elegida}
						aria-controls={`panel-${g.id}`}
						tabIndex={elegida ? 0 : -1}
						data-grupo={g.id}
						data-estado={e}
						title={TEXTO_ESTADO[e]}
						onClick={() => elegir(g.id)}
						onKeyDown={(ev) => teclas(ev, i)}
						className={cn(
							// Sin anillo: el foco de teclado se marca con un fondo suave, para que solo se vea el borde inferior.
							"flex shrink-0 items-center gap-3 rounded-t-md px-5 py-5 text-left text-base outline-none focus-visible:bg-foreground/[0.06]",
							// El subrayado es una sombra interior: en esta app `* { border-color }` (sin capa) gana a `border-foreground`.
							elegida ? "font-semibold text-foreground shadow-[inset_0_-3px_0_0_var(--color-foreground)]" : "text-foreground/75 hover:text-foreground",
						)}
					>
						<span>{g.nombre}<span className="sr-only">, {TEXTO_ESTADO[e]}</span></span>
					</button>
				);
			})}
		</div>
	);
}

/** Un bloque de la página con su título y, si lo lleva, su Origen justo a su lado (`origen.tsx`). */
function Seccion({ titulo, accion, children, className, grande, origen, bloque }: {
	titulo: string; accion?: ReactNode; children: ReactNode; className?: string; grande?: boolean; origen?: ReactNode; bloque?: string;
}) {
	return (
		<section className={cn("mt-8 first:mt-0", className)} aria-label={titulo} data-bloque={bloque}>
			<div className="mb-2 flex items-center gap-2">
				<h2 className={grande ? "titulo-bloque" : "titulo-seccion"}>{titulo}</h2>
				{origen}
				{accion && <div className="ml-auto">{accion}</div>}
			</div>
			{children}
		</section>
	);
}

function enfocarVolcado() {
	const campo = document.getElementById(ANCLA_VOLCADO);
	campo?.scrollIntoView({ block: "center", behavior: "smooth" });
	campo?.focus({ preventScroll: true });
}

const dia = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric" });

/** El primer mensaje que «Pedir una Propuesta al tutor» manda en la conversación nueva de la unidad. */
export const PEDIR_PROPUESTA = "Propón una Capacidad y un Criterio para esta unidad.";

/** El borrador del volcado vive solo en este equipo: el modelo no guarda borradores y el volcado confirmado no se cambia. */
const claveBorrador = (unitId: string) => `estudio:volcado:${unitId}`;
function leerBorrador(unitId: string): string {
	try { return window.localStorage.getItem(claveBorrador(unitId)) ?? ""; } catch { return ""; }
}
function escribirBorrador(unitId: string, texto: string) {
	try {
		if (texto) window.localStorage.setItem(claveBorrador(unitId), texto);
		else window.localStorage.removeItem(claveBorrador(unitId));
	} catch { /* sin almacenamiento, el borrador vive mientras la página esté abierta */ }
}

const TITULO_ORIENTAR = "Lo que ya sabes";
/** Lo que admite el volcado (Estudio: `VOLCADO_MAX`); el editor rechaza lo que lo supere. */
const VOLCADO_MAX = 20000;
function BotonFormato({ etiqueta, onClick, disabled, activo, children }: { etiqueta: string; onClick(): void; disabled: boolean; activo?: boolean; children: ReactNode }) {
	return (
		<Button
			type="button" variant="ghost" size="icon" aria-label={etiqueta} title={etiqueta} disabled={disabled}
			aria-pressed={activo === undefined ? undefined : activo}
			// El botón no roba el foco ni la selección al campo.
			onMouseDown={(e) => e.preventDefault()} onClick={onClick}
			className={cn("size-9 text-foreground/80 [&_svg:not([class*='size-'])]:size-4", activo && "bg-accent text-accent-foreground")}
		>{children}</Button>
	);
}

const Separador = () => <span aria-hidden="true" className="mx-1.5 h-6 w-px shrink-0 bg-border" />;

/** La barra de formato del volcado: ejecuta comandos del editor (negrita, títulos, listas…); lo guardado sigue siendo Markdown. */
function BarraFormato({ editor, disabled }: { editor: Editor | null; disabled: boolean }) {
	const sobre = (accion: (e: Editor) => void) => () => { if (editor) accion(editor); };
	const on = useEditorState({
		editor,
		selector: ({ editor: e }) => ({
			negrita: !!e?.isActive("bold"), cursiva: !!e?.isActive("italic"), subrayado: !!e?.isActive("underline"), tachado: !!e?.isActive("strike"),
			codigo: !!e?.isActive("code"), vinetas: !!e?.isActive("bulletList"), numerada: !!e?.isActive("orderedList"), enlace: !!e?.isActive("link"),
			estilo: e?.isActive("heading", { level: 1 }) ? "Título" : e?.isActive("heading", { level: 2 }) ? "Subtítulo" : "Texto",
		}),
	});
	const sinEditor = disabled || !editor;
	return (
		// Los controles se retiran a la periferia: la barra aparece al enfocar el editor (o mientras un menú suyo está abierto).
		<div role="toolbar" aria-label="Formato del volcado" className="hidden h-9 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-border px-4 group-focus-within/volcado:flex has-[[data-state=open]]:flex">
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button type="button" variant="ghost" disabled={sinEditor} aria-label="Estilo del párrafo" title="Estilo del párrafo" className="h-9 gap-2 px-3 text-base font-normal">
						{on?.estilo ?? "Texto"}<ChevronDownIcon aria-hidden="true" className="size-4 text-muted-foreground" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
					<DropdownMenuItem onSelect={sobre(e => { e.chain().focus().setParagraph().run(); })}>Texto</DropdownMenuItem>
					<DropdownMenuItem onSelect={sobre(e => { e.chain().focus().setHeading({ level: 1 }).run(); })}>Título</DropdownMenuItem>
					<DropdownMenuItem onSelect={sobre(e => { e.chain().focus().setHeading({ level: 2 }).run(); })}>Subtítulo</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<Separador />
			<BotonFormato etiqueta="Negrita" disabled={sinEditor} activo={on?.negrita} onClick={sobre(e => { e.chain().focus().toggleBold().run(); })}><BoldIcon /></BotonFormato>
			<BotonFormato etiqueta="Cursiva" disabled={sinEditor} activo={on?.cursiva} onClick={sobre(e => { e.chain().focus().toggleItalic().run(); })}><ItalicIcon /></BotonFormato>
			<BotonFormato etiqueta="Subrayado" disabled={sinEditor} activo={on?.subrayado} onClick={sobre(e => { e.chain().focus().toggleUnderline().run(); })}><UnderlineIcon /></BotonFormato>
			<BotonFormato etiqueta="Tachado" disabled={sinEditor} activo={on?.tachado} onClick={sobre(e => { e.chain().focus().toggleStrike().run(); })}><StrikethroughIcon /></BotonFormato>
			<BotonFormato etiqueta="Código" disabled={sinEditor} activo={on?.codigo} onClick={sobre(e => { e.chain().focus().toggleCode().run(); })}><CodeIcon /></BotonFormato>
			<Separador />
			<BotonFormato etiqueta="Lista con viñetas" disabled={sinEditor} activo={on?.vinetas} onClick={sobre(e => { e.chain().focus().toggleBulletList().run(); })}><ListIcon /></BotonFormato>
			<BotonFormato etiqueta="Lista numerada" disabled={sinEditor} activo={on?.numerada} onClick={sobre(e => { e.chain().focus().toggleOrderedList().run(); })}><ListOrderedIcon /></BotonFormato>
			<Separador />
			<BotonFormato etiqueta="Enlace" disabled={sinEditor} activo={on?.enlace} onClick={sobre(editarEnlace)}><LinkIcon /></BotonFormato>
			<span className="ml-auto flex items-center gap-0.5">
				<BotonFormato etiqueta="Deshacer" disabled={sinEditor} onClick={sobre(e => { e.chain().focus().undo().run(); })}><Undo2Icon /></BotonFormato>
				<BotonFormato etiqueta="Rehacer" disabled={sinEditor} onClick={sobre(e => { e.chain().focus().redo().run(); })}><Redo2Icon /></BotonFormato>
			</span>
		</div>
	);
}

/** Orientar: «Lo que sabía antes», el volcado ya escrito o el editor para escribirlo sin ayuda. */
function Orientar({ unidad: u, ocupado, editable, confirmarYContinuar }: {
	unidad: LecturaUnidad; ocupado: boolean; editable: boolean; confirmarYContinuar(texto: string): void;
}) {
	const [texto, setTexto] = useState("");
	const [borrador, setBorrador] = useState<"nada" | "guardado" | "recuperado" | "vacio" | "limite">("nada");
	const [editor, setEditor] = useState<Editor | null>(null);
	useEffect(() => {
		if (u.volcado) { escribirBorrador(u.id, ""); return; }
		const previo = leerBorrador(u.id);
		if (previo) { setTexto(previo); setBorrador("recuperado"); }
	}, [u.id, u.volcado]);

	if (u.volcado) {
		return (
			<Seccion titulo={TITULO_ORIENTAR} grande>
				<div className="rounded-xl border border-border bg-card px-7 py-5"><TextoConMates className="[--lh-prose-size:17px]">{u.volcado.texto}</TextoConMates></div>
				<p className="mt-3 text-base text-muted-foreground">
					Escrito el {dia.format(new Date(u.volcado.fecha))}{u.volcado.origen === "sondeo" ? ", al pedírtelo el tutor" : ""}. Es el «antes» con el que comparar lo que aprendas.
				</p>
			</Seccion>
		);
	}
	if (!editable) return <Vacio>Esta unidad está archivada y no tiene volcado inicial.</Vacio>;
	const vacio = texto.trim() === "";
	const guardarBorrador = () => { escribirBorrador(u.id, texto); setBorrador("guardado"); };
	return (
		<Seccion titulo={TITULO_ORIENTAR} grande>
			<p className="mb-5 text-base text-muted-foreground">Escribe sin ayuda qué sabes, qué crees, qué no sabes y qué te preguntas sobre el tema.</p>
			<div className="group/volcado flex h-72 flex-col overflow-hidden rounded-xl border border-border bg-background focus-within:ring-2 focus-within:ring-ring">
				<BarraFormato editor={editor} disabled={ocupado} />
				<EditorMarkdown
					id={ANCLA_VOLCADO}
					etiqueta="Volcado inicial"
					valor={texto}
					alCambiar={(md) => { setTexto(md); escribirBorrador(u.id, md); setBorrador(md.trim() ? "guardado" : "nada"); }}
					deshabilitado={ocupado}
					editorRef={setEditor}
					maxCaracteres={VOLCADO_MAX}
					alSuperarLimite={() => setBorrador("limite")}
					placeholder={"Sé que…\n\nCreo que…\n\nNo sé…\n\nMe pregunto…"}
					className="min-h-0 flex-1 overflow-y-auto"
					claseContenido="min-h-full px-7 pb-7 pt-2.5 [--lh-prose-size:18px] [--lh-prose-leading:1.9]"
				/>
			</div>
			<div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-3">
				<div className="min-w-0 flex-1 basis-80">
					<p id="nota-volcado" className="flex items-center gap-2.5 text-base text-muted-foreground">
						<InfoIcon aria-hidden="true" className="size-4 shrink-0" />Este volcado inicial se mantiene sin editar una vez confirmado.
					</p>
					<p role="status" className="mt-1 pl-[28px] text-sm text-muted-foreground">
						{borrador === "limite" ? `El volcado no puede pasar de ${VOLCADO_MAX} caracteres.` : borrador === "vacio" ? "Escribe algo antes de confirmar el volcado." : borrador === "recuperado" ? "Borrador recuperado de este equipo" : borrador === "guardado" ? "Borrador guardado en este equipo" : ""}
					</p>
				</div>
				<Button type="button" variant="outline" disabled={ocupado} onClick={guardarBorrador} className="h-9 rounded-[10px] px-5 text-base">Guardar borrador</Button>
				{/* Siempre activo, como en el diseño: vacío, avisa y lleva al editor en vez de quedarse gris. */}
				<Button type="button" disabled={ocupado} onClick={() => { if (vacio) { setBorrador("vacio"); editor?.commands.focus(); } else confirmarYContinuar(texto); }} className="h-9 rounded-[10px] px-5 text-base">Confirmar y continuar</Button>
			</div>
		</Seccion>
	);
}

function ListaFuentes({ unidad: u, acciones, soloPendientes = false, ocupado = false, generando = null }: {
	unidad: LecturaUnidad; acciones: AccionesUnidad; soloPendientes?: boolean;
	/** Solo en Exponer: con la unidad activa, cada fuente que es un documento ofrece generar sus preguntas. */
	ocupado?: boolean; generando?: string | null;
}) {
	const puedeGenerar = !soloPendientes && u.estado === "activa";
	const fuentes = soloPendientes ? u.fuentes.filter(f => f.capturas > 0 && !f.reconstruida) : u.fuentes;
	return (
		<ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
			{fuentes.map((f, i) => {
				// La acción es por documento: con varios localizadores del mismo, un solo botón, en su primera fila.
				const ofrece = puedeGenerar && !!f.documentoId && fuentes.findIndex(x => x.documentoId === f.documentoId) === i;
				const datos = (
					<>
						<BookOpenIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
						<span className="min-w-0 flex-1 text-base">
							{f.titulo}
							{f.localizador && <span className="text-muted-foreground">, {f.localizador}</span>}
						</span>
						<span className="shrink-0 text-sm text-muted-foreground">
							{notas(f.capturas)}{f.capturas > 0 && (f.reconstruida ? ", reconstruida" : ", sin reconstruir")}
						</span>
					</>
				);
				return (
					<li key={`${f.path}#${f.localizador ?? ""}`} className={ofrece ? "flex items-center" : undefined}>
						{f.documentoId ? (
							<a
								href={rutaLector(f.documentoId, { unidad: u.id })}
								onClick={(e) => { e.preventDefault(); acciones.navegar(rutaLector(f.documentoId!, { unidad: u.id })); }}
								className={`anillo-foco flex items-center gap-3 px-4 py-3 hover:bg-accent/40${ofrece ? " min-w-0 flex-1" : ""}`}
							>{datos}</a>
						) : <div className="flex items-center gap-3 px-4 py-3">{datos}</div>}
						{ofrece && (
							<div className="mr-2 flex max-w-48 shrink-0 flex-col items-end gap-1">
								<Button
									size="sm" variant="ghost" disabled={ocupado || !f.reconstruida} aria-busy={generando === f.documentoId} aria-label={`Generar preguntas de ${f.titulo}`}
									aria-describedby={f.reconstruida ? undefined : `motivo-${f.documentoId}`}
									onClick={() => acciones.generarPreguntas(f.documentoId!, f.titulo)}
								>
									{generando === f.documentoId ? <><Loader2Icon aria-hidden="true" className="size-4 animate-spin" />Generando…</> : "Generar preguntas"}
								</Button>
								{!f.reconstruida && <span id={`motivo-${f.documentoId}`} className="text-right text-xs text-muted-foreground">Reconstruye sin mirar antes de generar preguntas</span>}
							</div>
						)}
					</li>
				);
			})}
		</ul>
	);
}

/** Exponer y capturar: las fuentes de la unidad, que se leen con ella, y sus cuadernos. */
function Exponer({ unidad: u, ocupado, generando, acciones }: { unidad: LecturaUnidad; ocupado: boolean; generando: string | null; acciones: AccionesUnidad }) {
	return (
		<>
			<Seccion titulo="Fuentes" accion={u.fuentes.length > 0 && <Button size="sm" variant="ghost" onClick={() => acciones.navegar(RUTA_BIBLIOTECA)}><LibraryIcon className="size-4" />Biblioteca</Button>}>
				{u.fuentes.length === 0 ? (
					<Vacio accion={<Button size="sm" variant="secondary" onClick={() => acciones.navegar(RUTA_BIBLIOTECA)}>Ir a la Biblioteca</Button>}>
						Aún no hay fuentes. Vincula un documento desde la Biblioteca para leerlo dentro de esta unidad.
					</Vacio>
				) : (
					<>
						<ListaFuentes unidad={u} acciones={acciones} ocupado={ocupado} generando={generando} />
						<p className="mt-2 text-sm text-muted-foreground">Lo que captures al leer una fuente desde aquí queda en esta unidad.</p>
					</>
				)}
			</Seccion>
			{/* Sin cuadernos no hay sección: «Nuevo cuaderno» se ofrece en el panel de contexto. */}
			{u.cuadernos.length > 0 && <Seccion titulo="Cuadernos">
				<ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
					{u.cuadernos.map(c => (
						<li key={c.id} data-notebook-id={c.id}>
							<a
								href={rutaCuaderno(c.id)}
								onClick={(e) => { e.preventDefault(); acciones.navegar(rutaCuaderno(c.id)); }}
								className="anillo-foco flex items-center gap-3 px-4 py-3 hover:bg-accent/40"
							>
								<NotebookPenIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
								<span className="min-w-0 flex-1 truncate text-base">{c.titulo}</span>
								<span className="shrink-0 text-sm text-muted-foreground">
									{[c.notas ? notas(c.notas) : "", c.preguntas ? preguntas(c.preguntas) : ""].filter(Boolean).join(", ")}
								</span>
							</a>
						</li>
					))}
				</ul>
			</Seccion>}
		</>
	);
}

/** Reconstruir y contrastar: lo capturado que falta reconstruir, el intento a medias y la práctica. */
function Reconstruir({ unidad: u, ocupado, enCurso, textoPracticar, practicar, sinAyudas, alternarAyudas, acciones }: {
	unidad: LecturaUnidad; ocupado: boolean; enCurso: LecturaUnidad["intentos"][number] | null; textoPracticar: string; practicar(): void;
	sinAyudas: boolean; alternarAyudas(): void; acciones: AccionesUnidad;
}) {
	const pendientes = u.fuentes.filter(f => f.capturas > 0 && !f.reconstruida);
	return (
		<>
			<div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
				<p className="min-w-0 flex-1 text-sm text-muted-foreground">
					{sinAyudas ? "Fuentes, notas y tutor ocultos. Reconstruye con lo que recuerdes y contrasta al terminar." : "Para reconstruir sin mirar, oculta las fuentes, las notas y el tutor."}
				</p>
				<Button size="sm" variant="outline" aria-pressed={sinAyudas} onClick={alternarAyudas}>
					<EyeOffIcon className="size-4" />{sinAyudas ? "Mostrar ayudas" : "Ocultar ayudas"}
				</Button>
			</div>
			{/* Sin nada capturado pendiente no hay sección (R2). */}
			{pendientes.length > 0 && (
				<Seccion titulo="Pendiente de reconstruir" className="mt-8">
					{sinAyudas
						? <p className="text-sm text-muted-foreground">{pendientes.length === 1 ? "1 fuente" : `${pendientes.length} fuentes`} con notas sin reconstruir.</p>
						: <ListaFuentes unidad={u} acciones={acciones} soloPendientes />}
					<ComoSeCalcula regla="Una fuente queda pendiente cuando capturaste notas de ella y después no hubo un cierre de bloque ni un Intento hecho sin abrir la fuente." />
				</Seccion>
			)}
			{u.estado === "activa" && (
				<Seccion titulo="Práctica">
					<div className="flex flex-wrap items-center gap-3">
						<p className="min-w-0 flex-1 text-sm text-muted-foreground">
							{enCurso ? `Tienes un intento ${enCurso.estado === "open" ? "a medias" : "sin valorar"} del ${corta(new Date(enCurso.fecha))}.` : "Responde sin la fuente, contrasta y valora tu respuesta."}
						</p>
						<Button variant="outline" disabled={ocupado} onClick={practicar}><PencilLineIcon className="size-4" />{textoPracticar}</Button>
					</div>
				</Seccion>
			)}
		</>
	);
}

/** Mantener y usar: el próximo repaso, las preguntas de recuperación y los intentos. */
function Mantener({ unidad: u, ahora, ocupado, enCurso, acciones }: { unidad: LecturaUnidad; ahora: Date; ocupado: boolean; enCurso: boolean; acciones: AccionesUnidad }) {
	const sinEvidencia = u.etapa.kind === "nueva";
	// Cada bloque aparece cuando tiene algo (R2); la parte entera, vacía, se dice una sola vez.
	const nada = sinEvidencia && !u.proximoRepaso && u.preguntas.length === 0 && u.intentos.length === 0;
	return (
		<>
			{nada
				? <Vacio>Aquí verás tu próximo repaso, tus preguntas de recuperación y tus intentos cuando practiques.</Vacio>
				: !sinEvidencia || u.proximoRepaso ? <EvidenciaCalculada unidad={u} ahora={ahora} /> : null}
			<dl className="mt-8 grid gap-3 sm:max-w-xs first:mt-0">
				<Dato titulo="Se practica" bloque="practica">{u.practica ? PRACTICA[u.practica] : `Según el tipo: ${u.practicaEfectiva}`}</Dato>
			</dl>
			{u.preguntas.length > 0 && <Seccion titulo="Preguntas de recuperación" className="mt-8">
				<ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
					{u.preguntas.map(q => (
						<li key={`${q.cuadernoId}/${q.id}`} className="flex items-center gap-3 px-4 py-2.5">
							<HelpCircleIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
							<span className="min-w-0 flex-1 text-base">{q.pregunta}</span>
							{u.estado === "activa" && !enCurso && (
								<Button size="sm" variant="ghost" disabled={ocupado}
									onClick={() => acciones.navegar(rutaPracticar(u.id, { pregunta: { cuaderno: q.cuadernoId, bloque: q.id } }))}>Practicar</Button>
							)}
						</li>
					))}
				</ul>
			</Seccion>}
			{u.intentos.length > 0 && <Seccion titulo="Intentos">
				<ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
					{u.intentos.map(i => (
						<li key={i.id} className="flex items-center gap-3 px-4 py-1.5 text-sm">
							<button type="button" onClick={() => acciones.navegar(rutaIntento(i.id))} className="anillo-foco flex min-w-0 flex-1 items-baseline gap-3 rounded-sm py-1.5 text-left">
								<span className="w-16 shrink-0 tabular-nums text-muted-foreground">{corta(new Date(i.fecha))}</span>
								<span className="min-w-0 flex-1">
									{TAREA[i.tarea]}, <span className="text-muted-foreground">{i.estado === "graded" && i.fidelidad !== null ? FIDELIDAD[i.fidelidad] : ESTADO_INTENTO[i.estado as keyof typeof ESTADO_INTENTO] ?? "Valorado"}</span>
								</span>
							</button>
							{(i.estado === "frozen" || i.estado === "graded") && (
								<Button size="sm" variant="ghost" disabled={ocupado} onClick={() => acciones.discutir(i.id)}>Discutir</Button>
							)}
						</li>
					))}
				</ul>
			</Seccion>}
			{u.cobertura.some(c => c.intentos > 0) && <CoberturaCalculada unidad={u} />}
			{u.ayuda.length > 0 && <AyudaCalculada unidad={u} />}
		</>
	);
}

/** Lo que se dice de un tipo de tarea sin intentos terminados: una actividad que no ha ocurrido, no una falta. */
const SIN_PRACTICAR: Record<Tarea, string> = {
	guiada: "sin preguntas guiadas practicadas", libre: "sin reconstrucciones libres practicadas", estructural: "sin reconstrucciones estructurales practicadas",
	aplicada: "sin casos aplicados practicados", comparacion: "sin comparaciones practicadas", transferencia: "sin transferencias practicadas",
};
const REGLA_DE_LA_COBERTURA = "Se cuentan los Intentos terminados de esta unidad (los que respondiste y contrastaste, con o sin valoración) según el tipo de tarea. Es una cuenta de lo que has practicado, nada más: no te propone qué practicar ni la compara con ningún conjunto de tipos.";
const REGLA_DE_LA_AYUDA = "De cada Intento terminado se lee la ayuda que se registró al contrastar: las pistas que pediste, si abriste la fuente y si habías visto la unidad en las 24 horas anteriores a abrirlo. Se cuenta tal como ocurrió, sin juzgarlo: no es una medida de cuánto sabes ni se compara con nada.";
const intentos = (n: number) => (n === 1 ? "1 intento" : `${n} intentos`);

/** Los tipos de tarea que se han practicado en la unidad, como actividad (ticket 33): Calculado de los Intentos terminados.
 * Un tipo sin intentos se dice «sin comparaciones practicadas», nunca como laguna; sin ningún intento, solo eso. */
function CoberturaCalculada({ unidad: u }: { unidad: LecturaUnidad }) {
	return (
		<Seccion titulo="Tipos de tarea practicados" bloque="cobertura">
			<div className="rounded-xl border border-border bg-card px-4 py-3 text-sm">
				<ul className="space-y-0.5">
					{u.cobertura.map(c => (
						<li key={c.tarea} data-tarea={c.tarea} className={c.intentos > 0 ? undefined : "text-muted-foreground"}>
							{c.intentos > 0 ? `${TAREA[c.tarea]}: ${intentos(c.intentos)}` : SIN_PRACTICAR[c.tarea]}
						</li>
					))}
				</ul>
				<ComoSeCalcula regla={REGLA_DE_LA_COBERTURA} />
			</div>
		</Seccion>
	);
}

const pistas = (n: number) => (n === 1 ? "1 pista" : `${n} pistas`);

/** La ayuda de cada Intento terminado, dicha como descripción (ticket 33): pistas, fuente abierta y exposición previa.
 * Sin puntuación, sin comparación entre intentos y sin lenguaje de mérito ni de nivel. */
function AyudaCalculada({ unidad: u }: { unidad: LecturaUnidad }) {
	const fuente = u.ayuda.filter(a => a.fuenteAbierta).length;
	const con = u.ayuda.filter(a => !a.fuenteAbierta && (a.pistas ?? 0) > 0).length;
	const sin = u.ayuda.length - fuente - con;
	const tras = u.ayuda.filter(a => a.trasExposicion).length;
	return (
		<Seccion titulo="Ayuda en tus intentos" bloque="ayuda">
			<div className="rounded-xl border border-border bg-card px-4 py-3 text-sm">
				<>
					<p data-resumen-ayuda>
						{intentos(u.ayuda.length)}: {sin} sin pistas, {con} con pistas, {fuente} con la fuente abierta{tras > 0 && `; ${tras} ${tras === 1 ? "hecho" : "hechos"} tras ver la unidad`}
					</p>
					<ul className="mt-2 space-y-0.5">
						{u.ayuda.map(a => (
							<li key={a.attemptId} data-intento={a.attemptId}>
								<span className="tabular-nums text-muted-foreground">{diaCorto(a.dia)} · {TAREA[a.tarea]}</span>: {a.fuenteAbierta ? "fuente abierta" : a.pistas ? pistas(a.pistas) : "sin pistas"}{a.trasExposicion && ", tras ver la unidad en las 24 horas previas"}
							</li>
						))}
					</ul>
				</>
				<ComoSeCalcula regla={REGLA_DE_LA_AYUDA} />
			</div>
		</Seccion>
	);
}

/** La regla con la que el regulador pasa de los intentos a la etapa y al calendario (`regulate` en `src/estudio/practice/policy.ts`). */
const REGLA_DE_LA_ETAPA = "Se repasan tus Intentos valorados, del más antiguo al más reciente. Un Intento sin pistas, con la fuente cerrada y con tu valoración «Completo» cuenta como evidencia y sube un peldaño de la escalera. Con tres o más pistas, o con la fuente abierta, el repaso vuelve a 1 día. Un Intento hecho habiendo visto la unidad desde 24 horas antes de abrirlo es práctica: solo puede adelantar el repaso. Si tu valoración y la del modelo difieren en dos o más puntos, el repaso se adelanta a 1 día para verificarlo.";

/** La etapa de la unidad como descripción de su evidencia: Calculado, con su regla y la traza de lo que hizo con cada Intento.
 * Sin Intentos valorados no hay nada que describir: se dice «sin evidencia» y no un nivel ni una fecha. */
function EvidenciaCalculada({ unidad: u, ahora }: { unidad: LecturaUnidad; ahora: Date }) {
	const sinEvidencia = u.etapa.kind === "nueva";
	return (
		<Seccion titulo="Evidencia" bloque="evidencia">
			<div className="rounded-xl border border-border bg-card px-4 py-3">
				<p className="text-base" data-testid="etapa-unidad">{sinEvidencia ? "Sin evidencia" : u.etapa.label}</p>
				<p className="mt-0.5 text-sm text-muted-foreground">
					{sinEvidencia ? "Sin intentos valorados todavía."
						: <>Próximo repaso: {u.proximoRepaso ? <span data-testid="proximo-repaso">{cuando(u.proximoRepaso, ahora)}</span> : "Sin programar"}</>}
				</p>
				<ComoSeCalcula regla={REGLA_DE_LA_ETAPA}>
					<TrazaRegulador entradas={u.traza} />
					<EscaleraDeIntervalos />
				</ComoSeCalcula>
			</div>
		</Seccion>
	);
}

function Dato({ titulo, children, origen, bloque }: { titulo: string; children: ReactNode; origen?: ReactNode; bloque?: string }) {
	return (
		<div className="rounded-xl border border-border bg-card px-4 py-3" data-bloque={bloque}>
			<dt className="flex items-center gap-2 text-sm text-muted-foreground">{titulo}{origen}</dt>
			<dd className="mt-0.5 text-base">{children}</dd>
		</div>
	);
}

/** El panel de contexto: lo vinculado a la unidad, a mano sin salir de ella, en una sola lista. Cada grupo se despliega y,
 * si hay algo que añadir, lleva su «+»: ya no hay un bloque aparte de acciones rápidas ni contadores a cero (R2). */
function PanelContexto({ unidad: u, ahora, ocupado, acciones, cerrar }: { unidad: LecturaUnidad; ahora: Date; ocupado: boolean; acciones: AccionesUnidad; cerrar?: () => void }) {
	const activa = u.estado === "activa";
	return (
		// La barra lateral derecha a toda la altura, como el panel de Claude Code (marco.tsx).
		<PanelLateral titulo="Contexto" idTitulo="contexto-unidad" data-testid="panel-contexto" cerrar={cerrar} etiquetaCerrar="Cerrar el panel de contexto">
			<div className="px-5 pb-5">
				{u.abiertas.length > 0 && (
					<GrupoPanel icono={CircleAlertIcon} titulo="Abiertas" n={u.abiertas.length} abierto>
						{u.abiertas.map(a => <FilaAbierta key={`${a.notebookId}/${a.blockId}`} abierta={a} unidadId={u.id} navegar={acciones.navegar} />)}
					</GrupoPanel>
				)}
				<GrupoPanel icono={FileTextIcon} titulo="Fuentes" n={u.fuentes.length} anadir={activa ? { etiqueta: "Vincular fuente", hacer: () => acciones.navegar(RUTA_BIBLIOTECA) } : undefined} ocupado={ocupado}>
					{u.fuentes.map(f => (
						<ItemPanel key={`${f.path}#${f.localizador ?? ""}`} ruta={f.documentoId ? rutaLector(f.documentoId, { unidad: u.id }) : undefined} navegar={acciones.navegar}
							titulo={f.titulo} detalle={f.localizador ?? undefined} />
					))}
				</GrupoPanel>
				<GrupoPanel icono={NotebookPenIcon} titulo="Cuadernos" n={u.cuadernos.length} anadir={activa ? { etiqueta: "Nuevo cuaderno", hacer: acciones.nuevoCuaderno } : undefined} ocupado={ocupado}>
					{u.cuadernos.map(c => <ItemPanel key={c.id} ruta={rutaCuaderno(c.id)} navegar={acciones.navegar} titulo={c.titulo} />)}
				</GrupoPanel>
				<GrupoPanel icono={StickyNoteIcon} titulo="Notas" n={u.notas.length} anadir={activa ? { etiqueta: "Nueva nota", hacer: acciones.nuevaNota } : undefined} ocupado={ocupado}>
					{u.notas.map(n => (
						<li key={`${n.cuadernoId}/${n.id}`} className="px-2 py-1.5 text-sm leading-snug">
							{n.simbolo && <span className="mr-1.5 text-muted-foreground">{n.simbolo}</span>}{n.texto}
							{n.cita && <q className={cn("italic text-muted-foreground", n.texto && "ml-1.5")}>{n.cita}</q>}
							{n.localizador && <span className="text-muted-foreground"> ({n.localizador})</span>}
						</li>
					))}
				</GrupoPanel>
				<GrupoPanel icono={HelpCircleIcon} titulo="Preguntas" n={u.preguntas.length} anadir={activa ? { etiqueta: "Nueva pregunta", hacer: acciones.nuevaPregunta } : undefined} ocupado={ocupado}>
					{u.preguntas.map(q => <ItemPanel key={`${q.cuadernoId}/${q.id}`} ruta={rutaCuaderno(q.cuadernoId)} navegar={acciones.navegar} titulo={q.pregunta} />)}
				</GrupoPanel>
				<GrupoPanel icono={MessageCircleIcon} titulo="Conversaciones" n={u.conversaciones.length}>
					{u.conversaciones.map(c => {
						// Como en la lista de conversaciones: si el título es el de la unidad, lo principal es la fecha de la sesión.
						const t = textosDeSesion({ ...c, origen: "unidad", unidad: { id: u.id, titulo: u.titulo }, plan: u.plan }, ahora);
						const fecha = <time dateTime={fechaDeSesion(c)}>{t.fecha}</time>;
						return (
							<li key={c.id}>
								<button type="button" onClick={() => acciones.navegar(`/chat/${c.id}`)} className="anillo-foco w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/60" data-chat-id={c.id}>
									<span className="block truncate font-semibold">{t.fechaEsPrincipal ? fecha : t.principal}</span>
									{!t.fechaEsPrincipal && <span className="block text-xs text-muted-foreground">{fecha}</span>}
									<ResumenConversacion conversacion={c} />
								</button>
							</li>
						);
					})}
				</GrupoPanel>
			</div>
		</PanelLateral>
	);
}

/** Un grupo del panel. Sin nada y sin nada que añadir no se pinta; con algo, se despliega y muestra su recuento; con una
 * acción de añadir, lleva su «+» (fuera del `summary`, para no anidar controles). */
function GrupoPanel({ icono: Icono, titulo, n, abierto, anadir, ocupado = false, children }: {
	icono: typeof CircleIcon; titulo: string; n: number; abierto?: boolean; anadir?: { etiqueta: string; hacer(): void }; ocupado?: boolean; children?: ReactNode;
}) {
	if (n === 0 && !anadir) return null;
	const mas = anadir && (
		<Button
			type="button" variant="ghost" size="icon" aria-label={anadir.etiqueta} title={anadir.etiqueta} disabled={ocupado} onClick={anadir.hacer}
			className={cn("size-8 shrink-0 text-muted-foreground", n > 0 && "absolute right-[30px] top-1")}
		><PlusIcon aria-hidden="true" className="size-4" /></Button>
	);
	if (n === 0) {
		return (
			<div className="flex min-h-10 items-center gap-3.5 border-b border-border" data-grupo-panel={titulo}>
				<Icono aria-hidden="true" strokeWidth={1.5} className="size-4 shrink-0" />
				<span className="flex-1 text-base font-semibold">{titulo}</span>
				<span className="mr-[30px]">{mas}</span>
			</div>
		);
	}
	return (
		<div className="relative border-b border-border">
			<details className="group/panel" data-grupo-panel={titulo} open={abierto}>
				<summary className="anillo-foco -mx-1 flex min-h-10 cursor-pointer list-none items-center gap-3.5 rounded-md px-1 text-base hover:bg-accent/60 [&::-webkit-details-marker]:hidden">
					<Icono aria-hidden="true" strokeWidth={1.5} className="size-4 shrink-0" />
					<span className="flex-1 font-semibold">{titulo}</span>
					<span className="min-w-6 rounded-md bg-muted px-1.5 text-center text-sm tabular-nums text-muted-foreground">{n}</span>
					{anadir && <span aria-hidden="true" className="w-8 shrink-0" />}
					<ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-open/panel:rotate-90" />
				</summary>
				<ul className="pb-2 pl-7">{children}</ul>
			</details>
			{mas}
		</div>
	);
}

/** Una nota abierta: pulsarla abre su cuaderno con ella a la vista; si es un pasaje, el libro abre el lector en su página. */
function FilaAbierta({ abierta: a, unidadId, navegar }: { abierta: LecturaUnidad["abiertas"][number]; unidadId: string; navegar(r: string): void }) {
	const ruta = rutaCuaderno(a.notebookId, { nota: a.blockId });
	const lector = a.documentId ? rutaLector(a.documentId, { unidad: unidadId, ...(a.pagina ? { pagina: a.pagina } : {}) }) : null;
	const pagina = a.cita && a.pagina ? `p. ${a.pagina}` : null;
	return (
		<li className="flex items-start" data-abierta={`${a.notebookId}/${a.blockId}`}>
			<a href={ruta} onClick={(e) => { e.preventDefault(); navegar(ruta); }} className="anillo-foco flex min-w-0 flex-1 gap-2 rounded-md px-2 py-1.5 text-sm leading-snug hover:bg-accent/60">
				<span className={cn("shrink-0", tintaDe(a.symbol))}>{a.symbol}</span>
				<span className="min-w-0 flex-1">
					<span className={cn("line-clamp-2", !a.texto && "italic")}>{a.texto || a.cita}</span>
					{a.cita && (
						// La página no se corta: si falta sitio, se recorta el título de la fuente.
						<span className="flex text-xs text-muted-foreground"><span className="truncate">{a.fuente}</span>{pagina && <span className="shrink-0">, {pagina}</span>}</span>
					)}
				</span>
			</a>
			{lector && (
				<button
					type="button" aria-label="Abrir en el lector" data-abrir-lector onClick={() => navegar(lector)}
					className="anillo-foco mt-1 shrink-0 rounded-md p-1 text-muted-foreground hover:bg-accent/60 hover:text-foreground"
				><BookOpenIcon aria-hidden="true" strokeWidth={1.5} className="size-4" /></button>
			)}
		</li>
	);
}

function ItemPanel({ ruta, navegar, titulo, detalle }: { ruta?: string; navegar(r: string): void; titulo: string; detalle?: string }) {
	const contenido = <><span className="line-clamp-2">{titulo}</span>{detalle && <span className="text-muted-foreground">{detalle}</span>}</>;
	return (
		<li>
			{ruta ? (
				<a href={ruta} onClick={(e) => { e.preventDefault(); navegar(ruta); }} className="anillo-foco block rounded-md px-2 py-1.5 text-sm leading-snug hover:bg-accent/60">{contenido}</a>
			) : <span className="block px-2 py-1.5 text-sm leading-snug">{contenido}</span>}
		</li>
	);
}

/** Lo que dejó una conversación según su resumen (ticket 11): de qué trató, qué quedó abierto y qué sigue. */
function ResumenConversacion({ conversacion: c }: { conversacion: LecturaUnidad["conversaciones"][number] }) {
	const r = c.resumen;
	return (
		<span className="mt-0.5 block space-y-0.5 text-xs text-muted-foreground">
			{r ? <>
				<span className="block"><Origen origen="lectura-del-modelo" autoria="del tutor" /></span>
				<span className="block text-foreground/80">{r.tema}</span>
				{r.abierto.length > 0 && <span className="block">Quedó abierto: {r.abierto.join("; ")}</span>}
				{r.siguiente && <span className="block">Siguiente paso: {r.siguiente}</span>}
				{c.resumenAntiguo && <span className="block italic">El resumen es anterior a los últimos mensajes.</span>}
			</> : !c.resumenError && <span className="block">Sin resumen todavía: se hace tras 20 minutos sin actividad o con «Resumir ahora» en su menú.</span>}
			{c.resumenError && <span className="block text-destructive">{c.resumenError}</span>}
		</span>
	);
}

/** La lista de planes (la página la crea otro cambio). */
const RUTA_PLANES = "/planes";

/** Las migas de una unidad: Planes, el plan del que es tema y la unidad con su título corto. Sin plan no hay jerarquía que enseñar. */
export function migasDeUnidad(u: Pick<LecturaUnidad, "plan" | "titulo">): Miga[] {
	return u.plan ? [{ etiqueta: "Planes", ruta: RUTA_PLANES }, { etiqueta: u.plan.objetivo, ruta: rutaPlan(u.plan.id) }, { etiqueta: partirTitulo(u.titulo).titulo }] : [];
}

const CLAVE_PANEL = "estudio:panel-contexto";
function panelGuardado(): boolean {
	try { return window.localStorage.getItem(CLAVE_PANEL) !== "cerrado"; } catch { return true; }
}

/** La página conectada: lee la unidad del espacio activo y se refresca con los avisos de Estudio. */
export function PaginaUnidad({ id, initialConfigured }: { id: string; initialConfigured: boolean }) {
	const router = useRouter();
	const conversacion = useAbrirConversacion(initialConfigured);
	const barra = useSidebar();
	const [unidad, setUnidad] = useState<LecturaUnidad | null>(null);
	const [falta, setFalta] = useState<string | null>(null);
	const [ocupado, setOcupado] = useState(false);
	/** El documento del que se generan preguntas (la operación tarda: llama al modelo). */
	const [generando, setGenerando] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [espacios, setEspacios] = useState<{ id: string; name: string; archived: boolean }[] | null>(null);
	// El panel se recuerda en este equipo; el modo concentración lo cierra junto con la barra lateral y al salir
	// devuelve las dos como estaban.
	const [panel, setPanel] = useState(true);
	const [concentrado, setConcentrado] = useState<{ barra: boolean; panel: boolean } | null>(null);
	useEffect(() => { setPanel(panelGuardado() && window.innerWidth >= 1100); }, []);
	const alternarPanel = () => setPanel(abierto => {
		try { window.localStorage.setItem(CLAVE_PANEL, abierto ? "cerrado" : "abierto"); } catch { /* sin almacenamiento */ }
		return !abierto;
	});
	const alternarConcentracion = () => {
		if (concentrado) {
			barra.setOpen(concentrado.barra);
			setPanel(concentrado.panel);
			setConcentrado(null);
		} else {
			setConcentrado({ barra: barra.open, panel });
			barra.setOpen(false);
			setPanel(false);
		}
	};

	/** Solo pinta la lectura más reciente: los avisos de Estudio y las operaciones leen a la vez. */
	const ultima = useRef(0);
	const leer = useCallback(async () => {
		const esta = ++ultima.current;
		// Los espacios solo hacen falta para el menú: si fallan, la página sigue sin él.
		void llamarEstudio<{ areas: { id: string; name: string; archived: boolean }[] }>("espacios")
			.then(e => { if (esta === ultima.current) setEspacios(e.areas); }, () => setEspacios(null));
		try {
			const leida = await llamarEstudio<LecturaUnidad>("unidad", { id });
			if (esta !== ultima.current) return;
			setUnidad(leida);
			setFalta(null);
		} catch (e) {
			if (esta !== ultima.current) return;
			setUnidad(null);
			setFalta(e instanceof Error ? e.message : "No se pudo leer la unidad.");
		}
	}, [id]);
	useEffect(() => { void leer(); }, [leer]);
	// El paso «Escribe lo que ya sabes» del inicio llega con el ancla del volcado: se enfoca en cuanto se pinta.
	const cargada = unidad !== null;
	const conAncla = typeof window !== "undefined" && window.location.hash === `#${ANCLA_VOLCADO}`;
	useEffect(() => { if (cargada && window.location.hash === `#${ANCLA_VOLCADO}`) requestAnimationFrame(enfocarVolcado); }, [cargada]);
	useServerEvent("estudio-changed", () => { void leer(); });
	// Renombrar o borrar una conversación desde otra ventana cambia el grupo «Conversaciones» (ticket 12).
	useServerEvent("chats-changed", () => void leer());
	useServerResync(() => void leer());
	// Renombrada en esta ventana (barra lateral o cabecera del chat): el título cambia al momento.
	useEffect(() => {
		const renombrada = (e: Event) => {
			const { id: chatId, title } = (e as CustomEvent<{ id: string; title: string }>).detail;
			setUnidad(prev => prev && { ...prev, conversaciones: prev.conversaciones.map(c => (c.id === chatId ? { ...c, title } : c)) });
		};
		window.addEventListener("lh:chat-renamed", renombrada);
		return () => window.removeEventListener("lh:chat-renamed", renombrada);
	}, []);

	const operar = async (operation: string, input: Record<string, unknown>) => {
		if (!unidad) return;
		setOcupado(true);
		setError(null);
		try {
			if (operation === "mover-a-espacio") {
				await llamarEstudio(operation, { kind: "unidad", id: unidad.id, areaId: input.areaId });
			} else if (operation === "guardar-volcado") {
				await llamarEstudio(operation, { unitId: unidad.id, ...input });
			} else {
				await llamarEstudio(operation, { id: unidad.id, expectedRevision: unidad.revision, ...input });
			}
		} catch (e) {
			setError(e instanceof Error ? e.message : "No se pudo cambiar la unidad.");
		}
		await leer();
		setOcupado(false);
	};

	/** Como «Nuevo cuaderno» en Cuadernos y en ⌘K, ya vinculado a la unidad. */
	const nuevoCuaderno = async () => {
		if (!unidad) return;
		setOcupado(true);
		setError(null);
		try {
			const c = await crearCuaderno(unidad.id);
			router.push(rutaCuaderno(c.id, { nuevo: true }));
		} catch (e) {
			setError(e instanceof Error ? e.message : "No se pudo crear el cuaderno.");
			setOcupado(false);
		}
	};

	/** «Generar preguntas» de una fuente: el cuaderno nuevo se abre para revisarlo; si falla, no queda nada y el aviso dice por qué. */
	const generarPreguntas = async (documentoId: string, titulo: string) => {
		if (!unidad) return;
		setGenerando(documentoId);
		setError(null);
		try {
			const r = await llamarEstudio<{ cuaderno: { id: string }; truncado: boolean; limite: number }>("generar-preguntas", { unitId: unidad.id, documentId: documentoId });
			router.push(rutaCuaderno(r.cuaderno.id, r.truncado ? { truncado: r.limite } : {}));
		} catch (e) {
			setError(`No se pudieron generar las preguntas de «${titulo}»: ${e instanceof Error ? e.message : "error desconocido"}`);
			setGenerando(null);
		}
	};

	/** «Nueva nota» / «Nueva pregunta»: el cuaderno más reciente de la unidad, o uno nuevo vinculado, con el bloque listo al final. */
	const nuevoBloqueEnCuaderno = async (insertar: "nota" | "pregunta") => {
		if (!unidad) return;
		setOcupado(true);
		setError(null);
		try {
			const id = unidad.cuadernos[0]?.id ?? (await crearCuaderno(unidad.id)).id;
			router.push(rutaCuaderno(id, { insertar }));
		} catch (e) {
			setError(e instanceof Error ? e.message : "No se pudo abrir el cuaderno.");
			setOcupado(false);
		}
	};

	const banda = (conPanel: boolean) => (
		<BandaSuperior
			className="h-16 items-start pl-8 pt-5"
			sinHueco={conPanel}
			acciones={unidad && <div className="flex items-center gap-3">
				<Button variant="outline" className="h-9 gap-2.5 rounded-[10px] px-4 text-base font-normal" aria-pressed={concentrado !== null} onClick={alternarConcentracion}>
					{concentrado ? <MinimizeIcon className="size-4" /> : <MaximizeIcon className="size-4" />}
					{concentrado ? "Salir de concentración" : "Modo concentración"}
				</Button>
				{/* Abierto, el panel se cierra desde su cabecera; cerrado, se abre desde aquí. */}
				{!conPanel && (
					<Button size="icon" variant="outline" className="size-8 rounded-[10px]" aria-pressed={false} aria-label="Abrir el panel de contexto" title="Abrir el panel de contexto" onClick={alternarPanel}>
						<PanelRightIcon className="size-4" />
					</Button>
				)}
			</div>}
		>
			{unidad && <div className="pt-2"><Migas migas={migasDeUnidad(unidad)} navegar={(r) => router.push(r)} /></div>}
		</BandaSuperior>
	);

	return (
		<div className="relative flex h-dvh flex-col font-prose">
			{!unidad && banda(false)}
			{unidad ? (
				<PaginaUnidadEstudio
					key={unidad.id}
					unidad={unidad}
					// Los vivos y, si está archivado, el suyo: el menú enseña siempre dónde está.
					espacios={espacios?.filter(a => !a.archived || a.id === unidad.areaId) ?? null}
					ocupado={ocupado || conversacion.abriendo || generando !== null}
					generando={generando}
					error={error ?? conversacion.error}
					pestana={conAncla ? "orientar" : undefined}
					panelAbierto={panel}
					alternarPanel={alternarPanel}
					banda={banda}
					acciones={{
						estudiar: () => void conversacion.abrir(unidad.titulo, { tipo: "unidad", unitId: unidad.id }),
						discutir: (attemptId) => void conversacion.abrir(`Intento sobre ${unidad.titulo}`, { tipo: "intento", attemptId }),
						guardarVolcado: (texto) => void operar("guardar-volcado", { texto }),
						paso: (p) => {
							const destino = destinoDelPaso(p, unidad.id, "unidad");
							if (destino.tipo === "tutor") void conversacion.abrir(unidad.titulo, { tipo: "unidad", unitId: unidad.id });
							else if (p.tipo !== "volcado") router.push(destino.ruta);
						},
						definir: ({ capacidad, criterio }) => void operar("editar-unidad", { capability: capacidad, criterion: criterio }),
						pedirPropuesta: () => void conversacion.abrir(unidad.titulo, { tipo: "unidad", unitId: unidad.id }, PEDIR_PROPUESTA),
						guardarRequisito: (ids) => void operar("editar-unidad", { requiere: ids }),
						decidirRequisito: (acepta) => void operar(acepta ? "aceptar-requisito" : "descartar-requisito", {}),
						ajustar: (cambios) => void operar("editar-unidad", cambios),
						confirmar: () => void operar("confirmar-unidad", {}),
						archivar: () => void operar("archivar-unidad", {}),
						moverAEspacio: (areaId) => void operar("mover-a-espacio", { areaId }),
						nuevoCuaderno: () => void nuevoCuaderno(),
						nuevaNota: () => void nuevoBloqueEnCuaderno("nota"),
						nuevaPregunta: () => void nuevoBloqueEnCuaderno("pregunta"),
						generarPreguntas: (documentoId, titulo) => void generarPreguntas(documentoId, titulo),
						navegar: (ruta) => router.push(ruta),
					}}
				/>
			) : falta ? (
				<div className="mx-auto w-full max-w-[56rem] px-8 pt-4">
					<p className="text-muted-foreground">Esta unidad no está en el espacio activo. Elige su espacio en el menú de la barra lateral o vuelve al plan.</p>
					<Button variant="link" className="h-auto p-0" onClick={() => router.push("/")}>Ir a Inicio</Button>
				</div>
			) : (
				<p className="mx-auto w-full max-w-[56rem] px-8 pt-4 text-sm text-muted-foreground" role="status">Cargando…</p>
			)}
			{conversacion.dialogo}
		</div>
	);
}
