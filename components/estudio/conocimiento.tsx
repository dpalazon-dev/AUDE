"use client";

/**
 * Conocimiento: el grafo de lo que hay en la base KBOL (lectura `kb-grafo`). Muestra qué está capturado, qué se ha
 * producido y qué sale consolidado del regulador; describe la evidencia y nunca dice que algo se sepa.
 *
 * - Cada nodo es un hecho, una síntesis, una pregunta o una entidad. El relleno del disco dice el peldaño de evidencia:
 *   contorno es capturado, relleno suave es producido y relleno completo es consolidado.
 * - Las áreas son regiones anidadas. Con contorno discontinuo, las que tienen evidencia que solo existe por unidad.
 * - El texto aparece por niveles de zoom (`textBands`): primero las áreas de arriba, luego las más profundas, después los
 *   títulos y, ya de cerca, el texto de cada nodo.
 *
 * `ConocimientoEstudio` es pura (pinta una lectura); `Conocimiento` la conecta con Estudio.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { XIcon } from "lucide-react";
import { incrementalLayout, DEFAULT_RENDER_SETTINGS, type Position } from "@/src/core";
import { useAppearance } from "@/components/settings/appearance";
import { useServerEvent, useServerResync } from "@/components/server-events";
import {
	CLUSTER_LIGHTNESS, GraphCanvasRenderer, type CanvasCluster, type CanvasColors, type CanvasData, type NodeMark,
} from "@/components/graph-canvas";
import { llamarEstudio } from "./llamar";
import { BandaSuperior, CabeceraPagina, Vacio } from "./marco";
import { rutaCuaderno } from "./cuadernos";
import { rutaLector } from "./documentos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirmar } from "@/components/use-confirmar";
import type { AreaLectura, DependientesRetirada, DetalleNodo, EtapaUnidad, LecturaGrafo, LecturaPlanes, NodoGrafo, Peldano, PruebaGrafo, RegistroEditable, TipoNodoGrafo } from "./tipos";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const MARCA: Record<Peldano, NodeMark> = { capturado: "outline", producido: "light", consolidado: "solid" };
/** `pista` es lo que dice la leyenda; `evidencia`, lo que dice el panel de un nodo con ese peldaño. */
const PELDANOS: { id: Peldano; titulo: string; pista: string; evidencia: string }[] = [
	{ id: "capturado", titulo: "Capturado", pista: "Está en la base, sin ningún intento que lo respalde.", evidencia: "Sin demostrar todavía" },
	{ id: "producido", titulo: "Producido", pista: "Lo has producido tú en algún intento.", evidencia: "Falta repetirlo sin pistas pasados al menos dos días" },
	{ id: "consolidado", titulo: "Consolidado", pista: "Dos éxitos sin pistas separados al menos dos días.", evidencia: "Dos éxitos sin pistas separados al menos dos días" },
];
const TIPO: Record<TipoNodoGrafo, string> = { hecho: "Hecho", sintesis: "Síntesis", pregunta: "Pregunta", entidad: "Entidad" };

const TIPO_DETALLE: Record<TipoNodoGrafo, string> = { hecho: "hecho", sintesis: "síntesis", pregunta: "pregunta", entidad: "entidad" };

/** El texto de cerca cabe en unas dos líneas de 170 px a 11 px. */
const MAX_DETALLE = 110;

/** El detalle de un nodo: su tipo en minúscula, un salto de línea y el texto recortado a unas dos líneas. */
export function detalleDe(n: Pick<NodoGrafo, "tipo" | "texto">): string {
	const texto = n.texto.replace(/\s+/g, " ").trim();
	let corto = texto;
	if (texto.length > MAX_DETALLE) {
		const corte = texto.slice(0, MAX_DETALLE);
		corto = `${corte.slice(0, Math.max(corte.lastIndexOf(" "), MAX_DETALLE / 2)).trimEnd()}…`;
	}
	return `${TIPO_DETALLE[n.tipo]}\n${corto}`;
}

/** Cómo describe la vista la etapa de una unidad: es evidencia de su práctica, no un juicio sobre ella. */
export function textoEtapa(e: Pick<EtapaUnidad, "kind" | "days">): string {
	switch (e.kind) {
		case "nueva": return "Sin practicar";
		case "practicada": return "Solo práctica en sesión";
		case "reaprendiendo": return "Reaprendiendo";
		case "intervalo": return e.days === null ? "Recuperada" : `Recuperada, intervalo de ${e.days} ${e.days === 1 ? "día" : "días"}`;
		case "mantenimiento": return "Mantenimiento por uso";
		case "fuera": return "Sin repaso";
	}
}

/** Todas las áreas por id, con las anidadas. */
function areasPorId(areas: AreaLectura[]): Map<string, AreaLectura> {
	return new Map(areas.flatMap(a => [[a.id, a] as const, ...areasPorId(a.hijas)]));
}

/** Las áreas anidadas, en una lista con su nivel de anidamiento. */
function aplanar(areas: AreaLectura[], nivel = 0): CanvasCluster[] {
	return areas.flatMap(a => [
		{ id: a.id, label: a.nombre, members: a.miembros, depth: nivel, dashed: a.unidades.some(u => u.pruebasSinRegistro > 0) },
		...aplanar(a.hijas, nivel + 1),
	]);
}

/**
 * Los datos del lienzo para una lectura. Pura: las posiciones y los colores vienen de fuera. Un nodo sin posición va al
 * origen; una arista cuyo extremo no es un nodo (una fuente, una persona) no se dibuja.
 */
