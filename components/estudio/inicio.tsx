"use client";

/**
 * El inicio del armazón de estudio: responde a «¿qué debo hacer ahora?». Es el centro de operaciones del día, no un
 * panel de análisis (ese está en /progreso).
 *
 * Columna principal: cabecera con el saludo y el día consultado, «Continuar aprendiendo» (la única acción primaria: el
 * paso que propone Estudio según la fase del ciclo de la unidad o, sin paso, la continuación del plan; su menú «…»
 * guarda los repasos de hoy, la conversación por retomar y «Añadir contexto»), «Acciones rápidas», «Plan en curso» y
 * «Actividad reciente». A la derecha, tarjetas de seguimiento (`inicio-seguimiento.tsx`); bajo 1280 px van debajo.
 * Sin grafo, sin cadenas, sin coste, sin importación de notas y sin el conmutador entre enseñar y practicar (ADR 0005).
 *
 * `InicioEstudio` es pura; `Inicio` la conecta con Estudio, con la configuración de modelos y con la creación de
 * conversaciones del núcleo.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
	ArrowRightIcon, BoxIcon, CalendarIcon, ChevronLeftIcon, ChevronRightIcon, CircleCheckIcon, ClockIcon, FileTextIcon, FlaskConicalIcon, LinkIcon,
	MessageCircleIcon, NotebookPenIcon, PlayIcon, PlusIcon, RotateCwIcon, SparklesIcon, TargetIcon, Undo2Icon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SetupDialog } from "@/components/setup-dialog";
import { openModelPicker, selectedModelUnavailable, useModelSetup } from "@/components/setup-cta";
import { OPENING_PROMPT_FAILURE } from "@/components/opening-prompt";
import { SessionStarter } from "@/components/start-session";
import { ErrorConcesiones } from "@/components/concesiones-cliente";
import { useServerEvent, useServerResync } from "@/components/server-events";
import { cambiarPlan, llamarEstudio } from "./llamar";
import { useAbrirConversacion } from "./abrir-conversacion";
import { rutaIntento, rutaPracticar } from "./intento";
import { usePorDecidir } from "./por-decidir";
import { isoLocal, lunesDe, sumar, useDatosAgenda, type DatosAgenda, type Rango } from "./agenda";
import { RUTA_CUADERNOS } from "./cuadernos";
import { destinoDelPaso, rutaVolcado } from "./paso";
import { ANCLA_SUBIR, RUTA_BIBLIOTECA } from "./documentos";
import type { CicloUnidad, HechoAgenda, LecturaInicio, LecturaPlanes, LecturaPorDecidir, PasoDeUnidad, PlanLeido } from "./tipos";
import { unidadesEnOrden } from "./planes";
import { continuacionDelPlan, lineaDeEstado, rutaPlan, TIPO_ELEMENTO } from "./plan";
import { GRUPOS, TEXTO_ESTADO } from "./ciclo";
import { BandaSuperior, BarraProgreso, MenuMas } from "./marco";
import { partirTitulo, pestanaInicial } from "./unidad";
import { Enlace, PanelSeguimiento, planEnCurso, TARJETA, TITULO_TARJETA } from "./inicio-seguimiento";

/** Un repaso de hoy: el intento a medias, si lo hay, o la unidad. */
type Repaso = { unitId: string; intentoId: string | null };
/** La unidad sobre la que se pregunta, se practica o se añade contexto. */
export interface UnidadDeContexto { unitId: string; titulo: string }

export interface AccionesInicio {
	/** Abre una conversación nueva con un mensaje ya enviado; con unidad, la lleva como contexto. */
	enviar(texto: string, unitId: string | null): void;
	/** «Preguntar al tutor»: abre una conversación nueva sin enviar nada; con unidad, la lleva como contexto. */
	preguntarTutor(unidad: UnidadDeContexto | null): void;
	paso(paso: PasoDeUnidad): void;
	repasar(repaso: Repaso): void;
	retomar(chatId: string): void;
	abrirUnidad(unitId: string): void;
	/** Crea un plan del espacio con su objetivo, sin pasar por el tutor, y lo abre. Un espacio admite varios. */
	crearPlan(objetivo: string): void;
	/** Abre la práctica de una unidad elegida por el proyecto, toque o no. */
	ponerAPrueba(unitId: string): void;
	/** Biblioteca, en su acción de subir una fuente. */
	anadirMaterial(): void;
	/** El campo del volcado inicial en la página de la unidad. */
	abrirVolcado(unitId: string): void;
	/** Cuadernos, desde el botón «Nueva nota». Sin esta acción no se ofrece. */
	abrirNotas?(): void;
	/** Navega a una ruta de la app (el plan, el progreso). Sin ella, los enlaces son enlaces normales. */
	navegar?(ruta: string): void;
	/** Decide trabajar un tema del plan sin unidad y abre la unidad que sale. Sin ella, lleva al plan. */
	trabajarTema?(planId: string, elementoId: string): void;
	/** Marca un hito del plan como hecho (la operación «cambiar-plan»). Sin ella, las casillas son de solo lectura. */
	marcarHito?(planId: string, elementoId: string): void;
	/** Abre «Configura tus modelos». Sin esta acción no se ofrece el aviso de modelos. */
	configurarModelos?(): void;
}

