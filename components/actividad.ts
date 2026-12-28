/**
 * Actividad del tutor (harness conversacional, diseño 2A con el tick de 2C,
 * elegido por el proyecto el 23-nov-2026): cada herramienta es una línea con su
 * estado y su nombre en español; mientras corre, el gerundio del paso.
 */

import { QUESTION_TOOLS } from "@/src/core";

/** Lo mínimo de una parte de herramienta que hace falta aquí. */
export interface ParteConTipo {
	type: string;
	state?: string;
}

interface Nombre {
	/** Infinitivo, para la lista y el resumen: «Leer archivo». */
	hecho: string;
	/** Gerundio, para el paso en curso: «Leyendo archivo». */
	enCurso: string;
	/** Pasado, para la línea resumen: «Leyó un archivo». */
	pasado: string;
}

const NOMBRES: Record<string, Nombre> = {
	read: { hecho: "Leer archivo", enCurso: "Leyendo archivo", pasado: "Leyó un archivo" },
	ls: { hecho: "Ver carpeta", enCurso: "Mirando la carpeta", pasado: "Miró una carpeta" },
	find: { hecho: "Buscar archivos", enCurso: "Buscando archivos", pasado: "Buscó archivos" },
	grep: { hecho: "Buscar en archivos", enCurso: "Buscando en los archivos", pasado: "Buscó en los archivos" },
	list_sessions: { hecho: "Consultar conversaciones anteriores", enCurso: "Consultando conversaciones anteriores", pasado: "Consultó conversaciones anteriores" },
	list_propositions: { hecho: "Consultar lo aprendido", enCurso: "Consultando lo aprendido", pasado: "Consultó lo aprendido" },
	web_search: { hecho: "Buscar en internet", enCurso: "Buscando en internet", pasado: "Buscó en internet" },
	web_fetch: { hecho: "Leer una página web", enCurso: "Leyendo una página web", pasado: "Leyó una página web" },
	estudio_buscar: { hecho: "Buscar en tu estudio", enCurso: "Buscando en tu estudio", pasado: "Buscó en tu estudio" },
	estudio_estado: { hecho: "Consultar tu plan", enCurso: "Consultando tu plan", pasado: "Consultó tu plan" },
	estudio_proponer_hecho: { hecho: "Proponer un hecho", enCurso: "Proponiendo un hecho", pasado: "Propuso un hecho" },
	estudio_proponer_capacidad: { hecho: "Proponer una capacidad", enCurso: "Proponiendo una capacidad", pasado: "Propuso una capacidad" },
	estudio_proponer_unidad: { hecho: "Proponer una unidad", enCurso: "Proponiendo una unidad", pasado: "Propuso una unidad" },
	estudio_proponer_requisito: { hecho: "Proponer un requisito", enCurso: "Proponiendo un requisito", pasado: "Propuso un requisito" },
	estudio_proponer_plan: { hecho: "Proponer un plan", enCurso: "Proponiendo un plan", pasado: "Propuso un plan" },
	estudio_cambiar_plan: { hecho: "Proponer un cambio en el plan", enCurso: "Proponiendo un cambio en el plan", pasado: "Propuso un cambio en el plan" },
	estudio_cerrar_bloque: { hecho: "Cerrar el bloque", enCurso: "Cerrando el bloque", pasado: "Cerró el bloque" },
	start_probe: { hecho: "Empezar el sondeo", enCurso: "Empezando el sondeo", pasado: "Empezó el sondeo" },
};

/** Nombre en español de una herramienta; las desconocidas, con su nombre legible. */
export function nombreHerramienta(tool: string): Nombre {
	const conocido = NOMBRES[tool];
	if (conocido) return conocido;
	const legible = tool.replace(/^.*__/, "").replace(/_/g, " ").trim() || "herramienta";
	const capital = legible.charAt(0).toUpperCase() + legible.slice(1);
	return { hecho: capital, enCurso: `Usando «${legible}»`, pasado: `Usó «${legible}»` };
}

export function herramientaDe(parte: ParteConTipo): string {
	return parte.type.replace(/^tool-/, "");
}

/** Una herramienta sigue en marcha mientras llegan sus argumentos o espera su resultado. */
export function enMarcha(parte: ParteConTipo): boolean {
	return parte.state === "input-streaming" || parte.state === "input-available";
}

export function fallida(parte: ParteConTipo & { errorText?: unknown }): boolean {
	return parte.state === "output-error" || typeof parte.errorText === "string";
}

/* ── La línea resumen (decisión de David, 16-dic-2026) ──────────────────────
 * Por defecto, la actividad del tutor (herramientas y su razonamiento) se ve
 * como UNA línea legible, sin JSON ni el razonamiento del modelo. El detalle
 * técnico solo con el ajuste «Mostrar detalles técnicos». */

/** Una parte del mensaje, lo justo para agrupar y resumir. */
export interface ParteDeActividad extends ParteConTipo {
	text?: string;
	input?: unknown;
	output?: unknown;
	errorText?: unknown;
}