export function aCanvas(lectura: LecturaGrafo, posiciones: Map<string, Position>, colores: CanvasColors, fuente: string): CanvasData {
	const ids = new Set(lectura.nodos.map(n => n.id));
	return {
		nodes: lectura.nodos.map(n => ({
			id: n.id, x: posiciones.get(n.id)?.x ?? 0, y: posiciones.get(n.id)?.y ?? 0,
			label: n.titulo, detail: detalleDe(n), mark: MARCA[n.peldano],
		})),
		edges: lectura.aristas.filter(a => ids.has(a.desde) && ids.has(a.hacia)).map(a => ({ from: a.desde, to: a.hacia })),
		clusters: aplanar(lectura.areas),
		colors: colores,
		fontFamily: fuente,
	};
}

/** Cuántos niveles de anidamiento tienen las áreas (0 si no hay). */
function niveles(areas: AreaLectura[]): number {
	return areas.length === 0 ? 0 : 1 + Math.max(...areas.map(a => niveles(a.hijas)));
}

/**
 * Las bandas de zoom por defecto, como ratios de cámara descendentes (1 es el encuadre completo, menos es más cerca):
 * una por nivel de área, repartidas de forma geométrica entre el encuadre (1) y los títulos (0,5); después los títulos
 * de nodo a 0,5, la misma marca con que el lienzo ya los mostraba, y el texto del nodo a 0,2. La banda del nivel 0 se ve
 * siempre. Con `profundidades` en 0 solo quedan título y texto.
 */
export function textBandsPorDefecto(profundidades: number): number[] {
	const areas = Array.from({ length: profundidades }, (_, i) => Math.round(0.5 ** (i / profundidades) * 1000) / 1000);
	return [...areas, 0.5, 0.2];
}

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Un nodo coincide con la búsqueda si su título o su texto la contienen, sin distinguir mayúsculas ni acentos. */
export function coincide(n: Pick<NodoGrafo, "titulo" | "texto">, consulta: string): boolean {
	const q = sinAcentos(consulta.trim());
	return !q || sinAcentos(n.titulo).includes(q) || sinAcentos(n.texto).includes(q);
}

/** El filtro que trae la URL: los registros de una unidad, de un cuaderno o de las unidades de un plan. */
export type Entrada =
	| { tipo: "unidades"; unidades: string[]; origen: "unidad" | "plan" }
	| { tipo: "cuaderno"; cuadernoId: string };
export interface Parametros { unidad?: string; cuaderno?: string; plan?: string; evidencia?: string }

/** El filtro de entrada de unos parámetros de URL; el de plan necesita la lectura de planes. Gana el más concreto. */
export function entradaDe(p: Parametros, planes: LecturaPlanes | null): Entrada | null {
	if (p.cuaderno) return { tipo: "cuaderno", cuadernoId: p.cuaderno };
	if (p.unidad) return { tipo: "unidades", unidades: [p.unidad], origen: "unidad" };
	const plan = p.plan ? planes?.planes.find(x => x.id === p.plan) : undefined;
	if (!plan) return null;
	return { tipo: "unidades", unidades: plan.elementos.flatMap(e => (e.unidad ? [e.unidad.id] : [])), origen: "plan" };
}

/** Los nodos que pasan la búsqueda, el peldaño y el filtro de entrada; null si no se filtra nada. */
export function filtrarNodos(
	nodos: readonly NodoGrafo[], f: { consulta: string; peldano: Peldano | "todos"; entrada: Entrada | null },
): ReadonlySet<string> | null {
	if (f.consulta.trim() === "" && f.peldano === "todos" && !f.entrada) return null;
	const { entrada } = f;
	const unidades = entrada?.tipo === "unidades" ? new Set(entrada.unidades) : null;
	const deEntrada = (n: NodoGrafo) => !entrada || (entrada.tipo === "cuaderno" ? n.cuadernoId === entrada.cuadernoId : n.unidades.some(u => unidades!.has(u)));
	return new Set(nodos.filter(n => deEntrada(n) && coincide(n, f.consulta) && (f.peldano === "todos" || n.peldano === f.peldano)).map(n => n.id));
}

const TEXTO_ENTRADA = { unidad: "Solo los registros de esta unidad", plan: "Solo los registros de las unidades de este plan", cuaderno: "Solo los registros nacidos en este cuaderno" };