/** Los elementos del plan desde el actual, en el orden del plan: el actual es el primero sin marcar. */
function proximosDelPlan(plan: PlanLeido, max = 5) {
	const i = plan.elementos.findIndex(e => !e.hecho);
	const desde = Math.max(0, i);
	return { actual: i >= 0 ? plan.elementos[i]! : null, lista: plan.elementos.slice(desde, desde + max) };
}

export function InicioEstudio({ lectura, unidades, sinModelos = false, sinPlanes = false, planes = null, agenda, ahora = new Date(), ocupado, error, acciones, porDecidir }: {
	/** Nombre del espacio activo; null con «Todos». Lo reciben todas las vistas del armazón; el inicio no lo pinta. */
	espacio?: string | null;
	/** null mientras se lee. */
	lectura: LecturaInicio | null;
	/** Las unidades activas de los planes, en su orden. */
	unidades: UnidadActiva[];
	/** Faltan modelos o claves: el inicio ofrece configurarlos, porque sin ellos el tutor no puede responder. */
	sinModelos?: boolean;
	/** El espacio activo no tiene ningún plan vivo: el inicio ofrece crear uno. */
	sinPlanes?: boolean;
	/** La lectura `planes`; null mientras se lee. De ella salen el plan en curso, el ciclo y los hitos. */
	planes?: LecturaPlanes | null;
	/** Lo leído de la agenda y a quién avisar de los rangos que pide. */
	agenda: { datos: DatosAgenda | null; error?: string | null; refrescar?(): void; onRangos(r: { visible: Rango; seleccion: Rango }): void };
	ahora?: Date;
	ocupado: boolean;
	error: string | null;
	acciones: AccionesInicio;
	/** Lo que espera una decisión de quien estudia y cómo abrir su panel; sin ello no se enseña la sección. */
	porDecidir?: { total: number; abrir(): void; lectura: LecturaPorDecidir | null };
}) {
	const paso = lectura?.paso ?? null;
	const plan = planEnCurso(planes);
	const continuacion = !paso && plan ? continuacionDelPlan(plan) : null;
	// La unidad sobre la que se actúa: la del paso propuesto o, sin paso, la que abriría la continuación del plan.
	const contexto: UnidadDeContexto | null = paso ? { unitId: paso.unitId, titulo: paso.titulo }
		: continuacion?.tipo === "abrir" && continuacion.elemento.unidad ? { unitId: continuacion.unidadId, titulo: continuacion.elemento.unidad.titulo } : null;

	// El día consultado: hoy, o uno anterior con las flechas. La agenda trae las dos últimas semanas hasta ese día.
	const hoy = agenda.datos?.hoy ?? isoLocal(ahora);
	const [consultado, setConsultado] = useState<string | null>(null);
	const dia = consultado && consultado < hoy ? consultado : hoy;
	const lunes = lunesDe(hoy);
	const pedirRangos = useRef(agenda.onRangos);
	pedirRangos.current = agenda.onRangos;
	useEffect(() => {
		const desde = sumar(dia, -13);
		const semana = { desde: desde < lunes ? desde : lunes, hasta: sumar(lunes, 6) };
		pedirRangos.current({ visible: semana, seleccion: semana });
	}, [lunes, dia]);

	return (
		<div className="relative flex h-dvh flex-col font-prose">
			<BandaSuperior />
			<main className="min-w-0 flex-1 overflow-y-auto px-6 pb-16 pt-4 sm:px-10">
				<div className="mx-auto grid max-w-[1320px] gap-8 xl:grid-cols-[minmax(0,1fr)_420px] xl:gap-10">
					<div className="flex min-w-0 flex-col gap-8">
						<header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
							<div className="min-w-0">
								<h1 className="font-title titulo-pagina font-semibold leading-tight tracking-tight" suppressHydrationWarning>{saludo(ahora)}</h1>
								<p className="mt-1 text-lg text-muted-foreground">¿Qué vas a aprender hoy?</p>
							</div>
							<SelectorDeDia dia={dia} hoy={hoy} cambiar={(d) => setConsultado(d === hoy ? null : d)} />
						</header>
						{error && <p role="alert" className="-mt-4 text-sm text-destructive">{error}</p>}
						{sinModelos && acciones.configurarModelos && (
							<section aria-label="Modelos" className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-border bg-foreground/[0.03] px-6 py-4">
								<p className="min-w-0 flex-1 basis-64 text-base text-muted-foreground">El tutor necesita un modelo de IA para responderte.</p>
								<Button variant="outline" data-ficha="modelos" data-tutorial="configurar-modelos" className="h-9 rounded-xl px-5 text-base font-normal" onClick={acciones.configurarModelos}>Configura tus modelos</Button>
							</section>
						)}

						{lectura && <Continuar lectura={lectura} planes={planes} plan={plan} sinPlanes={sinPlanes} ocupado={ocupado} acciones={acciones} contexto={contexto} />}
						<AccionesRapidas unidades={unidades} contexto={contexto} ocupado={ocupado} acciones={acciones} />
						{lectura && plan && <PlanEnCurso plan={plan} acciones={acciones} />}
						<ActividadReciente datos={agenda.datos} dia={dia} hoy={hoy} error={agenda.error} reintentar={agenda.refrescar} acciones={acciones} />
					</div>
					<PanelSeguimiento
						lectura={lectura}
						planes={planes}
						agenda={agenda.datos}
						lunes={lunes}
						hoy={hoy}
						porDecidir={porDecidir}
						navegar={acciones.navegar}
						abrirUnidad={acciones.abrirUnidad}
						marcarHito={acciones.marcarHito}
					/>
				</div>
			</main>
		</div>
	);
}