/** Herramientas con presentación propia (preguntas, propuestas, tarjetas, trabajos): no son traza. */
const CON_PRESENTACION_PROPIA = new Set<string>([
	...QUESTION_TOOLS,
	"research", "pdf", "demo", "visual", "show_image", "explore_function", "widget",
	"coding_question", "coding_problem", "problem", "conclude", "probe_done",
	"estudio_cambiar_plan", "estudio_cerrar_bloque",
]);

/** Una herramienta es traza de actividad si no tiene presentación propia: preguntas, propuestas y tarjetas quedan fuera. */
export function esTrazaDeActividad(tool: string): boolean {
	return !CON_PRESENTACION_PROPIA.has(tool) && !tool.startsWith("estudio_proponer_") && !tool.startsWith("plan_");
}

function esTraza(parte: ParteConTipo): boolean {
	return parte.type.startsWith("tool-") && esTrazaDeActividad(herramientaDe(parte));
}

/** Los miembros de un grupo: razonamiento y trazas; los pasos solo lo atraviesan. */
function esMiembro(parte: ParteConTipo): boolean {
	return parte.type === "reasoning" || esTraza(parte);
}

export interface GruposDeActividad {
	/** Primer índice de cada grupo → índices de sus miembros. */
	inicio: Map<number, number[]>;
	/** Miembros que no se pintan por sí mismos (los pinta la línea del grupo). */
	omitidas: Set<number>;
	/** Inicios de paso dentro de un grupo: sin el filete que separaría una línea de nada. */
	pasoInterior: Set<number>;
}

/** Agrupa las partes contiguas de razonamiento y traza de un mensaje. Con los detalles técnicos activados no agrupa nada. */
export function agruparActividad(partes: readonly ParteConTipo[], detalles: boolean): GruposDeActividad {
	const g: GruposDeActividad = { inicio: new Map(), omitidas: new Set(), pasoInterior: new Set() };
	if (detalles) return g;
	let i = 0;
	while (i < partes.length) {
		if (!esMiembro(partes[i]!)) { i++; continue; }
		const miembros = [i];
		const pasos: number[] = [];
		let j = i + 1;
		let pendientes: number[] = [];
		while (j < partes.length) {
			const p = partes[j]!;
			if (p.type === "step-start") pendientes.push(j);
			else if (esMiembro(p)) { miembros.push(j); pasos.push(...pendientes); pendientes = []; }
			else break;
			j++;
		}
		g.inicio.set(i, miembros);
		for (const m of miembros.slice(1)) g.omitidas.add(m);
		for (const s of pasos) g.pasoInterior.add(s);
		i = j;
	}
	return g;
}

/** El fallo de una traza: error de la herramienta o un resultado con `ok: false`. */
export function trazaFallida(parte: ParteDeActividad): boolean {
	if (fallida(parte)) return true;
	const out = parte.output;
	return typeof out === "object" && out !== null && (out as { ok?: unknown }).ok === false;
}

function recuento(parte: ParteDeActividad): number | undefined {
	const out = parte.output;
	if (typeof out !== "object" || out === null) return undefined;
	const hits = (out as { hits?: unknown }).hits;
	return typeof hits === "number" && Number.isFinite(hits) && hits >= 0 ? hits : undefined;
}

function textoDeRecuento(n: number): string {
	return n === 0 ? "sin resultados" : n === 1 ? "1 resultado" : `${n} resultados`;
}

function conocida(tool: string): boolean {
	return Object.hasOwn(NOMBRES, tool);
}

/** «Consultó tu plan · Buscó en tu estudio (1 resultado)»: lo que hizo el tutor, en llano y sin identificadores. */
export function resumenDeActividad(partes: readonly ParteDeActividad[]): string {
	interface Entrada { frase: string; veces: number; hits?: number }
	const entradas = new Map<string, Entrada>();
	const enCurso: string[] = [];
	for (const parte of partes) {
		if (!esTraza(parte)) continue;
		const tool = herramientaDe(parte);
		const n = conocida(tool) ? NOMBRES[tool]! : undefined;
		if (trazaFallida(parte)) {
			const frase = n ? `No pudo ${n.hecho.charAt(0).toLowerCase()}${n.hecho.slice(1)}` : "No pudo usar una herramienta";
			const e = entradas.get(frase);
			if (e) e.veces++; else entradas.set(frase, { frase, veces: 1 });
			continue;
		}
		// El separador de fase ya cuenta que empieza el sondeo: aquí solo se dice si falló.
		if (tool === "start_probe") continue;
		if (enMarcha(parte)) {
			enCurso.push(n ? `${n.enCurso}…` : "Usando una herramienta…");
			continue;
		}
		const frase = n ? n.pasado : "Usó una herramienta";
		const e = entradas.get(frase) ?? { frase, veces: 0 };
		e.veces++;
		const h = recuento(parte);
		if (h !== undefined) e.hits = (e.hits ?? 0) + h;
		entradas.set(frase, e);
	}
	const hechas = [...entradas.values()].map(e => {
		if (e.hits !== undefined) return `${e.frase} (${textoDeRecuento(e.hits)})`;
		return e.veces > 1 ? `${e.frase} (${e.veces} veces)` : e.frase;
	});
	// Mientras corre, el paso en curso va el último: es lo que está pasando ahora.
	return [...hechas, ...enCurso.slice(-1)].join(" · ");
}