function tokenHex(variable: string): string {
	const valor = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
	if (!valor) return "#888888";
	const c = document.createElement("canvas");
	c.width = c.height = 1;
	const ctx = c.getContext("2d");
	if (!ctx) return "#888888";
	ctx.fillStyle = valor;
	ctx.fillRect(0, 0, 1, 1);
	const { data } = ctx.getImageData(0, 0, 1, 1);
	return `#${[data[0]!, data[1]!, data[2]!].map(v => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Las áreas del fondo de la jerarquía: son las que agrupan los nodos al calcular las posiciones. */
function hojas(areas: AreaLectura[]): AreaLectura[] {
	return areas.flatMap(a => (a.hijas.length === 0 ? [a] : hojas(a.hijas)));
}

/** La disposición de una lectura partiendo de las posiciones previas: conserva las de los nodos que ya estaban. */
export function disponer(lectura: LecturaGrafo, previas: ReadonlyMap<string, Position>): Map<string, Position> {
	if (lectura.nodos.length === 0) return new Map();
	const ids = new Set(lectura.nodos.map(n => n.id));
	const aristas = lectura.aristas.filter(a => ids.has(a.desde) && ids.has(a.hacia)).map(a => ({ from: a.desde, to: a.hacia }));
	return incrementalLayout(lectura.nodos, aristas, previas, { clusters: hojas(lectura.areas).map(a => ({ members: a.miembros })) });
}

type Abierto = { tipo: "nodo"; nodo: NodoGrafo } | { tipo: "area"; area: AreaLectura };
const CAMPO = "lh-input h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground";

export function ConocimientoEstudio({ lectura, error, entrada: entradaInicial = null, evidencia, leerDetalle, navegar }: {
	lectura: LecturaGrafo | null;
	error?: string | null;
	/** El filtro con que se abre la vista (`?unidad=`, `?cuaderno=`, `?plan=`); se puede quitar. */
	entrada?: Entrada | null;
	/** El peldaño con que se abre el filtro de evidencia (`?evidencia=`). */
	evidencia?: Peldano;
	leerDetalle: (id: string) => Promise<DetalleNodo | null>;
	navegar: (ruta: string) => void;
}) {
	const { resolvedMode, colors } = useAppearance();
	const lienzo = useRef<HTMLCanvasElement>(null);
	const renderer = useRef<GraphCanvasRenderer | null>(null);
	const nodos = useRef<Map<string, NodoGrafo>>(new Map());
	const areas = useRef<Map<string, AreaLectura>>(new Map());
	const encuadrado = useRef(false);
	const [consulta, setConsulta] = useState("");
	const [peldano, setPeldano] = useState<Peldano | "todos">(evidencia ?? "todos");
	const [entrada, setEntrada] = useState<Entrada | null>(entradaInicial);
	const [abierto, setAbierto] = useState<Abierto | null>(null);
	const [detalle, setDetalle] = useState<DetalleNodo | null | "cargando">("cargando");
	const [sinCoincidencias, setSinCoincidencias] = useState(false);
	const vacio = lectura !== null && lectura.nodos.length === 0;
	const hayLienzo = lectura !== null && !vacio;

	// Las posiciones salen del mismo motor que usa el resto de grafos, con las áreas del fondo como atracción. Cada
	// lectura nueva parte de las posiciones anteriores: los nodos que ya estaban no se mueven y solo se colocan los nuevos.
	const anteriores = useRef<ReadonlyMap<string, Position>>(new Map());
	const posiciones = useMemo(() => {
		if (!lectura) return new Map<string, Position>();
		const nuevas = disponer(lectura, anteriores.current);
		anteriores.current = nuevas;
		return nuevas;
	}, [lectura]);

	const ajustes = useMemo(() => ({ ...DEFAULT_RENDER_SETTINGS, textBands: textBandsPorDefecto(niveles(lectura?.areas ?? [])) }), [lectura]);

	useEffect(() => {
		nodos.current = new Map((lectura?.nodos ?? []).map(n => [n.id, n]));
		areas.current = areasPorId(lectura?.areas ?? []);
	}, [lectura]);

	useEffect(() => {
		const canvas = lienzo.current;
		if (!hayLienzo || !canvas) return;
		const r = new GraphCanvasRenderer(canvas, {
			onSelect: id => {
				const nodo = nodos.current.get(id);
				if (nodo) setAbierto({ tipo: "nodo", nodo });
			},
			onRegionSelect: id => {
				const area = areas.current.get(id);
				if (area) setAbierto({ tipo: "area", area });
			},
			onContext: () => {},
			onStageClick: () => setAbierto(null),
			onCameraMove: () => setAbierto(null),
			onCommit: () => {},
		});
		renderer.current = r;
		encuadrado.current = false;
		return () => { renderer.current = null; r.destroy(); };
	}, [hayLienzo]);

	useEffect(() => {
		if (!lectura || !renderer.current) return;
		renderer.current.setData(aCanvas(lectura, posiciones, {
			node: tokenHex("--primary"),
			edge: tokenHex("--muted-foreground"),
			label: tokenHex("--muted-foreground"),
			hoverText: tokenHex("--foreground"),
			clusterLightness: CLUSTER_LIGHTNESS[resolvedMode],
		}, getComputedStyle(document.body).fontFamily));
		// Primer encuadre: con los nodos ya colocados y el lienzo con su tamaño real (tras el primer pintado).
		if (!encuadrado.current) {
			encuadrado.current = true;
			const r = renderer.current;
			requestAnimationFrame(() => requestAnimationFrame(() => { if (renderer.current === r) r.fit(); }));
		}
	}, [lectura, posiciones, resolvedMode, colors, hayLienzo]);

	useEffect(() => { renderer.current?.setSettings(ajustes); }, [ajustes, hayLienzo]);

	useEffect(() => {
		if (!lectura) return;
		const visibles = filtrarNodos(lectura.nodos, { consulta, peldano, entrada });
		renderer.current?.setVisible(visibles);
		setSinCoincidencias(visibles !== null && visibles.size === 0);
		setAbierto(s => (s?.tipo === "nodo" && visibles && !visibles.has(s.nodo.id) ? null : s));
	}, [lectura, consulta, peldano, entrada, hayLienzo]);

	// Al abrir con un filtro, al cambiarlo o al quitarlo, la cámara se centra en los nodos que quedan (peldaño y filtro de
	// entrada). Con la búsqueda no, y tampoco con cada refresco de datos: el encuadre del usuario manda.
	const lecturaActual = useRef(lectura);
	lecturaActual.current = lectura;
	useEffect(() => {
		if (!hayLienzo) return;
		const visibles = filtrarNodos(lecturaActual.current?.nodos ?? [], { consulta: "", peldano, entrada });
		const r = renderer.current;
		requestAnimationFrame(() => requestAnimationFrame(() => {
			if (renderer.current === r) r?.fit(visibles && visibles.size > 0 ? visibles : undefined);
		}));
	}, [entrada, peldano, hayLienzo]);

	// El detalle del nodo abierto se lee al abrirlo y se relee cuando cambian los datos, sin volver a «Cargando…»; si
	// llega tarde para otro nodo, se descarta.
	const idAbierto = abierto?.tipo === "nodo" ? abierto.nodo.id : null;
	const ultimoLeido = useRef<string | null>(null);
	useEffect(() => {
		if (!idAbierto) { ultimoLeido.current = null; return; }
		let vigente = true;
		if (ultimoLeido.current !== idAbierto) { ultimoLeido.current = idAbierto; setDetalle("cargando"); }
		leerDetalle(idAbierto).then(d => { if (vigente) setDetalle(d); }, () => { if (vigente) setDetalle(null); });
		return () => { vigente = false; };
	}, [idAbierto, leerDetalle, lectura]);

	return (
		<div className="relative flex h-dvh flex-col font-prose">
			<BandaSuperior />
			<div className="px-6 pb-4">
				<CabeceraPagina
					titulo="Conocimiento"
					descripcion="Lo que hay en tu base y la evidencia que lo respalda. Acércate para leer los títulos y el texto de cada nodo."
					acciones={hayLienzo && (
						<>
							<input
								type="search" aria-label="Buscar" placeholder="Buscar" value={consulta} onChange={e => setConsulta(e.target.value)}
								className={`${CAMPO} w-48`}
							/>
							{entrada && (
								<span className="flex h-8 items-center gap-1 rounded-md bg-muted px-2 text-sm" data-testid="filtro-entrada">
									{TEXTO_ENTRADA[entrada.tipo === "cuaderno" ? "cuaderno" : entrada.origen]}
									<button type="button" aria-label="Quitar el filtro" onClick={() => setEntrada(null)} className="anillo-foco rounded-sm p-0.5 text-muted-foreground hover:text-foreground">
										<XIcon aria-hidden="true" className="size-4" />
									</button>
								</span>
							)}
							<Select value={peldano} onValueChange={v => setPeldano(v as Peldano | "todos")}>
								<SelectTrigger size="sm" aria-label="Evidencia" className="w-auto min-w-44"><SelectValue /></SelectTrigger>
								<SelectContent>
									<SelectItem value="todos">Toda la evidencia</SelectItem>
									{PELDANOS.map(p => <SelectItem key={p.id} value={p.id}>{p.titulo}</SelectItem>)}
								</SelectContent>
							</Select>
						</>
					)}
				/>
			</div>
			{error && <p className="px-6 pb-3 text-sm text-destructive" role="alert">{error}</p>}
			{lectura === null && !error && <p className="px-6 text-sm text-muted-foreground" role="status">Cargando…</p>}
			{vacio && <div className="px-6" data-tutorial="conocimiento-vacio"><Vacio>Aún no hay conocimiento en tu base. Cuando captures hechos, síntesis, preguntas o entidades, aparecerán aquí.</Vacio></div>}
			{hayLienzo && (
				<div className="relative min-h-0 flex-1 border-t border-border" data-tutorial="grafo">
					<canvas ref={lienzo} className="absolute inset-0 size-full" aria-label="Grafo de conocimiento" />
					<Leyenda />
					{sinCoincidencias && (
						<p className="pointer-events-none absolute inset-x-6 top-4 text-center text-sm text-muted-foreground" role="status">
							Ningún registro de la base coincide con este filtro.
						</p>
					)}
					{abierto?.tipo === "area" && <PanelArea area={abierto.area} navegar={navegar} cerrar={() => setAbierto(null)} />}
					{abierto?.tipo === "nodo" && (detalle === "cargando"
						? <p className="absolute right-3 top-3 z-10 rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground" role="status">Cargando…</p>
						: <PanelNodo
							detalle={detalle ?? resumen(abierto.nodo)} sinDetalle={detalle === null} hoy={hoyLocal()}
							navegar={navegar} cerrar={() => setAbierto(null)}
						/>)}
				</div>
			)}
		</div>
	);
}

function Leyenda() {
	return (
		<ul className="absolute bottom-3 left-6 flex flex-wrap gap-x-4 gap-y-1 rounded-md bg-background/80 px-2 py-1 text-xs text-muted-foreground" aria-label="Evidencia" data-tutorial="leyenda-grafo">
			{PELDANOS.map(p => (
				<li key={p.id} className="flex items-center gap-1.5" title={p.pista}>
					<span aria-hidden className={`size-2.5 rounded-full border border-foreground ${p.id === "consolidado" ? "bg-foreground" : p.id === "producido" ? "bg-foreground/40" : ""}`} />
					{p.titulo}
				</li>
			))}
			<li className="flex items-center gap-1.5" title="Un área con borde discontinuo tiene evidencia que solo existe por unidad, no por registro.">
				<span aria-hidden className="h-2.5 w-4 rounded-sm border border-dashed border-foreground" />
				Evidencia solo por unidad
			</li>
		</ul>
	);
}

/** Lo que se sabe de un nodo sin pedir su detalle: se usa si `kb-nodo` no lo devuelve. */
const resumen = (n: NodoGrafo): DetalleNodo => ({
	nodo: { id: n.id, tipo: n.tipo, titulo: n.titulo, texto: n.texto, citas: n.citas, anteriores: n.anteriores, apoyaEn: n.apoyaEn, discutidoPor: n.discutidoPor, discutidoAntes: n.discutidoAntes },
	anteriores: [], apoyaEn: [], discutidoPor: [], discutidoAntes: [], peldano: n.peldano, pruebas: [], nacimiento: null, unidades: [], cita: null, siguiente: null,
});

const dos = (n: number) => String(n).padStart(2, "0");
const hoyLocal = () => { const d = new Date(); return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`; };
/** `12/11/2026` de un instante (en la zona local) o de un día `AAAA-MM-DD`. */
export function fechaCorta(valor: string): string {
	const dia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
	if (dia) return `${dia[3]}/${dia[2]}/${dia[1]}`;
	const d = new Date(valor);
	return Number.isNaN(d.getTime()) ? valor : `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()}`;
}