const DIA_SEMANA = new Intl.DateTimeFormat("es-ES", { weekday: "short" });
const DIA_MES = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long" });
const DIA_MES_CORTO = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" });
export const fechaDe = (dia: string) => { const [a, m, d] = dia.split("-").map(Number); return new Date(a!, m! - 1, d!); };
/** «Vie, 27 de noviembre». */
export function fechaDelSelector(dia: string): string {
	const f = fechaDe(dia);
	const semana = DIA_SEMANA.format(f).replace(".", "");
	return `${semana.charAt(0).toLocaleUpperCase("es-ES")}${semana.slice(1)}, ${DIA_MES.format(f)}`;
}
/** El saludo según la hora. */
export function saludo(ahora: Date): string {
	const h = ahora.getHours();
	return h >= 6 && h < 14 ? "Buenos días" : h >= 14 && h < 21 ? "Buenas tardes" : "Buenas noches";
}
/** Una unidad activa de un plan, para «Crear ejercicio». */
export interface UnidadActiva { id: string; titulo: string }

/** Los repasos fijados por el regulador (de hoy o vencidos); los intentos a medias, sin fecha, no cuentan. */
const repasosFijados = (lectura: LecturaInicio) => lectura.repasos.filter(r => r.intentoId === null);

/** El mensaje que «Pedir un siguiente paso» manda al tutor en una conversación nueva. */
export const PEDIR_PASO = "¿Qué me propones hacer ahora?";

/** El día consultado, con flechas: no se puede pasar de hoy. */
function SelectorDeDia({ dia, hoy, cambiar }: { dia: string; hoy: string; cambiar(dia: string): void }) {
	const flecha = "anillo-foco grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground disabled:pointer-events-none disabled:opacity-40";
	return (
		<div role="group" aria-label="Día consultado" data-selector-dia="" className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-border pl-4 pr-1.5 text-base">
			<CalendarIcon className="size-4" aria-hidden />
			<span className="ml-2 mr-3 tabular-nums" aria-live="polite" suppressHydrationWarning>{fechaDelSelector(dia)}</span>
			<button type="button" aria-label="Día anterior" className={flecha} onClick={() => cambiar(sumar(dia, -1))}><ChevronLeftIcon className="size-4" aria-hidden /></button>
			<button type="button" aria-label="Día siguiente" className={flecha} disabled={dia >= hoy} onClick={() => cambiar(sumar(dia, 1))}><ChevronRightIcon className="size-4" aria-hidden /></button>
		</div>
	);
}

/** El plan y el ciclo de una unidad, buscada en los elementos de los planes (los activos primero). */
function ubicarUnidad(planes: LecturaPlanes | null, unitId: string): { plan: PlanLeido; ciclo: CicloUnidad } | null {
	const orden = [...(planes?.planes ?? [])].sort((a, b) => Number(b.estado === "activo") - Number(a.estado === "activo"));
	for (const plan of orden) {
		const e = plan.elementos.find(x => x.unidad?.id === unitId);
		if (e?.unidad) return { plan, ciclo: e.unidad.ciclo };
	}
	return null;
}

const CICLO_VACIO: CicloUnidad = { orientar: "vacio", exponer: "vacio", reconstruir: "vacio", mantener: "vacio" };
/** «Exponer y capturar» se dice «Exponer»: el nombre corto cabe en el stepper; el entero va en el título. */
const nombreCorto = (nombre: string) => nombre.split(" ")[0]!;
const nombreDeFase = (id: keyof CicloUnidad) => nombreCorto(GRUPOS.find(g => g.id === id)!.nombre);

/** Las cuatro fases numeradas y unidas por líneas finas. La actual (la que abriría la unidad) lleva el círculo relleno.
 * El número no impone un orden: el ciclo no es lineal (ADR 0002). */
function Stepper({ ciclo, actual }: { ciclo: CicloUnidad; actual: keyof CicloUnidad }) {
	return (
		<ol aria-label="Fases del ciclo de la unidad" data-ciclo="fases" className="mt-5 flex items-center">
			{GRUPOS.map((g, i) => {
				const e = ciclo[g.id];
				const esActual = g.id === actual;
				return (
					<li key={g.id} data-estado={e} data-fase={g.id} aria-current={esActual ? "step" : undefined} title={g.nombre} className={cn("flex items-center", i > 0 && "min-w-0 flex-1")}>
						{i > 0 && <span aria-hidden className="mx-3 h-px min-w-3 flex-1 bg-border" />}
						<span className={cn("inline-flex shrink-0 items-center gap-2.5 rounded-full py-1 text-base", esActual ? "bg-foreground/[0.06] pl-1 pr-4" : "pr-1")}>
							<span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-sm font-medium", esActual ? "bg-foreground text-background" : "border border-foreground/30 bg-background")}>{i + 1}</span>
							<span className={cn(esActual ? "font-medium" : e === "vacio" && "text-muted-foreground")}>{nombreCorto(g.nombre)}</span>
							<span className="sr-only">: {TEXTO_ESTADO[e]}</span>
						</span>
					</li>
				);
			})}
		</ol>
	);
}

