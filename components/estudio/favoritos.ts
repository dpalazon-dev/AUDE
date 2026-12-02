/**
 * Los favoritos de la barra lateral: planes, documentos y cuadernos que quien estudia marca para tenerlos a mano. Son una
 * preferencia de este navegador (`estudio:favoritos`), como las secciones plegadas (`secciones.ts`); no son datos
 * de Estudio. Cada favorito guarda su título para pintarse sin esperar a las lecturas.
 */
import { useCallback, useEffect, useState } from "react";

export type TipoFavorito = "plan" | "documento" | "cuaderno";
export interface Favorito { tipo: TipoFavorito; id: string; titulo: string }

const CLAVE_FAVORITOS = "estudio:favoritos";
const EVENTO = "estudio:favoritos-cambiados";
const TIPOS: readonly TipoFavorito[] = ["plan", "documento", "cuaderno"];

export function favoritos(): Favorito[] {
	try {
		const guardado: unknown = JSON.parse(window.localStorage.getItem(CLAVE_FAVORITOS) ?? "[]");
		if (!Array.isArray(guardado)) return [];
		return guardado.filter((f): f is Favorito =>
			typeof f === "object" && f !== null && TIPOS.includes((f as Favorito).tipo)
			&& typeof (f as Favorito).id === "string" && typeof (f as Favorito).titulo === "string");
	} catch { return []; }
}

export function recordarFavoritos(lista: readonly Favorito[]): void {
	try { window.localStorage.setItem(CLAVE_FAVORITOS, JSON.stringify(lista)); } catch { /* sin almacenamiento, no se recuerda */ }
	try { window.dispatchEvent(new Event(EVENTO)); } catch { /* sin ventana (render de servidor) */ }
}

export const esFavorito = (lista: readonly Favorito[], tipo: TipoFavorito, id: string) => lista.some(f => f.tipo === tipo && f.id === id);

/** Añade el elemento a favoritos, o lo quita si ya lo era. Devuelve la lista resultante. */
export function alternarFavorito(f: Favorito): Favorito[] {
	const actuales = favoritos();
	const siguiente = esFavorito(actuales, f.tipo, f.id) ? actuales.filter(x => !(x.tipo === f.tipo && x.id === f.id)) : [...actuales, f];
	recordarFavoritos(siguiente);
	return siguiente;
}

/** A dónde lleva cada favorito. */
export const rutaFavorito = (f: Pick<Favorito, "tipo" | "id">) =>
	f.tipo === "plan" ? `/plan/${f.id}` : f.tipo === "documento" ? `/biblioteca/${f.id}` : `/cuadernos/${f.id}`;

/** Los favoritos, al día con los cambios hechos desde cualquier pieza (o pestaña) de la app. Se leen al montar: el
 * servidor no ve el almacenamiento. */
export function useFavoritos(): { favoritos: Favorito[]; alternar(f: Favorito): void } {
	const [lista, setLista] = useState<Favorito[]>([]);
	useEffect(() => {
		const leer = () => setLista(favoritos());
		leer();
		window.addEventListener(EVENTO, leer);
		window.addEventListener("storage", leer);
		return () => { window.removeEventListener(EVENTO, leer); window.removeEventListener("storage", leer); };
	}, []);
	const alternar = useCallback((f: Favorito) => { setLista(alternarFavorito(f)); }, []);
	return { favoritos: lista, alternar };
}