const TIPO_PRUEBA: Record<PruebaGrafo["tipo"], string> = { intento: "Intento", reconstruccion: "Reconstrucción", volcado: "Volcado" };

function Prueba({ p }: { p: PruebaGrafo }) {
	const notas = [
		p.nota !== null && `Tu nota ${p.nota}`,
		p.notaModelo !== null && `modelo ${p.notaModelo}`,
		p.pista !== null && (p.pista === 0 ? "sin pistas" : "con pistas"),
	].filter(Boolean).join(", ");
	return (
		<li className="rounded-md border border-border px-2 py-1.5">
			<p className="flex flex-wrap items-baseline gap-x-2">
				<span className="font-medium tabular-nums">{fechaCorta(p.fecha)}</span>
				<span className="text-xs text-muted-foreground">{TIPO_PRUEBA[p.tipo]}</span>
			</p>
			{notas && <p className="text-sm text-muted-foreground">{notas}</p>}
			{p.discrepancia && <p role="status" className="mt-1 text-sm text-[var(--lh-warning)]">Tu nota y la del modelo difieren en dos puntos o más.</p>}
			{p.sobreAnterior && <p className="mt-1 text-sm text-muted-foreground">Sobre la versión anterior del registro, no cuenta para el peldaño.</p>}
		</li>
	);
}