/** El menú «…» de «Continuar aprendiendo»: lo demás que se puede hacer ahora. */
function MenuContinuar({ lectura, paso, contexto, ocupado, acciones }: {
	lectura: LecturaInicio; paso: PasoDeUnidad | null; contexto: UnidadDeContexto | null; ocupado: boolean; acciones: AccionesInicio;
}) {
	const demas = paso ? lectura.pasos.filter(p => !(p.unitId === paso.unitId && p.tipo === paso.tipo)) : lectura.pasos;
	const repasos = repasosFijados(lectura);
	const abierto = lectura.abierto;
	const queQuedo = abierto ? [...abierto.abierto, abierto.siguiente].filter(Boolean) : [];
	// El paso de volcado solo se propone a una unidad sin volcado (`pasoDe` en Estudio): es la señal que trae el inicio.
	const volcadoPendiente = paso?.tipo === "volcado" ? paso.unitId : null;
	return (
		<MenuMas etiqueta="Más acciones" disabled={ocupado} variante="contorno" className="size-10 rounded-xl bg-background">
			{demas.length > 0 && <>
				<DropdownMenuLabel className="text-xs text-muted-foreground">Otra cosa</DropdownMenuLabel>
				{demas.map(p => (
					<DropdownMenuItem key={`${p.unitId}-${p.tipo}`} onSelect={() => acciones.paso(p)} className="flex-col items-start gap-0">
						<span className="max-w-full truncate font-medium">{p.accion}</span>
						<span className="max-w-full truncate text-xs text-muted-foreground">{p.titulo}</span>
					</DropdownMenuItem>
				))}
				<DropdownMenuSeparator />
			</>}
			{(repasos.length > 0 || abierto) && <>
				<DropdownMenuLabel className="text-xs text-muted-foreground">Para hoy</DropdownMenuLabel>
				{repasos.map(r => (
					<DropdownMenuItem key={`${r.unitId}-${r.fecha}`} data-ficha="repasar" onSelect={() => acciones.repasar(r)}>
						<RotateCwIcon aria-hidden /><span className="min-w-0 flex-1 truncate">Repasar {r.titulo}</span>
					</DropdownMenuItem>
				))}
				{abierto && (
					<DropdownMenuItem data-ficha="retomar" title={queQuedo.join("\n") || undefined} onSelect={() => acciones.retomar(abierto.chatId)} className="items-start">
						<Undo2Icon aria-hidden />
						<span className="min-w-0 flex-1">
							<span className="block truncate">Retomar «{abierto.titulo}»</span>
							{queQuedo[0] && <span className="block truncate text-xs text-muted-foreground">Quedó abierto: {queQuedo[0]}</span>}
						</span>
					</DropdownMenuItem>
				)}
				<DropdownMenuSeparator />
			</>}
			<DropdownMenuItem data-ficha="contexto" onSelect={() => volcadoPendiente ? acciones.abrirVolcado(volcadoPendiente) : acciones.preguntarTutor(contexto)}>
				<SparklesIcon aria-hidden />Añadir contexto
			</DropdownMenuItem>
		</MenuMas>
	);
}

/** «Continuar aprendiendo»: la única acción primaria. El paso propuesto; sin paso, la continuación del plan; sin plan,
 * crear uno o pedirle un paso al tutor. */
