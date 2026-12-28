import type { LecturaPlanes } from "./tipos";
import { unidadesEnOrden } from "./planes";

/** La página con la lista de conversaciones del espacio activo. */
export const RUTA_CONVERSACIONES = "/conversaciones";

/** La conversación vacía: no se crea ninguna hasta enviar el primer mensaje. */
export const RUTA_NUEVA_CONVERSACION = "/chat/new";

/** De dónde se abrió una conversación (ticket 03 de la segunda ronda); las antiguas sin registro, por su unidad. */
export type OrigenConversacion = "unidad" | "pasaje" | "intento" | "libre";

/** Lo que la barra lateral necesita de una conversación del espacio. */
export interface ConversacionLista {
	id: string;
	title: string;
	/** Cuándo se abrió la sesión (Estudio lo envía). La fecha de la sesión es esta y, si falta, `updatedAt`. */
	createdAt?: string;
	updatedAt: string;
	origen: OrigenConversacion;
	/** La unidad de su contexto de estudio, o null. */
	unidad: { id: string; titulo: string } | null;
	/** El plan de esa unidad: el que la incluye o, fuera de él, el de su espacio. */
	plan: { id: string; objetivo: string } | null;
}

export const ACTIVIDADES: readonly { id: OrigenConversacion; etiqueta: string }[] = [
	{ id: "unidad", etiqueta: "Estudio de unidad" },
	{ id: "pasaje", etiqueta: "Pasaje" },
	{ id: "intento", etiqueta: "Intento" },
	{ id: "libre", etiqueta: "Libre" },
];

export const FECHAS = [
	{ id: "siempre", etiqueta: "Siempre" },
	{ id: "7", etiqueta: "7 días" },
	{ id: "30", etiqueta: "30 días" },
] as const;

export interface FiltrosConversaciones {
	actividad: "toda" | OrigenConversacion;
	fecha: typeof FECHAS[number]["id"];
}

export const FILTROS_INICIALES: FiltrosConversaciones = { actividad: "toda", fecha: "siempre" };

const DIA = 24 * 60 * 60 * 1000;
const inicioDeHoy = (ahora: Date) => new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();

/** La fecha de la sesión: cuándo se abrió o, si no consta, su última actividad. */
export const fechaDeSesion = (c: { createdAt?: string; updatedAt: string }): string => c.createdAt || c.updatedAt;

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];

/** «Hoy, 16:40», «Ayer, 16:40» o «27 nov 2026, 16:40», en hora local. Una fecha ilegible se devuelve tal cual. */
export function fechaSesion(iso: string, ahora: Date = new Date()): string {
	const f = new Date(iso);
	if (Number.isNaN(f.getTime())) return iso;
	const hora = `${String(f.getHours()).padStart(2, "0")}:${String(f.getMinutes()).padStart(2, "0")}`;
	const dia = inicioDeHoy(f);
	if (dia === inicioDeHoy(ahora)) return `Hoy, ${hora}`;
	if (dia === new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - 1).getTime()) return `Ayer, ${hora}`;
	return `${f.getDate()} ${MESES[f.getMonth()]} ${f.getFullYear()}, ${hora}`;
}

/** Los textos de la fila de una sesión: si es de una unidad y su título es el de la unidad (lo normal), la línea
 * principal es la fecha; si quien estudia la renombró, o no es de una unidad, el título y debajo la fecha. */
export function textosDeSesion(c: ConversacionLista, ahora: Date = new Date()): { principal: string; fecha: string; fechaEsPrincipal: boolean } {
	const fecha = fechaSesion(fechaDeSesion(c), ahora);
	const igual = c.unidad !== null && c.title.trim().toLocaleLowerCase("es") === c.unidad.titulo.trim().toLocaleLowerCase("es");
	return { principal: igual ? fecha : c.title, fecha, fechaEsPrincipal: igual };
}

export interface NodoUnidad { id: string; titulo: string; sesiones: ConversacionLista[] }
export interface NodoPlan {
	id: string;
	objetivo: string;
	/** Las sesiones del plan que no son de ninguna unidad. */
	sesiones: ConversacionLista[];
	unidades: NodoUnidad[];
}
export interface ArbolConversaciones {
	planes: NodoPlan[];
	unidadesSinPlan: NodoUnidad[];
	/** Sin unidad ni plan. */
	otras: ConversacionLista[];
}

export const sesionesDePlan = (p: NodoPlan) => p.sesiones.length + p.unidades.reduce((n, u) => n + u.sesiones.length, 0);

const masReciente = (a: ConversacionLista, b: ConversacionLista) => new Date(fechaDeSesion(b)).getTime() - new Date(fechaDeSesion(a)).getTime();