/** Lo que impide retirar un registro: quién lo cita. Retirar es cosa de quien estudia y no se hace hasta resolverlo. */
export function DependientesLista({ dependientes: d }: { dependientes: DependientesRetirada }) {
	return (
		<div role="status" data-testid="retirada-dependientes" className="space-y-1.5 rounded-md border border-border px-2 py-1.5">
			<p>No se puede retirar mientras lo cita lo siguiente:</p>
			<ul className="space-y-0.5 text-muted-foreground">
				{d.registros.map(r => <li key={`registro-${r.id}`}>{TIPO[r.tipo as TipoNodoGrafo] ?? r.tipo}: «{r.titulo}»</li>)}
				{d.borradores.map(b => <li key={`borrador-${b.id}`}>Borrador pendiente: «{b.resumen}»</li>)}
			</ul>
			<p className="text-muted-foreground">Retira o cambia esos registros, o confirma o descarta esos borradores, y vuelve a intentarlo.</p>
		</div>
	);
}

/** Retirar un registro: lista antes lo que lo cita y, si nada, pide confirmación. Nunca la propone el tutor. Por defecto es el registro abierto y
 * `cerrar` es lo que se hace al retirarlo: para el registro abierto, cerrar su panel; para una pregunta de discrepancia que se ofrece desde otro
 * registro, nada (el panel se relee solo, porque Estudio avisa del cambio). */
function RetirarRegistro({ id, tipo, cerrar, etiqueta = "Retirar de la base", conBorde = true }: { id: string; tipo: TipoNodoGrafo; cerrar: () => void; etiqueta?: string; conBorde?: boolean }) {
	const { confirmar, dialogo } = useConfirmar();
	const [bloqueado, setBloqueado] = useState<DependientesRetirada | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [ocupado, setOcupado] = useState(false);
	const retirar = async () => {
		setOcupado(true);
		setError(null);
		setBloqueado(null);
		try {
			const d = await llamarEstudio<DependientesRetirada>("kb-dependientes", { id });
			if (!d.retirable) { setBloqueado(d); return; }
			const tareas = d.tareas.length === 0 ? "" : `\n${d.tareas.length === 1 ? "Una tarea lo declaraba" : `${d.tareas.length} tareas lo declaraban`}: no se tocan y quedan señaladas como sobre un registro retirado.`;
			const acepta = await confirmar({
				titulo: `¿Retirar ${tipo === "hecho" ? "este" : "esta"} ${TIPO_DETALLE[tipo]}?`,
				descripcion: `Se borra «${d.registro.titulo}» de la base y también el dato de dónde nació. El historial del repositorio de conocimiento lo conserva y de ahí se recupera.${tareas}`,
				confirmar: "Retirar de la base", destructiva: true,
			});
			if (!acepta) return;
			await llamarEstudio("kb-retirar", { id });
			cerrar();
		} catch (e) {
			setError(mensaje(e));
		} finally {
			setOcupado(false);
		}
	};
	return (
		<section aria-label="Retirar" className={conBorde ? "space-y-2 border-t border-border pt-3" : "space-y-2"}>
			{bloqueado && <DependientesLista dependientes={bloqueado} />}
			{error && <p role="alert" className="text-destructive">{error}</p>}
			<Button type="button" variant="outline" size="sm" disabled={ocupado} onClick={() => void retirar()}>{etiqueta}</Button>
			{dialogo}
		</section>
	);
}