function Continuar({ lectura, planes, plan, sinPlanes, ocupado, acciones, contexto }: {
	lectura: LecturaInicio; planes: LecturaPlanes | null; plan: PlanLeido | null; sinPlanes: boolean; ocupado: boolean; acciones: AccionesInicio; contexto: UnidadDeContexto | null;
}) {
	const [creandoPlan, setCreandoPlan] = useState(false);
	const paso = lectura.paso;
	const continuacion = !paso && plan ? continuacionDelPlan(plan) : null;
	const menu = <MenuContinuar lectura={lectura} paso={paso} contexto={contexto} ocupado={ocupado} acciones={acciones} />;
	const BOTON = "h-9 gap-2.5 rounded-xl px-7 text-base font-medium";

	let titulo: React.ReactNode;
	let linea: React.ReactNode = null;
	let stepper: React.ReactNode = null;
	let boton: React.ReactNode;
	let extra: React.ReactNode = null;
	/** El título de la tarjeta: el título corto de la unidad. El plan sale justo debajo, en «Plan en curso»; aquí solo en
	 * el `title`, para no recortar dos nombres en una línea. */
	const tituloDe = (objetivo: string | null, unidad: string) => (
		<h3 id="inicio-continuar-titulo" title={objetivo ? `${unidad}, de «${objetivo}»` : unidad} className={cn(TITULO_TARJETA, "mt-0.5 truncate text-xl leading-snug")}>
			{partirTitulo(unidad).titulo}
		</h3>
	);

	if (paso) {
		const ubicada = ubicarUnidad(planes, paso.unitId);
		const ciclo = ubicada?.ciclo ?? CICLO_VACIO;
		const fase = pestanaInicial({ paso, ciclo });
		titulo = tituloDe(ubicada?.plan.objetivo ?? null, paso.titulo);
		linea = <p className="mt-1.5 truncate text-base"><span className="font-medium">Fase actual: {nombreDeFase(fase)}.</span> <span className="text-muted-foreground">{paso.accion}</span></p>;
		stepper = <Stepper ciclo={ciclo} actual={fase} />;
		boton = <Button data-ficha="continuar" data-origen="paso" data-destacada="true" title={paso.motivo} onClick={() => acciones.paso(paso)} disabled={ocupado} className={BOTON}><PlayIcon aria-hidden />Continuar</Button>;
	} else if (plan && continuacion) {
		const e = continuacion.elemento;
		const estado = lineaDeEstado(e) ?? TIPO_ELEMENTO[e.tipo].nombre;
		const etiqueta = continuacion.tipo === "abrir" ? "Continuar" : continuacion.tipo === "trabajar" ? "Trabajar este tema" : "Abrir el plan";
		const hacer = () => {
			if (continuacion.tipo === "abrir") acciones.abrirUnidad(continuacion.unidadId);
			else if (continuacion.tipo === "trabajar" && acciones.trabajarTema) acciones.trabajarTema(plan.id, e.id);
			else acciones.navegar?.(rutaPlan(plan.id));
		};
		const ciclo = e.unidad && e.unidad.estado === "activa" ? e.unidad.ciclo : null;
		const fase = ciclo ? pestanaInicial({ paso: null, ciclo }) : null;
		titulo = tituloDe(plan.objetivo, e.titulo);
		linea = <p className="mt-1.5 truncate text-base">{fase && <><span className="font-medium">Fase actual: {nombreDeFase(fase)}.</span> </>}<span className="text-muted-foreground">{estado}</span></p>;
		stepper = ciclo && fase ? <Stepper ciclo={ciclo} actual={fase} /> : null;
		boton = <Button data-ficha="continuar" data-origen="plan" data-destacada="true" onClick={hacer} disabled={ocupado} className={BOTON}><PlayIcon aria-hidden />{etiqueta}</Button>;
	} else {
		titulo = <h3 id="inicio-continuar-titulo" className={cn(TITULO_TARJETA, "mt-0.5 text-xl leading-snug")}>No hay nada propuesto ahora</h3>;
		linea = <p className="mt-1.5 text-base text-muted-foreground">{sinPlanes ? "Crea un plan con tu objetivo y el tutor te propondrá por dónde empezar." : "Pídele al tutor que te proponga qué hacer."}</p>;
		boton = sinPlanes ? (
			<Button data-ficha="crear-plan" aria-expanded={creandoPlan} onClick={() => setCreandoPlan(v => !v)} disabled={ocupado} className={BOTON}><PlusIcon aria-hidden />Crear plan</Button>
		) : (
			<Button data-pedir-paso="" onClick={() => acciones.enviar(PEDIR_PASO, null)} disabled={ocupado} className={BOTON}>Pedir un siguiente paso</Button>
		);
		extra = creandoPlan && sinPlanes ? <NuevoPlan ocupado={ocupado} crear={acciones.crearPlan} /> : null;
	}
	return (
		<section aria-labelledby="inicio-continuar-titulo" data-continuar="" className="rounded-2xl border border-border bg-foreground/[0.03] p-6">
			<div className="flex flex-wrap items-center gap-x-5 gap-y-4">
				<span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-xl border border-border bg-background"><BoxIcon className="size-6" /></span>
				<div className="min-w-0 flex-1 basis-72">
					<p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Continuar aprendiendo</p>
					{titulo}
					{linea}
				</div>
				<div className="flex shrink-0 items-center gap-3">{boton}{menu}</div>
			</div>
			{stepper}
			{extra}
		</section>
	);
}

/** «Acciones rápidas»: cinco botones con contorno. */
function AccionesRapidas({ unidades, contexto, ocupado, acciones }: { unidades: UnidadActiva[]; contexto: UnidadDeContexto | null; ocupado: boolean; acciones: AccionesInicio }) {
	const BOTON = "h-9 gap-2.5 rounded-xl px-4 text-base font-normal";
	const practicable = contexto?.unitId ?? unidades[0]?.id ?? null;
	return (
		<section aria-labelledby="inicio-acciones">
			<h2 id="inicio-acciones" className="font-title text-xl font-semibold leading-tight tracking-tight">Acciones rápidas</h2>
			<div className="mt-4 flex flex-wrap gap-3">
				<Button variant="outline" data-ficha="tutor" className={BOTON} onClick={() => acciones.preguntarTutor(contexto)} disabled={ocupado}><MessageCircleIcon aria-hidden />Preguntar al tutor</Button>
				<Button variant="outline" data-ficha="material" className={BOTON} onClick={acciones.anadirMaterial} disabled={ocupado}><PlusIcon aria-hidden />Añadir material</Button>
				{acciones.abrirNotas && <Button variant="outline" data-ficha="nota" className={BOTON} onClick={acciones.abrirNotas} disabled={ocupado}><NotebookPenIcon aria-hidden />Nueva nota</Button>}
				{practicable && <Button variant="outline" data-ficha="practicar" className={BOTON} onClick={() => acciones.ponerAPrueba(practicable)} disabled={ocupado}><FlaskConicalIcon aria-hidden />Practicar</Button>}
				{unidades.length > 0 && (
					<DropdownMenu>
						<DropdownMenuTrigger asChild disabled={ocupado}>
							<Button variant="outline" data-ficha="prueba" className={BOTON}><TargetIcon aria-hidden />Crear ejercicio</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="start" className="max-h-72 max-w-xs font-prose">
							<DropdownMenuLabel className="text-xs text-muted-foreground">Practicar una unidad</DropdownMenuLabel>
							{unidades.map(u => (
								<DropdownMenuItem key={u.id} onSelect={() => acciones.ponerAPrueba(u.id)}><span className="truncate">{u.titulo}</span></DropdownMenuItem>
							))}
						</DropdownMenuContent>
					</DropdownMenu>
				)}
			</div>
		</section>
	);
}

