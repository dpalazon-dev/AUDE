"use client";

/**
 * El inicio del armazón de estudio: responde a «¿qué debo hacer ahora?». Es el centro de operaciones del día, no un
 * panel de análisis (ese está en /progreso).
 *
 * Columna principal: la pregunta «¿Qué quieres aprender hoy?», «Continuar aprendiendo» (la única acción primaria: el
 * paso que propone Estudio según la fase del ciclo de la unidad o, sin paso, la continuación del plan; su menú «…»
 * guarda los repasos de hoy, la conversación por retomar y «Añadir contexto») y hasta tres sugerencias de trabajo.
 * Sin «Acciones rápidas», «Plan en curso», «Actividad reciente» ni día navegable (poda del 16-dic-2026: cada hecho en un
 * solo sitio). A la derecha, tarjetas de seguimiento (`inicio-seguimiento.tsx`); bajo 1280 px van debajo.
 * Sin grafo, sin cadenas, sin coste, sin importación de notas y sin el conmutador entre enseñar y practicar (ADR 0005).
 *
 * `InicioEstudio` es pura; `Inicio` la conecta con Estudio, con la configuración de modelos y con la creación de
 * conversaciones del núcleo.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
	BoxIcon, MessageCircleIcon, NotebookPenIcon, PlayIcon, PlusIcon, RotateCwIcon, SparklesIcon, Undo2Icon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { SetupDialog } from "@/components/setup-dialog";
import { openModelPicker, selectedModelUnavailable, useModelSetup } from "@/components/setup-cta";
import { OPENING_PROMPT_FAILURE } from "@/components/opening-prompt";
import { SessionStarter } from "@/components/start-session";
import { ErrorConcesiones } from "@/components/concesiones-cliente";
import { useServerEvent, useServerResync } from "@/components/server-events";
import { cambiarPlan, llamarEstudio } from "./llamar";
import { useAbrirConversacion } from "./abrir-conversacion";
import { empezarTema } from "./empezar-tema";
import { PREGUNTA_VACIA } from "./sugerencias-vacia";
import { rutaIntento, rutaPracticar } from "./intento";
import { usePorDecidir } from "./por-decidir";
import { isoLocal } from "./agenda";
import { RUTA_CUADERNOS } from "./cuadernos";
import { destinoDelPaso, rutaVolcado } from "./paso";
import { ANCLA_SUBIR, RUTA_BIBLIOTECA } from "./documentos";
import type { CicloUnidad, LecturaInicio, LecturaPlanes, LecturaPorDecidir, PasoDeUnidad, PlanLeido } from "./tipos";
import { continuacionDelPlan, lineaDeEstado, rutaPlan, TIPO_ELEMENTO } from "./plan";
import { GRUPOS, TEXTO_ESTADO } from "./ciclo";
import { BandaSuperior, MenuMas } from "./marco";
import { partirTitulo, pestanaInicial } from "./unidad";
import { PanelSeguimiento, planEnCurso, TITULO_TARJETA } from "./inicio-seguimiento";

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
	/** «Empezar» un tema del plan sin unidad: la misma acción que la fila del plan (crea la unidad y abre su conversación). Sin ella, lleva al plan. */
	trabajarTema?(planId: string, elementoId: string): void;
	/** Marca un hito del plan como hecho (la operación «cambiar-plan»). Sin ella, las casillas son de solo lectura. */
	marcarHito?(planId: string, elementoId: string): void;
	/** Abre «Configura tus modelos». Sin esta acción no se ofrece el aviso de modelos. */
	configurarModelos?(): void;
}