/** Lo que cambia en el formulario de edición: de una entidad, el nombre, los alias (uno por línea) y la clase; de una pregunta o síntesis, el título y el texto. */
type Valores = Record<string, string>;
const valoresDe = (e: RegistroEditable): Valores => (e.tipo === "entidad"
	? { nombre: e.nombre, alias: e.alias.join("\n"), clase_entidad: e.clase }
	: { titulo: e.titulo, texto: e.texto });
/** Lo que se manda a `kb-editar`: los alias salen de las líneas, sin las vacías. */
const cuerpoEdicion = (e: RegistroEditable, v: Valores) => (e.tipo === "entidad"
	? { id: e.id, nombre: v.nombre, alias: v.alias!.split("\n").map(a => a.trim()).filter(Boolean), clase_entidad: v.clase_entidad }
	: { id: e.id, titulo: v.titulo, texto: v.texto });

/** El formulario para arreglar lo que quien estudia nombra o interpreta. El servidor rechaza, con su motivo, un nombre que otra entidad de otra clase ya usa. */
export function FormularioEdicion({ editable: e, guardar, cancelar }: { editable: RegistroEditable; guardar: (entrada: Record<string, unknown>) => Promise<void>; cancelar: () => void }) {
	const inicial = valoresDe(e);
	const [valores, setValores] = useState<Valores>(inicial);
	const [error, setError] = useState<string | null>(null);
	const [ocupado, setOcupado] = useState(false);
	const cambia = (campo: string) => (ev: { target: { value: string } }) => setValores(v => ({ ...v, [campo]: ev.target.value }));
	const igual = Object.keys(inicial).every(k => valores[k] === inicial[k]);
	const vacio = Object.entries(valores).some(([k, v]) => k !== "alias" && k !== "clase_entidad" && v.trim() === "");
	const enviar = async (ev: React.FormEvent) => {
		ev.preventDefault();
		setOcupado(true);
		setError(null);
		try { await guardar(cuerpoEdicion(e, valores)); } catch (x) { setError(mensaje(x)); } finally { setOcupado(false); }
	};
	const campo = (clave: string, etiqueta: string, ayuda?: string) => (
		<div className="space-y-1">
			<label htmlFor={`editar-${clave}`} className="block text-xs font-medium text-muted-foreground">{etiqueta}</label>
			{clave === "texto" || clave === "alias"
				? <Textarea id={`editar-${clave}`} rows={clave === "texto" ? 5 : 2} value={valores[clave]} onChange={cambia(clave)} />
				: <Input id={`editar-${clave}`} value={valores[clave]} onChange={cambia(clave)} />}
			{ayuda && <p className="text-xs text-muted-foreground">{ayuda}</p>}
		</div>
	);
	return (
		<form aria-label="Editar" onSubmit={ev => void enviar(ev)} className="space-y-2">
			{e.tipo === "entidad"
				? <>{campo("nombre", "Nombre")}{campo("alias", "Alias", "Uno por línea.")}{campo("clase_entidad", "Clase", "Sin clase es «concepto».")}</>
				: <>{campo("titulo", "Título")}{campo("texto", "Texto")}</>}
			{error && <p role="alert" className="text-destructive">{error}</p>}
			<div className="flex gap-2">
				<Button type="submit" size="sm" disabled={ocupado || igual || vacio}>Guardar</Button>
				<Button type="button" variant="outline" size="sm" disabled={ocupado} onClick={cancelar}>Cancelar</Button>
			</div>
		</form>
	);
}

/** Editar el registro abierto: una entidad, una pregunta o una síntesis. Un hecho confirmado no se edita (se sustituye); nunca lo propone el tutor. */
function EditarRegistro({ id }: { id: string }) {
	const [editable, setEditable] = useState<RegistroEditable | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [ocupado, setOcupado] = useState(false);
	const abrir = async () => {
		setOcupado(true);
		setError(null);
		try { setEditable(await llamarEstudio<RegistroEditable>("kb-editable", { id })); } catch (e) { setError(mensaje(e)); } finally { setOcupado(false); }
	};
	return (
		<section aria-label="Editar registro" className="space-y-2 border-t border-border pt-3">
			{error && <p role="alert" className="text-destructive">{error}</p>}
			{editable
				? <FormularioEdicion
					key={id} editable={editable} cancelar={() => setEditable(null)}
					guardar={async entrada => { await llamarEstudio("kb-editar", entrada); setEditable(null); }}
				/>
				: <Button type="button" variant="outline" size="sm" disabled={ocupado} onClick={() => void abrir()}>Editar</Button>}
		</section>
	);
}