const FILA_PLAN = "anillo-foco flex w-full min-w-0 items-center gap-4 rounded-lg px-3 py-2.5 text-left text-base hover:bg-foreground/[0.04]";
const PILDORA = "shrink-0 rounded-md px-2.5 py-0.5 text-sm";

/** «Plan en curso»: el primer plan activo con su avance (marcas, no dominio) y los siguientes cinco elementos desde el actual. */
function PlanEnCurso({ plan, acciones }: { plan: PlanLeido; acciones: AccionesInicio }) {
	const { actual, lista } = proximosDelPlan(plan);
	const verPlan = rutaPlan(plan.id);
	const pct = plan.total > 0 ? Math.round((plan.hechos / plan.total) * 100) : 0;
	return (
		<section aria-labelledby="inicio-plan" className={TARJETA}>
			<div className="flex items-start justify-between gap-4">
				<div className="min-w-0">
					<h2 id="inicio-plan" className={TITULO_TARJETA}>Plan en curso</h2>
					<p className="mt-1 truncate text-base text-muted-foreground" title={plan.objetivo}>{plan.objetivo}</p>
				</div>
				<Enlace ruta={verPlan} navegar={acciones.navegar} className="inline-flex shrink-0 items-center gap-1.5 text-base font-medium underline-offset-2 hover:underline">Ver plan<ArrowRightIcon className="size-4" aria-hidden /></Enlace>
			</div>
			<div className="mt-2 flex items-center justify-end gap-3 text-sm text-muted-foreground">
				<span className="tabular-nums">{plan.hechos} de {plan.total}{" · "}{pct}{" "}%</span>
				<BarraProgreso valor={plan.hechos} total={plan.total} etiqueta="Elementos del plan hechos" className="h-2 w-32" />
			</div>
			{lista.length > 0 ? (
				<ul className="mt-3 flex flex-col divide-y divide-border" aria-label="Siguientes elementos del plan">
					{lista.map(e => {
						const esActual = e === actual;
						const Icono = esActual ? PlayIcon : TIPO_ELEMENTO[e.tipo].icono;
						return (
							<li key={e.id} data-estado={esActual ? "en-curso" : e.hecho ? "hecho" : "pendiente"} className={cn(esActual && "rounded-lg bg-foreground/[0.04]")}>
								<Enlace ruta={e.unidad ? `/unidad/${e.unidad.id}` : verPlan} navegar={acciones.navegar} className={FILA_PLAN}>
									<Icono className="size-4 shrink-0" aria-hidden />
									<span className="min-w-0 flex-1 truncate" title={e.titulo}>{e.titulo}</span>
									<span className={cn(PILDORA, esActual ? "bg-foreground/[0.1] font-medium text-foreground" : e.hecho ? "bg-foreground/[0.05] text-foreground" : "bg-foreground/[0.05] text-muted-foreground")}>{esActual ? "En curso" : e.hecho ? "Hecho" : "Pendiente"}</span>
									<ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
								</Enlace>
							</li>
						);
					})}
				</ul>
			) : <p className="mt-3 text-muted-foreground">El plan aún no tiene elementos.</p>}
		</section>
	);
}

const HECHO: Record<HechoAgenda["tipo"], { Icono: React.ComponentType<{ className?: string }>; texto(titulo: string): string }> = {
	intento: { Icono: CircleCheckIcon, texto: t => `Completaste una práctica: ${t}` },
	"cierre-bloque": { Icono: CircleCheckIcon, texto: t => `Cerraste un bloque: ${t}` },
	volcado: { Icono: FileTextIcon, texto: t => `Escribiste tu volcado en ${t}` },
	"fuente-trabajada": { Icono: LinkIcon, texto: t => `Trabajaste una fuente: ${t}` },
	conversacion: { Icono: MessageCircleIcon, texto: t => `Conversaste con el tutor: ${t}` },
};

/** El día de un hecho: «Hoy», «Ayer» o la fecha corta. La app no guarda horas: no se inventan. */
function diaDicho(dia: string, hoy: string): string {
	if (dia === hoy) return "Hoy";
	if (dia === sumar(hoy, -1)) return "Ayer";
	return DIA_MES_CORTO.format(fechaDe(dia)).replace(".", "");
}