/** Primero los de `orden`, en ese orden; después los demás como vinieran. */
function enOrden<T extends { id: string }>(items: readonly T[], orden: readonly string[]): T[] {
	const conocidos = orden.flatMap(id => items.filter(i => i.id === id));
	return [...conocidos, ...items.filter(i => !orden.includes(i.id))];
}

/** Filtra por actividad y por fecha de la última actividad y reparte en el árbol: planes (en el orden de la barra,
 * luego los que solo salen en conversaciones), con sus unidades en el orden del plan (luego las demás, por su sesión
 * más reciente) y las sesiones de la más reciente a la más antigua; unidades sin plan; y las que no tienen ni unidad
 * ni plan. Lo que no tiene sesiones visibles no sale. */
export function arbolConversaciones(
	conversaciones: readonly ConversacionLista[],
	filtros: FiltrosConversaciones,
	{ ahora = new Date(), planes }: { ahora?: Date; planes: LecturaPlanes | null },
): ArbolConversaciones {
	const desde = filtros.fecha === "siempre" ? -Infinity : inicioDeHoy(ahora) - Number(filtros.fecha) * DIA;
	const visibles = conversaciones
		.filter(c => (filtros.actividad === "toda" || c.origen === filtros.actividad) && new Date(c.updatedAt).getTime() >= desde)
		.sort(masReciente);

	const nodoPlan = new Map<string, NodoPlan>();
	const sinPlan = new Map<string, NodoUnidad>();
	const otras: ConversacionLista[] = [];
	const unidadEn = (unidades: NodoUnidad[], unidad: { id: string; titulo: string }) => {
		let u = unidades.find(x => x.id === unidad.id);
		if (!u) { u = { id: unidad.id, titulo: unidad.titulo, sesiones: [] }; unidades.push(u); }
		return u;
	};
	for (const c of visibles) {
		if (c.plan) {
			const plan = nodoPlan.get(c.plan.id) ?? { id: c.plan.id, objetivo: planes?.planes.find(p => p.id === c.plan!.id)?.objetivo ?? c.plan.objetivo, sesiones: [], unidades: [] };
			nodoPlan.set(plan.id, plan);
			if (c.unidad) unidadEn(plan.unidades, c.unidad).sesiones.push(c); else plan.sesiones.push(c);
		} else if (c.unidad) {
			const u = sinPlan.get(c.unidad.id) ?? { id: c.unidad.id, titulo: c.unidad.titulo, sesiones: [] };
			sinPlan.set(u.id, u);
			u.sesiones.push(c);
		} else otras.push(c);
	}

	const ordenUnidades = (id: string) => planes?.planes.find(p => p.id === id)?.elementos.flatMap(e => (e.unidad ? [e.unidad.id] : [])) ?? [];
	return {
		planes: enOrden([...nodoPlan.values()], planes?.planes.map(p => p.id) ?? []).map(p => ({ ...p, unidades: enOrden(p.unidades, ordenUnidades(p.id)) })),
		unidadesSinPlan: enOrden([...sinPlan.values()], unidadesEnOrden(planes).map(u => u.id)),
		otras,
	};
}

const CLAVE_FILTROS = "estudio:barra:conversaciones";

/** Los selectores de la sección, recordados en este navegador como las secciones plegadas; lo desconocido (también
 * la antigua agrupación) se ignora y vuelve a su valor inicial. */
export function filtrosConversaciones(): FiltrosConversaciones {
	try {
		const g = JSON.parse(window.localStorage.getItem(CLAVE_FILTROS) ?? "{}") as Record<string, unknown>;
		if (typeof g !== "object" || g === null) return FILTROS_INICIALES;
		return {
			actividad: ACTIVIDADES.some(a => a.id === g.actividad) ? g.actividad as OrigenConversacion : "toda",
			fecha: FECHAS.find(f => f.id === g.fecha)?.id ?? "siempre",
		};
	} catch { return FILTROS_INICIALES; }
}

export function recordarFiltros(filtros: FiltrosConversaciones): void {
	try { window.localStorage.setItem(CLAVE_FILTROS, JSON.stringify(filtros)); } catch { /* sin almacenamiento, no se recuerda */ }
}

const CLAVE_PLEGADOS = "estudio:conversaciones:plegados";

/** Las claves de los grupos plegados en este navegador; por defecto, ninguno. */
export function plegadosGuardados(): Set<string> {
	try {
		const g: unknown = JSON.parse(window.localStorage.getItem(CLAVE_PLEGADOS) ?? "[]");
		return new Set(Array.isArray(g) ? g.filter((k): k is string => typeof k === "string") : []);
	} catch { return new Set(); }
}

export function recordarPlegados(plegados: ReadonlySet<string>): void {
	try { window.localStorage.setItem(CLAVE_PLEGADOS, JSON.stringify([...plegados])); } catch { /* sin almacenamiento, no se recuerda */ }
}