/** El panel de prueba de un nodo: su peldaño descrito como evidencia, las pruebas con fecha y desde dónde llegó. */
export function PanelNodo({ detalle: d, sinDetalle = false, hoy, navegar, cerrar }: {
	detalle: DetalleNodo;
	/** El detalle no se pudo leer: se enseña lo que trae la lectura del grafo y se dice que faltan las pruebas. */
	sinDetalle?: boolean;
	/** El día de hoy, `AAAA-MM-DD`, para decir si la próxima prueba ya está pendiente. */
	hoy: string;
	navegar: (ruta: string) => void;
	cerrar: () => void;
}) {
	const peldano = PELDANOS.find(p => p.id === d.peldano)!;
	const ir = (ruta: string) => (e: React.MouseEvent) => { e.preventDefault(); navegar(ruta); };
	const unidades = d.unidades.length > 0 ? d.unidades : d.nacimiento?.unidadId ? [{ id: d.nacimiento.unidadId, titulo: "de nacimiento" }] : [];
	const enlaces: { ruta: string; texto: string }[] = [
		...(d.nacimiento?.chatId ? [{ ruta: `/chat/${encodeURIComponent(d.nacimiento.chatId)}`, texto: "Abrir la conversación donde nació" }] : []),
		...(d.nacimiento?.cuadernoId ? [{ ruta: rutaCuaderno(d.nacimiento.cuadernoId), texto: "Abrir el cuaderno donde nació" }] : []),
		...(d.cita ? [{ ruta: rutaLector(d.cita.documentoId, { pagina: d.cita.pagina }), texto: `Abrir la cita en la página ${d.cita.pagina}` }] : []),
		...unidades.map(u => ({ ruta: `/unidad/${encodeURIComponent(u.id)}`, texto: `Abrir la unidad ${u.titulo}` })),
	];
	return (
		<aside
			role="dialog" aria-label={d.nodo.titulo} data-testid="tarjeta-nodo"
			className="absolute bottom-3 right-3 top-3 z-10 flex w-96 max-w-[calc(100%-1.5rem)] flex-col gap-3 overflow-y-auto rounded-xl border border-border bg-card p-4 text-sm shadow-lg"
		>
			<header className="flex items-start gap-2">
				<div className="min-w-0 flex-1">
					<p className="text-xs text-muted-foreground">{TIPO[d.nodo.tipo]}</p>
					<h2 className="mt-0.5 text-base font-semibold tracking-tight">{d.nodo.titulo}</h2>
				</div>
				<button type="button" aria-label="Cerrar el panel" onClick={cerrar} className="anillo-foco rounded-sm p-1 text-muted-foreground hover:text-foreground">
					<XIcon aria-hidden="true" className="size-4" />
				</button>
			</header>
			<p className="text-muted-foreground">{d.nodo.texto}</p>
			{(d.apoyaEn.length > 0 || d.anteriores.length > 0) && (
				<ul aria-label="Versiones" className="space-y-1 text-muted-foreground">
					{d.apoyaEn.map(h => <li key={`apoya-${h.id}`}>Se apoya en un hecho sustituido{h.sustituidoEl ? ` el ${fechaCorta(h.sustituidoEl)}` : ""}: «{h.titulo}».</li>)}
					{d.anteriores.map(h => <li key={`antes-${h.id}`}>Anterior: «{h.titulo}», sustituido{h.sustituidoEl ? ` el ${fechaCorta(h.sustituidoEl)}` : ""}.</li>)}
				</ul>
			)}
			{d.discutidoPor.length > 0 && (
				<section aria-label="Discutido" className="space-y-1">
					<p className="font-medium">Discutido</p>
					<p className="text-muted-foreground">Hay una pregunta de discrepancia abierta que afecta a este registro. Las fuentes que discrepan conviven: Aude no decide cuál sostienes.</p>
					<ul className="space-y-0.5 text-muted-foreground">{d.discutidoPor.map(p => <li key={p.id}>«{p.titulo}»</li>)}</ul>
				</section>
			)}
			{d.discutidoAntes.length > 0 && (
				<section aria-label="Discusión anterior" className="space-y-1">
					<p className="text-muted-foreground">Este hecho sustituye a otro que discutía una pregunta de discrepancia. Si la discusión ya está resuelta, puedes retirar la pregunta.</p>
					<ul className="space-y-1.5">
						{d.discutidoAntes.map(p => (
							<li key={p.id} className="space-y-1">
								<p>«{p.titulo}»</p>
								<RetirarRegistro key={p.id} id={p.id} tipo="pregunta" cerrar={() => {}} etiqueta="Retirar la pregunta" conBorde={false} />
							</li>
						))}
					</ul>
				</section>
			)}
			<section aria-label="Evidencia del registro">
				<p className="font-medium">{peldano.titulo}</p>
				<p className="text-muted-foreground">{peldano.evidencia}</p>
			</section>
			{sinDetalle
				? <p role="alert" className="text-destructive">No se pudo cargar el detalle de las pruebas de este registro.</p>
				: (
					<section aria-label="Pruebas">
						<h3 className="mb-1.5 text-xs text-muted-foreground">Pruebas</h3>
						{d.pruebas.length === 0
							? <p className="text-muted-foreground">Ninguna prueba todavía.</p>
							: <ul className="space-y-1.5">{d.pruebas.map((p, i) => <Prueba key={p.attemptId ?? `${p.fecha}-${i}`} p={p} />)}</ul>}
					</section>
				)}
			{d.siguiente && (
				<p className="text-muted-foreground">
					{d.siguiente.slice(0, 10) < hoy ? `Prueba pendiente desde el ${fechaCorta(d.siguiente)}.` : `Próxima prueba propuesta el ${fechaCorta(d.siguiente)}.`}
				</p>
			)}
			{enlaces.length > 0 && (
				<ul className="space-y-1">
					{enlaces.map(l => (
						<li key={l.ruta}><a href={l.ruta} onClick={ir(l.ruta)} className="anillo-foco rounded-sm underline-offset-2 hover:underline">{l.texto}</a></li>
					))}
				</ul>
			)}
			{d.nodo.tipo !== "hecho" && <EditarRegistro key={d.nodo.id} id={d.nodo.id} />}
			<RetirarRegistro key={d.nodo.id} id={d.nodo.id} tipo={d.nodo.tipo} cerrar={cerrar} />
		</aside>
	);
}