/** «Actividad reciente»: lo hecho hasta el día consultado, lo más reciente primero. */
function ActividadReciente({ datos, dia, hoy, error, reintentar, acciones }: {
	datos: DatosAgenda | null; dia: string; hoy: string; error?: string | null; reintentar?(): void; acciones: AccionesInicio;
}) {
	const lista = Object.values(datos?.dias ?? {})
		.filter(d => d.dia <= dia)
		.sort((a, b) => b.dia.localeCompare(a.dia))
		.flatMap(d => [...d.hecho].reverse().map(h => ({ dia: d.dia, h })))
		.slice(0, 5);
	return (
		<section aria-labelledby="inicio-actividad" className={TARJETA}>
			<div className="flex items-center justify-between gap-4">
				<h2 id="inicio-actividad" className={cn(TITULO_TARJETA, "flex items-center gap-2.5")}><ClockIcon className="size-5" aria-hidden />Actividad reciente</h2>
				<Enlace ruta="/progreso#actividad" navegar={acciones.navegar} className="inline-flex shrink-0 items-center gap-1.5 text-base underline-offset-2 hover:underline">Ver toda la actividad<ArrowRightIcon className="size-4" aria-hidden /></Enlace>
			</div>
			{lista.length > 0 ? (
				<ul className="mt-3 flex flex-col divide-y divide-border">
					{lista.map(({ dia: d, h }, i) => {
						const { Icono, texto } = HECHO[h.tipo];
						const ir = h.tipo === "conversacion" ? () => acciones.retomar(h.chatId) : () => acciones.abrirUnidad(h.unitId);
						return (
							<li key={`${d}-${i}`} data-hecho="">
								<button type="button" onClick={ir} className="anillo-foco flex w-full min-w-0 items-center gap-4 rounded-lg px-1 py-2.5 text-left text-base hover:bg-foreground/[0.04]">
									<Icono className="size-4 shrink-0" aria-hidden />
									<span className="min-w-0 flex-1 truncate" title={texto(h.titulo)}>{texto(h.titulo)}</span>
									<span className="shrink-0 text-sm text-muted-foreground">{diaDicho(d, hoy)}</span>
								</button>
							</li>
						);
					})}
				</ul>
			) : error ? (
				<p role="alert" data-error-lectura="" className="mt-3 text-sm text-error">No se pudo leer la agenda. {reintentar && <button type="button" onClick={reintentar} className="anillo-foco rounded-sm underline underline-offset-2">Reintentar</button>}</p>
			) : <p className="mt-3 text-sm text-muted-foreground">{datos ? "Sin actividad registrada hasta este día." : "Leyendo la agenda…"}</p>}
		</section>
	);
}

/** Crear un plan del espacio a mano, como en la Ruta de la vista antigua (ticket 11): solo el objetivo; los elementos
 * se añaden después en su página o los propone el tutor. Se despliega con la ficha «Crear plan». */
function NuevoPlan({ ocupado, crear }: { ocupado: boolean; crear(objetivo: string): void }) {
	const [objetivo, setObjetivo] = useState("");
	const valido = objetivo.trim() !== "";
	return (
		<form
			className="mt-4 flex max-w-xl gap-2"
			data-testid="nuevo-plan"
			onSubmit={(e) => { e.preventDefault(); if (valido && !ocupado) crear(objetivo.trim()); }}
		>
			<input
				aria-label="Objetivo del plan"
				autoFocus
				placeholder="Objetivo del plan: qué quieres poder hacer al final"
				value={objetivo}
				onChange={(e) => setObjetivo(e.target.value)}
				disabled={ocupado}
				className="lh-input h-9 flex-1 rounded-md border border-border bg-background px-3 text-sm text-foreground"
			/>
			<Button type="submit" size="sm" variant="secondary" disabled={ocupado || !valido}>Crear plan</Button>
		</form>
	);
}

