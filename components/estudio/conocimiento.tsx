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
import { incrementalLayout, DEFAULT_RENDER_SETTINGS, type Position } from "@/src/core";
import { useAppearance } from "@/components/settings/appearance";
import { useServerEvent, useServerResync } from "@/components/server-events";
import {
	CLUSTER_LIGHTNESS, GraphCanvasRenderer, type CanvasCluster, type CanvasColors, type CanvasData, type NodeMark,
} from "@/components/graph-canvas";
import { llamarEstudio } from "./llamar";
import { BandaSuperior, CabeceraPagina, Vacio } from "./marco";
import type { AreaLectura, LecturaGrafo, NodoGrafo, Peldano, TipoNodoGrafo } from "./tipos";

const MARCA: Record<Peldano, NodeMark> = { capturado: "outline", producido: "light", consolidado: "solid" };
const PELDANOS: { id: Peldano; titulo: string; pista: string }[] = [
	{ id: "capturado", titulo: "Capturado", pista: "Está en la base, sin ningún intento que lo respalde." },
	{ id: "producido", titulo: "Producido", pista: "Lo has producido tú en algún intento." },
	{ id: "consolidado", titulo: "Consolidado", pista: "La práctica lo da por consolidado." },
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

/** Las áreas anidadas, en una lista con su nivel de anidamiento. */
function aplanar(areas: AreaLectura[], nivel = 0): CanvasCluster[] {
	return areas.flatMap(a => [
		{ id: a.id, label: a.nombre, members: a.miembros, depth: nivel, dashed: a.unidades.length > 0 },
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

interface Seleccion { nodo: NodoGrafo; x: number; y: number }
const CAMPO = "lh-input h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground";

export function ConocimientoEstudio({ lectura, error }: { lectura: LecturaGrafo | null; error?: string | null }) {
	const { resolvedMode, colors } = useAppearance();
	const lienzo = useRef<HTMLCanvasElement>(null);
	const renderer = useRef<GraphCanvasRenderer | null>(null);
	const nodos = useRef<Map<string, NodoGrafo>>(new Map());
	const encuadrado = useRef(false);
	const [consulta, setConsulta] = useState("");
	const [peldano, setPeldano] = useState<Peldano | "todos">("todos");
	const [seleccion, setSeleccion] = useState<Seleccion | null>(null);
	const vacio = lectura !== null && lectura.nodos.length === 0;
	const hayLienzo = lectura !== null && !vacio;

	// Las posiciones salen de una sola pasada del mismo motor que usa el resto de grafos, con las áreas del fondo como
	// atracción. Cambian solo cuando cambia la lectura.
	const posiciones = useMemo(() => {
		if (!lectura || lectura.nodos.length === 0) return new Map<string, Position>();
		const ids = new Set(lectura.nodos.map(n => n.id));
		const aristas = lectura.aristas.filter(a => ids.has(a.desde) && ids.has(a.hacia)).map(a => ({ from: a.desde, to: a.hacia }));
		return incrementalLayout(lectura.nodos, aristas, new Map(), { clusters: hojas(lectura.areas).map(a => ({ members: a.miembros })) });
	}, [lectura]);

	const ajustes = useMemo(() => ({ ...DEFAULT_RENDER_SETTINGS, textBands: textBandsPorDefecto(niveles(lectura?.areas ?? [])) }), [lectura]);

	useEffect(() => { nodos.current = new Map((lectura?.nodos ?? []).map(n => [n.id, n])); }, [lectura]);

	useEffect(() => {
		const canvas = lienzo.current;
		if (!hayLienzo || !canvas) return;
		const r = new GraphCanvasRenderer(canvas, {
			onSelect: (id, pos) => {
				const nodo = nodos.current.get(id);
				if (nodo) setSeleccion({ nodo, x: pos.x, y: pos.y });
			},
			onContext: () => {},
			onStageClick: () => setSeleccion(null),
			onCameraMove: () => setSeleccion(null),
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
		const filtrado = consulta.trim() !== "" || peldano !== "todos";
		const visibles = filtrado
			? new Set(lectura.nodos.filter(n => coincide(n, consulta) && (peldano === "todos" || n.peldano === peldano)).map(n => n.id))
			: null;
		renderer.current?.setVisible(visibles);
		setSeleccion(s => (s && (!visibles || visibles.has(s.nodo.id)) ? s : null));
	}, [lectura, consulta, peldano, hayLienzo]);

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
							<select aria-label="Evidencia" value={peldano} onChange={e => setPeldano(e.target.value as Peldano | "todos")} className={CAMPO}>
								<option value="todos">Toda la evidencia</option>
								{PELDANOS.map(p => <option key={p.id} value={p.id}>{p.titulo}</option>)}
							</select>
						</>
					)}
				/>
			</div>
			{error && <p className="px-6 pb-3 text-sm text-destructive" role="alert">{error}</p>}
			{lectura === null && !error && <p className="px-6 text-sm text-muted-foreground" role="status">Cargando…</p>}
			{vacio && <div className="px-6"><Vacio>Aún no hay conocimiento en tu base. Cuando captures hechos, síntesis, preguntas o entidades, aparecerán aquí.</Vacio></div>}
			{hayLienzo && (
				<div className="relative min-h-0 flex-1 border-t border-border">
					<canvas ref={lienzo} className="absolute inset-0 size-full" aria-label="Grafo de conocimiento" />
					<Leyenda />
					{seleccion && <Tarjeta s={seleccion} />}
				</div>
			)}
		</div>
	);
}

function Leyenda() {
	return (
		<ul className="pointer-events-none absolute bottom-3 left-6 flex flex-wrap gap-x-4 gap-y-1 rounded-md bg-background/80 px-2 py-1 text-xs text-muted-foreground" aria-label="Evidencia">
			{PELDANOS.map(p => (
				<li key={p.id} className="flex items-center gap-1.5" title={p.pista}>
					<span aria-hidden className={`size-2.5 rounded-full border border-foreground ${p.id === "consolidado" ? "bg-foreground" : p.id === "producido" ? "bg-foreground/40" : ""}`} />
					{p.titulo}
				</li>
			))}
		</ul>
	);
}

/** La tarjeta de un nodo pinchado, bajo él. El panel completo, con su evidencia, llega más adelante. */
function Tarjeta({ s }: { s: Seleccion }) {
	return (
		<div
			role="dialog" aria-label={s.nodo.titulo} data-testid="tarjeta-nodo"
			className="absolute z-10 w-72 max-w-[calc(100%-1rem)] rounded-xl border border-border bg-card p-3 text-sm shadow-lg"
			style={{ left: `clamp(0.5rem, ${s.x}px, calc(100% - 19rem))`, top: s.y + 16 }}
		>
			<p className="text-xs text-muted-foreground">{TIPO[s.nodo.tipo]}</p>
			<h2 className="mt-0.5 text-base font-semibold tracking-tight">{s.nodo.titulo}</h2>
			<p className="mt-1.5 max-h-48 overflow-y-auto text-muted-foreground">{s.nodo.texto}</p>
			<p className="mt-2 text-xs text-muted-foreground">{PELDANOS.find(p => p.id === s.nodo.peldano)!.titulo}</p>
		</div>
	);
}

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** La página conectada: lee al entrar, al cambiar cualquier dato de Estudio y al reconectar. */
export function Conocimiento() {
	const [lectura, setLectura] = useState<LecturaGrafo | null>(null);
	const [error, setError] = useState<string | null>(null);
	const ultima = useRef(0);
	const leer = useCallback(async () => {
		const esta = ++ultima.current;
		try {
			const l = await llamarEstudio<LecturaGrafo>("kb-grafo");
			if (esta !== ultima.current) return;
			setLectura(l);
			setError(null);
		} catch (e) {
			if (esta === ultima.current) setError(mensaje(e));
		}
	}, []);
	useEffect(() => { void leer(); }, [leer]);
	useServerEvent("estudio-changed", () => { void leer(); });
	useServerResync(() => void leer());
	return <ConocimientoEstudio lectura={lectura} error={error} />;
}
