/**
 * Las secciones plegables de la barra lateral (ticket 01 de la segunda ronda) y su estado plegado, que se recuerda
 * en este navegador, como la página del lector (`documentos.ts`).
 */
/** «materiales» y «conversaciones» ya no son secciones (pasaron a la navegación); si quedaron guardadas, se ignoran al leer. */
export const SECCIONES = ["favoritos"] as const;
export type IdSeccion = typeof SECCIONES[number];

const CLAVE_PLEGADAS = "estudio:barra:plegadas";

export function seccionesPlegadas(): IdSeccion[] {
	try {
		const guardado: unknown = JSON.parse(window.localStorage.getItem(CLAVE_PLEGADAS) ?? "[]");
		return Array.isArray(guardado) ? SECCIONES.filter(s => guardado.includes(s)) : [];
	} catch { return []; }
}

export function recordarPlegadas(plegadas: readonly IdSeccion[]): void {
	try { window.localStorage.setItem(CLAVE_PLEGADAS, JSON.stringify(plegadas)); } catch { /* sin almacenamiento, no se recuerda */ }
}

const CLAVE_PLANES = "estudio:barra:planes";

/** Qué planes del árbol de la barra están desplegados o plegados por decisión de quien estudia; el que no está, por defecto
 * (el primero, desplegado). */
export function planesDesplegados(): Record<string, boolean> {
	try {
		const guardado: unknown = JSON.parse(window.localStorage.getItem(CLAVE_PLANES) ?? "{}");
		if (typeof guardado !== "object" || guardado === null || Array.isArray(guardado)) return {};
		return Object.fromEntries(Object.entries(guardado).filter(([, v]) => typeof v === "boolean"));
	} catch { return {}; }
}

export function recordarPlanesDesplegados(estado: Record<string, boolean>): void {
	try { window.localStorage.setItem(CLAVE_PLANES, JSON.stringify(estado)); } catch { /* sin almacenamiento, no se recuerda */ }
}