export function Inicio({ initialConfigured }: { initialConfigured: boolean }) {
	const router = useRouter();
	const conversacion = useAbrirConversacion(initialConfigured);
	const [espacio, setEspacio] = useState<string | null>(null);
	const [lectura, setLectura] = useState<LecturaInicio | null>(null);
	const [planes, setPlanes] = useState<LecturaPlanes | null>(null);
	const [unidades, setUnidades] = useState<UnidadActiva[]>([]);
	const [sinPlanes, setSinPlanes] = useState(false);
	const [ocupado, setOcupado] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [configurar, setConfigurar] = useState(false);
	const starter = useRef(new SessionStarter());
	const agenda = useDatosAgenda();
	const porDecidir = usePorDecidir();
	const refrescarAgenda = agenda.refrescar;
	const { catalog, configured, zeroKeys } = useModelSetup(initialConfigured);

	/** Solo pinta la lectura más reciente: los avisos de Estudio y las operaciones leen a la vez. */
	const ultima = useRef(0);
	const leer = useCallback(() => {
		const esta = ++ultima.current;
		llamarEstudio<{ areas: { id: string; name: string }[]; activeAreaId: string | null }>("espacios")
			.then(v => { if (esta === ultima.current) setEspacio(v.areas.find(a => a.id === v.activeAreaId)?.name ?? null); })
			.catch(() => { if (esta === ultima.current) setEspacio(null); });
		// Los planes dan el plan en curso, el ciclo, los hitos y las unidades de «Crear ejercicio»; si su lectura falla, esas piezas no se ofrecen.
		llamarEstudio<LecturaPlanes>("planes")
			.then(p => {
				if (esta !== ultima.current) return;
				setPlanes(p);
				setUnidades(unidadesEnOrden(p).filter(u => !u.propuesta && u.enPlan).map(u => ({ id: u.id, titulo: u.titulo })));
				setSinPlanes(p.planes.length === 0);
			})
			.catch(() => { if (esta === ultima.current) { setPlanes(null); setUnidades([]); setSinPlanes(false); } });
		llamarEstudio<LecturaInicio>("inicio")
			.then(l => { if (esta === ultima.current) setLectura(l); })
			.catch((e: unknown) => { if (esta === ultima.current) setError(e instanceof Error ? e.message : "No se pudo leer el inicio."); });
		refrescarAgenda();
	}, [refrescarAgenda]);
	useEffect(leer, [leer]);
	// Cambiar de espacio en la barra lateral, o cualquier cambio en Estudio, avisa por el canal de Estudio.
	useServerEvent("estudio-changed", () => { leer(); });
	useServerResync(leer);

	/** Las mismas guardas que el inicio del núcleo: sin modelos o sin clave no se crea la conversación (quedaría huérfana). */
	const puedeAbrir = (): boolean => {
		if (!configured || zeroKeys) { setConfigurar(true); return false; }
		const strong = catalog?.slots.strong?.model;
		if (selectedModelUnavailable(catalog, strong ? `${strong.provider}:${strong.id}` : undefined)) { openModelPicker(); return false; }
		return true;
	};

	const enviar = async (texto: string, unitId: string | null) => {
		if (!puedeAbrir()) return;
		setOcupado(true);
		setError(null);
		try {
			const cuerpo = unitId ? { title: texto, studyContext: { tipo: "unidad" as const, unitId } } : { title: texto };
			router.push(await starter.current.start(cuerpo, fetch, JSON.stringify(catalog?.slots.strong)));
		} catch (error) {
			setOcupado(false);
			setError(error instanceof ErrorConcesiones ? error.message : OPENING_PROMPT_FAILURE);
		}
	};

	/** «Preguntar al tutor»: una conversación nueva que no envía nada. Con unidad, la de «Estudiar con el tutor» (deja
	 * la plantilla escrita sin enviar); sin ella, una conversación vacía. */
	const preguntarTutor = async (unidad: UnidadDeContexto | null) => {
		if (unidad) { void conversacion.abrir(unidad.titulo, { tipo: "unidad", unitId: unidad.unitId }); return; }
		if (!puedeAbrir()) return;
		setOcupado(true);
		setError(null);
		try {
			const res = await fetch("/api/chats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "Conversación nueva" }) });
			const cuerpo = await res.json().catch(() => null) as { id?: unknown } | null;
			if (!res.ok || typeof cuerpo?.id !== "string" || !/^[A-Za-z0-9_-]+$/.test(cuerpo.id)) throw new Error("No se pudo abrir la conversación.");
			router.push(`/chat/${cuerpo.id}`);
		} catch {
			setOcupado(false);
			setError("No se pudo abrir la conversación.");
		}
	};

	/** Crear un plan: la operación de Estudio y, después, su página para llenarlo. */
	const crearPlan = async (objetivo: string) => {
		setOcupado(true);
		setError(null);
		try {
			const plan = await llamarEstudio<{ id: string }>("crear-plan", { goal: objetivo });
			router.push(rutaPlan(plan.id));
		} catch (e) {
			setError(e instanceof Error ? e.message : "No se pudo crear el plan.");
			leer();
		}
		setOcupado(false);
	};

	/** Trabajar un tema del plan sin unidad: la misma operación que la página del plan; abre la unidad que sale. */
	const trabajarTema = async (planId: string, elementoId: string) => {
		setOcupado(true);
		setError(null);
		try {
			const unidad = await llamarEstudio<{ id: string }>("trabajar-tema", { planId, elementoId });
			router.push(`/unidad/${unidad.id}`);
		} catch (e) {
			setError(e instanceof Error ? e.message : "No se pudo preparar el tema.");
			leer();
		}
		setOcupado(false);
	};

	/** Marcar un hito como hecho: la misma operación que la página del plan, con la revisión que se leyó. */
	const marcarHito = async (planId: string, elementoId: string) => {
		const plan = planes?.planes.find(p => p.id === planId);
		if (!plan) return;
		setError(null);
		try {
			await cambiarPlan(plan, { op: "edit", elementoId, hecho: true });
		} catch (e) {
			setError(e instanceof Error ? e.message : "No se pudo marcar el hito.");
		}
		leer();
	};

	return (
		<>
			<InicioEstudio
				espacio={espacio}
				lectura={lectura}
				unidades={unidades}
				sinModelos={!configured || zeroKeys}
				sinPlanes={sinPlanes}
				planes={planes}
				agenda={agenda}
				ocupado={ocupado || conversacion.abriendo}
				error={error ?? conversacion.error}
				porDecidir={{ total: porDecidir.total, abrir: porDecidir.abrir, lectura: porDecidir.lectura }}
				acciones={{
					enviar: (t, u) => void enviar(t, u),
					preguntarTutor: (u) => void preguntarTutor(u),
					paso: (p) => {
						const destino = destinoDelPaso(p, p.unitId, "inicio");
						if (destino.tipo === "tutor") void conversacion.abrir(p.titulo, { tipo: "unidad", unitId: p.unitId });
						else router.push(destino.ruta);
					},
					repasar: (r) => router.push(r.intentoId ? rutaIntento(r.intentoId, { volver: "/" }) : rutaPracticar(r.unitId, { volver: "/" })),
					retomar: (chatId) => router.push(`/chat/${chatId}`),
					abrirUnidad: (id) => router.push(`/unidad/${id}`),
					crearPlan: (objetivo) => void crearPlan(objetivo),
					ponerAPrueba: (unitId) => router.push(rutaPracticar(unitId, { volver: "/" })),
					anadirMaterial: () => router.push(`${RUTA_BIBLIOTECA}#${ANCLA_SUBIR}`),
					abrirVolcado: (unitId) => router.push(rutaVolcado(unitId)),
					abrirNotas: () => router.push(RUTA_CUADERNOS),
					navegar: (ruta) => router.push(ruta),
					trabajarTema: (planId, elementoId) => void trabajarTema(planId, elementoId),
					marcarHito: (planId, elementoId) => void marcarHito(planId, elementoId),
					configurarModelos: () => setConfigurar(true),
				}}
			/>
			{porDecidir.panel}
			<SetupDialog open={configurar} onClose={() => setConfigurar(false)} onDone={() => setConfigurar(false)} />
			{conversacion.dialogo}
		</>
	);
}
