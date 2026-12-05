"use client";

import { usePathname } from "next/navigation";

/**
 * Cliente de las concesiones de lectura de ficheros (H1/H3).
 *
 * El proceso principal convierte un gesto nativo (selector, arrastre, dialogo) en una ficha firmada
 * ({path, token}); aqui se canjea por HTTP para que la ruta quede concedida a UNA conversacion. Sin ficha
 * valida el servidor no amplia nada, asi que insertar la ruta en el borrador no basta: la ruta solo se
 * inserta cuando el canje funciono, o se guarda como pendiente hasta que la conversacion exista.
 */

export interface FichaDeRuta { path: string; token: string }
export interface ConcesionDeChat { ruta: string; tipo: "archivo" | "carpeta"; concedida: string }

/** Lo que el alumno puede entender y accionar: una ficha caduca (30 min) o se usa una sola vez. */
export class ErrorConcesiones extends Error {
	constructor(mensaje: string) {
		super(mensaje);
		this.name = "ErrorConcesiones";
	}
}

export const AVISO_VOLVER_A_ADJUNTAR = "No se pudo dar acceso a los archivos adjuntos (el permiso caducó o ya se usó). Adjúntalos de nuevo y vuelve a enviar.";
const AVISO_NO_CONCEDIDO = "No se pudo dar acceso a los archivos adjuntos. Inténtalo de nuevo.";

/** Tope de fichas por canje del servidor (src/server/acceso-archivos.ts). */
const FICHAS_POR_CANJE = 20;
/** La ficha de chat dura 30 min (electron/concesiones.cjs); se descarta un minuto antes para no canjear una moribunda. */
const VIGENCIA_LOCAL_MS = 29 * 60 * 1000;

const ID_DE_CHAT = /^[A-Za-z0-9_-]+$/;

/** El id de la conversacion abierta en una ruta de la app, o null (inicio, borrador `/chat/new`, otras secciones). */
export function idDeChatEnRuta(ruta: string | null | undefined): string | null {
	const coincide = /^\/chat\/([^/]+)\/?$/.exec(ruta ?? "");
	const id = coincide?.[1];
	return id && id !== "new" && ID_DE_CHAT.test(id) ? id : null;
}

/** La conversacion de la pagina actual (null si no hay una: la ficha queda con el borrador). */
export function useIdDeChatActual(): string | null {
	return idDeChatEnRuta(usePathname());
}

function rutaDeConcesiones(chatId: string): string {
	return `/api/chats/${encodeURIComponent(chatId)}/concesiones`;
}

async function canjear(chatId: string, fichas: readonly FichaDeRuta[], fetchLike: typeof fetch): Promise<void> {
	for (let i = 0; i < fichas.length; i += FICHAS_POR_CANJE) {
		const respuesta = await fetchLike(rutaDeConcesiones(chatId), {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ tokens: fichas.slice(i, i + FICHAS_POR_CANJE).map((f) => f.token) }),
		});
		if (respuesta.ok) continue;
		const cuerpo = await respuesta.json().catch(() => null) as { code?: unknown } | null;
		throw new ErrorConcesiones(cuerpo?.code === "caducada" || cuerpo?.code === "reutilizada" ? AVISO_VOLVER_A_ADJUNTAR : AVISO_NO_CONCEDIDO);
	}
}

/** Canje inmediato en una conversacion que ya existe. Lanza ErrorConcesiones si falla (la ruta no debe insertarse). */
export async function canjearFichasEnChat(chatId: string, fichas: readonly FichaDeRuta[], fetchLike: typeof fetch = fetch): Promise<void> {
	if (fichas.length === 0) return;
	try { await canjear(chatId, fichas, fetchLike); }
	catch (error) { throw error instanceof ErrorConcesiones ? error : new ErrorConcesiones(AVISO_NO_CONCEDIDO); }
}

// ─── Fichas del borrador (todavia no hay conversacion) ───────────────────────

interface Pendiente { token: string; en: number }
const pendientes = new Map<string, Pendiente>();
/** Rutas cuyo canje fallo o caduco: el borrador no se envia mientras siga nombrandolas. */
const perdidas = new Set<string>();

/** Guarda las fichas de un borrador sin conversacion; volver a adjuntar una ruta sustituye su ficha y la rehabilita. */
export function guardarFichasPendientes(fichas: readonly FichaDeRuta[]): void {
	const ahora = Date.now();
	for (const { path, token } of fichas) {
		pendientes.set(path, { token, en: ahora });
		perdidas.delete(path);
	}
}

function descartarCaducadas(): void {
	const limite = Date.now() - VIGENCIA_LOCAL_MS;
	for (const [ruta, { en }] of pendientes) if (en <= limite) { pendientes.delete(ruta); perdidas.add(ruta); }
}

/**
 * Canjea en la conversacion recien creada las fichas de las rutas que el borrador sigue nombrando. Se llama ANTES
 * de entregar el primer mensaje. Lanza ErrorConcesiones, sin enviar nada, si alguna ruta del texto no se pudo
 * conceder (caducada, ya usada o rechazada): el alumno vuelve a adjuntarla. Las fichas de rutas que ya no estan en
 * el texto no se canjean.
 */