/** El panel de un área: cuántos registros hay en cada peldaño y qué dicen de ella las unidades relacionadas. */
export function PanelArea({ area, navegar, cerrar }: { area: AreaLectura; navegar: (ruta: string) => void; cerrar: () => void }) {
	return (
		<aside
			role="dialog" aria-label={area.nombre} data-testid="panel-area"
			className="absolute bottom-3 right-3 top-3 z-10 flex w-96 max-w-[calc(100%-1.5rem)] flex-col gap-3 overflow-y-auto rounded-xl border border-border bg-card p-4 text-sm shadow-lg"
		>
			<header className="flex items-start gap-2">
				<div className="min-w-0 flex-1">
					<p className="text-xs text-muted-foreground">Área</p>
					<h2 className="mt-0.5 text-base font-semibold tracking-tight">{area.nombre}</h2>
				</div>
				<button type="button" aria-label="Cerrar el panel" onClick={cerrar} className="anillo-foco rounded-sm p-1 text-muted-foreground hover:text-foreground">
					<XIcon aria-hidden="true" className="size-4" />
				</button>
			</header>
			<ul className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground" aria-label="Registros por peldaño">
				{PELDANOS.map(p => <li key={p.id}>{p.titulo} <span className="tabular-nums text-foreground">{area.recuento[p.id]}</span></li>)}
			</ul>
			<section aria-label="Unidades">
				<h3 className="mb-1.5 text-xs text-muted-foreground">Unidades relacionadas</h3>
				{area.unidades.length === 0
					? <p className="text-muted-foreground">Ninguna unidad se relaciona con los registros de esta área.</p>
					: (
						<ul className="space-y-1.5">
							{area.unidades.map(u => {
								const ruta = `/unidad/${encodeURIComponent(u.unidadId)}`;
								return (
									<li key={u.unidadId} className="rounded-md border border-border px-2 py-1.5">
										<a href={ruta} onClick={e => { e.preventDefault(); navegar(ruta); }} className="anillo-foco rounded-sm font-medium underline-offset-2 hover:underline">{u.titulo}</a>
										<p className="text-muted-foreground">{u.registrosAqui === 1 ? "1 registro aquí" : `${u.registrosAqui} registros aquí`}</p>
										<p className="text-muted-foreground">{textoEtapa(u.etapa)}</p>
										{u.pruebasSinRegistro > 0 && <p className="text-muted-foreground">{u.pruebasSinRegistro === 1 ? "1 prueba" : `${u.pruebasSinRegistro} pruebas`} sin registro declarado</p>}
									</li>
								);
							})}
						</ul>
					)}
			</section>
		</aside>
	);
}

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** La página conectada: lee al entrar, al cambiar cualquier dato de Estudio y al reconectar. Los parámetros de la URL
 * (`unidad`, `cuaderno`, `plan`, `evidencia`) la abren filtrada y centrada. */
export function Conocimiento({ parametros = {} }: { parametros?: Parametros }) {
	const router = useRouter();
	const [lectura, setLectura] = useState<LecturaGrafo | null>(null);
	const [entrada, setEntrada] = useState<Entrada | null>(null);
	const [error, setError] = useState<string | null>(null);
	const ultima = useRef(0);
	const { unidad, cuaderno, plan } = parametros;
	const leer = useCallback(async () => {
		const esta = ++ultima.current;
		try {
			const [l, planes] = await Promise.all([
				llamarEstudio<LecturaGrafo>("kb-grafo"),
				plan && !unidad && !cuaderno ? llamarEstudio<LecturaPlanes>("planes") : Promise.resolve(null),
			]);
			if (esta !== ultima.current) return;
			setEntrada(entradaDe({ unidad, cuaderno, plan }, planes));
			setLectura(l);
			setError(null);
		} catch (e) {
			if (esta === ultima.current) setError(mensaje(e));
		}
	}, [unidad, cuaderno, plan]);
	const leerDetalle = useCallback((id: string) => llamarEstudio<DetalleNodo | null>("kb-nodo", { id }), []);
	const navegar = useCallback((ruta: string) => router.push(ruta), [router]);
	useEffect(() => { void leer(); }, [leer]);
	useServerEvent("estudio-changed", () => { void leer(); });
	useServerResync(() => void leer());
	const evidencia = PELDANOS.find(p => p.id === parametros.evidencia)?.id;
	// El filtro de entrada llega con la primera lectura: la vista se monta de nuevo entonces para tomarlo como inicial.
	return <ConocimientoEstudio key={lectura ? "leida" : "esperando"} lectura={lectura} error={error} entrada={entrada} evidencia={evidencia} leerDetalle={leerDetalle} navegar={navegar} />;
}