export function InicioEstudio({ lectura, sinModelos = false, sinPlanes = false, planes = null, ahora = new Date(), ocupado, error, acciones, porDecidir }: {
	/** Nombre del espacio activo; null con «Todos». Lo reciben todas las vistas del armazón; el inicio no lo pinta. */
	espacio?: string | null;
	/** null mientras se lee. */
	lectura: LecturaInicio | null;
	/** Faltan modelos o claves: el inicio ofrece configurarlos, porque sin ellos el tutor no puede responder. */
	sinModelos?: boolean;
	/** El espacio activo no tiene ningún plan vivo: el inicio ofrece crear uno. */
	sinPlanes?: boolean;
	/** La lectura `planes`; null mientras se lee. De ella salen el plan en curso, el ciclo y los hitos. */
	planes?: LecturaPlanes | null;
	/** El momento «de ahora», para los hitos y repasos próximos; por defecto, el reloj. */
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

	const hoy = isoLocal(ahora);
	const sugerencias = sugerenciasDeInicio(lectura, contexto, acciones);

	return (
		<div className="relative flex h-dvh flex-col font-prose">
			<BandaSuperior />
			<main className="min-w-0 flex-1 overflow-y-auto px-6 pb-16 pt-4 sm:px-10">
				<div className="mx-auto grid max-w-[1320px] gap-8 xl:gap-10 xl:has-[aside_section]:grid-cols-[minmax(0,1fr)_360px]">
					<div className="flex min-w-0 flex-col gap-8">
						<header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
							<h1 className="font-title titulo-pagina min-w-0 font-semibold leading-tight tracking-tight">{PREGUNTA_VACIA}</h1>
						</header>
						{error && <p role="alert" className="-mt-4 text-sm text-destructive">{error}</p>}
						{sinModelos && acciones.configurarModelos && (
							<section aria-label="Modelos" className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-border bg-foreground/[0.03] px-6 py-4">
								<p className="min-w-0 flex-1 basis-64 text-base text-muted-foreground">El tutor necesita un modelo de IA para responderte.</p>
								<Button variant="outline" data-ficha="modelos" data-tutorial="configurar-modelos" className="h-9 rounded-xl px-5 text-base font-normal" onClick={acciones.configurarModelos}>Configura tus modelos</Button>
							</section>
						)}

						{lectura && <Continuar lectura={lectura} planes={planes} plan={plan} sinPlanes={sinPlanes} ocupado={ocupado} acciones={acciones} contexto={contexto} />}
						<Sugerencias sugerencias={sugerencias} ocupado={ocupado} />
					</div>
					<PanelSeguimiento
						lectura={lectura}
						planes={planes}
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

/** Los repasos fijados por el regulador (de hoy o vencidos); los intentos a medias, sin fecha, no cuentan. */
const repasosFijados = (lectura: LecturaInicio) => lectura.repasos.filter(r => r.intentoId === null);

/** El mensaje que «Pedir un siguiente paso» manda al tutor en una conversación nueva. */
export const PEDIR_PASO = "¿Qué me propones hacer ahora?";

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
		<ol aria-label="Fases del ciclo de la unidad" data-ciclo="fases" className="mt-5 flex flex-wrap items-center gap-y-2">
			{GRUPOS.map((g, i) => {
				const e = ciclo[g.id];
				const esActual = g.id === actual;
				return (
					<li key={g.id} data-estado={e} data-fase={g.id} aria-current={esActual ? "step" : undefined} title={g.nombre} className={cn("flex items-center", i > 0 && "grow")}>
						{i > 0 && <span aria-hidden className="mx-1.5 h-px min-w-2 flex-1 bg-border" />}
						<span className={cn("inline-flex shrink-0 items-center gap-2 rounded-full py-1 text-base", esActual && "bg-foreground/[0.06] pl-1 pr-3")}>
							<span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-sm", esActual ? "bg-foreground text-background" : "border border-foreground/30 bg-background")}>{i + 1}</span>
							<span className={cn(esActual ? "font-semibold" : e === "vacio" && "text-muted-foreground")}>{nombreCorto(g.nombre)}</span>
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
						<span className="max-w-full truncate font-semibold">{p.accion}</span>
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
	const BOTON = "h-9 gap-2.5 rounded-xl px-7 text-base";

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
		linea = <p className="mt-1.5 truncate text-base"><span className="font-semibold">Fase actual: {nombreDeFase(fase)}.</span> <span className="text-muted-foreground">{paso.accion}</span></p>;
		stepper = <Stepper ciclo={ciclo} actual={fase} />;
		boton = <Button data-ficha="continuar" data-origen="paso" data-destacada="true" title={paso.motivo} onClick={() => acciones.paso(paso)} disabled={ocupado} className={BOTON}><PlayIcon aria-hidden />Continuar</Button>;
	} else if (plan && continuacion) {
		const e = continuacion.elemento;
		const estado = lineaDeEstado(e) ?? TIPO_ELEMENTO[e.tipo].nombre;
		const etiqueta = continuacion.tipo === "abrir" ? "Continuar" : continuacion.tipo === "trabajar" ? "Empezar" : "Abrir el plan";
		const hacer = () => {
			if (continuacion.tipo === "abrir") acciones.abrirUnidad(continuacion.unidadId);
			else if (continuacion.tipo === "trabajar" && acciones.trabajarTema) acciones.trabajarTema(plan.id, e.id);
			else acciones.navegar?.(rutaPlan(plan.id));
		};
		const ciclo = e.unidad && e.unidad.estado === "activa" ? e.unidad.ciclo : null;
		const fase = ciclo ? pestanaInicial({ paso: null, ciclo }) : null;
		titulo = tituloDe(plan.objetivo, e.titulo);
		linea = <p className="mt-1.5 truncate text-base">{fase && <><span className="font-semibold">Fase actual: {nombreDeFase(fase)}.</span> </>}<span className="text-muted-foreground">{estado}</span></p>;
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
					<p className="cuerpo-ui-fuerte text-foreground">Continuar aprendiendo</p>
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

const SUGERENCIA = "anillo-foco flex w-full min-w-0 items-center gap-3 rounded-lg px-3 py-2.5 text-left text-base text-foreground hover:bg-foreground/[0.04] disabled:pointer-events-none disabled:opacity-50 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground";

export interface SugerenciaDeInicio {
	id: "repasar" | "tutor" | "material" | "nota";
	texto: string;
	icono: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
	hacer(): void;
}

/** Hasta tres sugerencias de trabajo bajo la pregunta, como las de la conversación vacía: repasar lo que vence hoy (si hay),
 * preguntar una duda, añadir material y escribir una nota. Son lo que antes eran las «Acciones rápidas», reducido a lo que
 * lleva a producir algo; «Practicar» y «Crear ejercicio» viven en la unidad y en Ctrl+K. */
export function sugerenciasDeInicio(lectura: LecturaInicio | null, contexto: UnidadDeContexto | null, acciones: AccionesInicio): SugerenciaDeInicio[] {
	const repaso = lectura ? repasosFijados(lectura)[0] : undefined;
	const todas: SugerenciaDeInicio[] = [
		...(repaso ? [{ id: "repasar" as const, texto: `Repasar «${partirTitulo(repaso.titulo).titulo}»`, icono: RotateCwIcon, hacer: () => acciones.repasar(repaso) }] : []),
		{ id: "tutor", texto: "Preguntar una duda", icono: MessageCircleIcon, hacer: () => acciones.preguntarTutor(contexto) },
		{ id: "material", texto: "Añadir un material para estudiar", icono: PlusIcon, hacer: acciones.anadirMaterial },
		...(acciones.abrirNotas ? [{ id: "nota" as const, texto: "Escribir una nota", icono: NotebookPenIcon, hacer: acciones.abrirNotas }] : []),
	];
	return todas.slice(0, 3);
}

/** Las sugerencias, en filas de texto con icono (no fichas). */
function Sugerencias({ sugerencias, ocupado }: { sugerencias: SugerenciaDeInicio[]; ocupado: boolean }) {
	return (
		<ul aria-label="Sugerencias" data-sugerencias="" className="-mt-2 flex flex-col">
			{sugerencias.map(s => (
				<li key={s.id}>
					<button type="button" data-sugerencia={s.id} className={SUGERENCIA} disabled={ocupado} onClick={s.hacer}>
						<s.icono aria-hidden />{s.texto}
					</button>
				</li>
			))}
		</ul>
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
	const [sinPlanes, setSinPlanes] = useState(false);
	const [ocupado, setOcupado] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [configurar, setConfigurar] = useState(false);
	const starter = useRef(new SessionStarter());
	const porDecidir = usePorDecidir();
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
				setSinPlanes(p.planes.length === 0);
			})
			.catch(() => { if (esta === ultima.current) { setPlanes(null); setSinPlanes(false); } });
		llamarEstudio<LecturaInicio>("inicio")
			.then(l => { if (esta === ultima.current) setLectura(l); })
			.catch((e: unknown) => { if (esta === ultima.current) setError(e instanceof Error ? e.message : "No se pudo leer el inicio."); });
	}, []);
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

	/** «Empezar» un tema del plan sin unidad: la misma acción que la fila del plan (`empezar-tema.ts`). */
	const trabajarTema = async (planId: string, elementoId: string) => {
		setOcupado(true);
		setError(null);
		try {
			await empezarTema(conversacion, planId, elementoId);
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
				sinModelos={!configured || zeroKeys}
				sinPlanes={sinPlanes}
				planes={planes}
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
			<SetupDialog open={configurar} onClose={() => setConfigurar(false)} onDone={() => setConfigurar(false)} />
			{conversacion.dialogo}
		</>
	);
}