export async function canjearFichasPendientes(chatId: string, texto: string, fetchLike: typeof fetch = fetch): Promise<void> {
	descartarCaducadas();
	if ([...perdidas].some((ruta) => texto.includes(ruta))) throw new ErrorConcesiones(AVISO_VOLVER_A_ADJUNTAR);
	const usadas = [...pendientes].filter(([ruta]) => texto.includes(ruta));
	if (usadas.length > 0) {
		const fichas = usadas.map(([path, { token }]) => ({ path, token }));
		try { await canjear(chatId, fichas, fetchLike); }
		catch (error) {
			// Un canje fallido quema las fichas del servidor: ya no valen.
			for (const [ruta] of usadas) { pendientes.delete(ruta); perdidas.add(ruta); }
			throw error instanceof ErrorConcesiones ? error : new ErrorConcesiones(AVISO_NO_CONCEDIDO);
		}
		for (const [ruta] of usadas) pendientes.delete(ruta);
	}
	perdidas.clear();
}

/**
 * Adjunta lo que devolvio el gesto nativo: con conversacion, canje inmediato; sin ella, fichas con el borrador.
 * Lanza ErrorConcesiones si el canje falla.
 */
export async function adjuntarFichas(chatId: string | null, fichas: readonly FichaDeRuta[], fetchLike: typeof fetch = fetch): Promise<void> {
	if (chatId) await canjearFichasEnChat(chatId, fichas, fetchLike);
	else guardarFichasPendientes(fichas);
}

// ─── Revocacion ───────────────────────────────────────────────────────────────

export async function listarConcesionesDeChat(chatId: string, fetchLike: typeof fetch = fetch): Promise<ConcesionDeChat[]> {
	const respuesta = await fetchLike(rutaDeConcesiones(chatId), { cache: "no-store" });
	if (!respuesta.ok) throw new Error("No se pudo leer la lista.");
	const cuerpo = await respuesta.json() as { concesiones?: ConcesionDeChat[] };
	return Array.isArray(cuerpo.concesiones) ? cuerpo.concesiones : [];
}

/** Revocar estrecha: sin ficha. Devuelve la lista que queda. */
export async function revocarConcesionDeChat(chatId: string, ruta: string, fetchLike: typeof fetch = fetch): Promise<ConcesionDeChat[]> {
	const respuesta = await fetchLike(rutaDeConcesiones(chatId), {
		method: "DELETE",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ ruta }),
	});
	if (!respuesta.ok) throw new Error("No se pudo quitar el permiso.");
	const cuerpo = await respuesta.json() as { concesiones?: ConcesionDeChat[] };
	return Array.isArray(cuerpo.concesiones) ? cuerpo.concesiones : [];
}

// ─── Investigar en internet con datos privados (H1) ──────────────────────────

/** Estado de la conversacion: `datosPrivados` = el tutor leyo archivos; `concedida` = el alumno permitio investigar. */
export interface EstadoDivulgacion { datosPrivados: boolean; concedida?: string; gestoNativo: boolean }

function rutaDeDivulgacion(chatId: string): string {
	return `/api/chats/${encodeURIComponent(chatId)}/divulgacion`;
}

async function estadoDeRespuesta(respuesta: Response, fallo: string): Promise<EstadoDivulgacion> {
	if (!respuesta.ok) throw new Error(fallo);
	const cuerpo = await respuesta.json() as Partial<EstadoDivulgacion>;
	return {
		datosPrivados: cuerpo.datosPrivados === true,
		...(typeof cuerpo.concedida === "string" ? { concedida: cuerpo.concedida } : {}),
		gestoNativo: cuerpo.gestoNativo === true,
	};
}

export async function leerDivulgacion(chatId: string, fetchLike: typeof fetch = fetch): Promise<EstadoDivulgacion> {
	return estadoDeRespuesta(await fetchLike(rutaDeDivulgacion(chatId), { cache: "no-store" }), "No se pudo leer el estado.");
}

/**
 * Concede el permiso de investigar en esta conversacion. Con el puente de escritorio el permiso nace de un dialogo
 * nativo (ficha firmada por el proceso principal); cancelarlo no cambia nada (devuelve null). Sin puente solo vale
 * en modo navegador, donde el servidor acepta el POST sin ficha.
 */
export async function permitirDivulgacion(chatId: string, gestoNativo: boolean, fetchLike: typeof fetch = fetch): Promise<EstadoDivulgacion | null> {
	const pedir = window.lh?.permitirInvestigar;
	let cuerpo: { token: string } | undefined;
	if (pedir) {
		const ficha = await pedir(chatId);
		if (ficha === null) return null;
		cuerpo = { token: ficha.token };
	} else if (gestoNativo) {
		throw new ErrorConcesiones("Permitir la investigación requiere la aplicación de escritorio.");
	}
	const respuesta = await fetchLike(rutaDeDivulgacion(chatId), {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(cuerpo ?? {}),
	});
	if (!respuesta.ok) {
		const error = await respuesta.clone().json().catch(() => null) as { code?: unknown } | null;
		throw new ErrorConcesiones(error?.code === "caducada" || error?.code === "reutilizada"
			? "El permiso caducó antes de guardarse. Inténtalo de nuevo."
			: "No se pudo permitir la investigación. Inténtalo de nuevo.");
	}
	return estadoDeRespuesta(respuesta, "No se pudo permitir la investigación.");
}

/** Quitar el permiso estrecha: sin ficha. */
export async function quitarDivulgacion(chatId: string, fetchLike: typeof fetch = fetch): Promise<EstadoDivulgacion> {
	return estadoDeRespuesta(await fetchLike(rutaDeDivulgacion(chatId), { method: "DELETE" }), "No se pudo quitar el permiso.");
}
