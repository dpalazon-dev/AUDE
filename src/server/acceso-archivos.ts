/**
 * Concesiones de acceso a ficheros por HTTP (H1/H3): el lado servidor de lo que el usuario concede con un gesto
 * nativo (selector de ficheros, dialogo de confirmacion de Electron).
 *
 * AMPLIAR autoridad (adjuntar una ruta a un chat, anadir una carpeta global, quitar la restriccion) exige una
 * ficha firmada por el proceso principal (src/server/concesiones.ts): una peticion con la cabecera de escritorio
 * no basta, porque cualquier fetch del renderer la lleva. ESTRECHAR (revocar, quitar una carpeta, restringir) no
 * necesita ficha. Sin secreto de escritorio (modo navegador) las rutas con ficha responden 404.
 *
 * Toda ruta pasa por la misma validacion que las herramientas (realpathConcedible) antes de guardarse, y lo
 * que se guarda es su realpath.
 */

import fs from "node:fs";
import type { ConcesionChat } from "../core/contracts.ts";
import { registrarDecision } from "../core/decision-seguridad.ts";
import type { AgentSettings } from "../core/settings.ts";
import { comparisonPath } from "../agent/tools/file-access.ts";
import { realpathConcedible } from "../agent/tools/fs-shared.ts";
import { chatStore } from "../store/chats.ts";
import { readFileAccessSettings, readSettings, writeSettings } from "../store/settings.ts";
import { ErrorConcesion, concesionesDisponibles, verificarConcesion } from "./concesiones.ts";
import { browserOnlyMode } from "./desktop-access.ts";
import { expandFolder } from "./file-access.ts";

/** Error con el estado HTTP con el que debe responder la ruta. */
export class ErrorAcceso extends Error {
	constructor(readonly status: number, mensaje: string) {
		super(mensaje);
		this.name = "ErrorAcceso";
	}
}

const MAX_FICHAS = 20;
const SIN_STORE = { "Cache-Control": "no-store" };

export function json(body: unknown, status = 200): Response {
	return Response.json(body, { status, headers: SIN_STORE });
}

/** Ejecuta un manejador y traduce ErrorAcceso / ErrorConcesion a JSON con su estado. */
export async function conRespuesta(manejador: () => Promise<Response> | Response): Promise<Response> {
	try { return await manejador(); }
	catch (error) {
		if (error instanceof ErrorAcceso) return json({ error: error.message }, error.status);
		if (error instanceof ErrorConcesion) return json({ error: error.message, code: error.codigo }, error.codigo === "no-disponible" ? 404 : 403);
		console.error("[acceso-archivos]", error);
		return json({ error: "No se pudo completar la operacion." }, 500);
	}
}

/** El cuerpo JSON como objeto, o 400. */
export async function cuerpoJson(request: Request): Promise<Record<string, unknown>> {
	const body = await request.json().catch(() => null) as unknown;
	if (!body || typeof body !== "object" || Array.isArray(body)) throw new ErrorAcceso(400, "Invalid JSON body");
	return body as Record<string, unknown>;
}

/** Las rutas con ficha no existen sin secreto de escritorio (modo navegador). */
function exigirConcesiones(): void {
	if (!concesionesDisponibles()) throw new ErrorAcceso(404, "No disponible: las concesiones de acceso a ficheros requieren la aplicacion de escritorio.");
}

function ficha(valor: unknown): string {
	if (typeof valor !== "string" || valor === "") throw new ErrorAcceso(400, "token must be a non-empty string");
	return valor;
}

/** realpath validado de una ruta elegida por el usuario, y si es archivo o carpeta. Denegar = 403, no existe = 400. */
function rutaConcedida(raw: string): { real: string; tipo: ConcesionChat["tipo"] } {
	let real: string;
	try { real = realpathConcedible(raw); }
	catch (error) {
		const mensaje = error instanceof Error ? error.message : String(error);
		throw new ErrorAcceso(mensaje.startsWith("Access denied") ? 403 : 400, mensaje);
	}
	let stat: fs.Stats;
	try { stat = fs.statSync(/* turbopackIgnore: true */ real); }
	catch { throw new ErrorAcceso(400, "La ruta no existe o no se puede leer."); }
	if (stat.isDirectory()) return { real, tipo: "carpeta" };
	if (stat.isFile()) return { real, tipo: "archivo" };
	throw new ErrorAcceso(400, "Solo se pueden conceder archivos o carpetas.");
}

export function exigirChat(chatId: string): void {
	if (!/^[A-Za-z0-9_-]+$/.test(chatId) || !chatStore.getChat(chatId)) throw new ErrorAcceso(404, "Not found");
}

// ─── Conversacion ────────────────────────────────────────────────────────────

export function listarConcesionesDelChat(chatId: string): ConcesionChat[] {
	exigirChat(chatId);
	return chatStore.listFileGrants(chatId);
}

/** Canjea las fichas "chat-path" y adjunta cada ruta a la conversacion. Todo o nada: si algo falla no se guarda nada
 *  (las fichas ya canjeadas se queman; el gesto se repite). */
export function concederRutasAlChat(chatId: string, fichas: unknown): ConcesionChat[] {
	exigirChat(chatId);
	exigirConcesiones();
	if (!Array.isArray(fichas) || fichas.length === 0 || fichas.length > MAX_FICHAS) throw new ErrorAcceso(400, `tokens must be an array of 1 to ${MAX_FICHAS} strings`);
	const rutas = fichas.map((valor) => verificarConcesion(ficha(valor), "chat-path").path!);
	const concedidas = rutas.map((ruta) => rutaConcedida(ruta));
	const instante = new Date().toISOString();
	let lista = chatStore.listFileGrants(chatId);
	for (const { real, tipo } of concedidas) lista = chatStore.addFileGrant(chatId, { ruta: real, tipo, concedida: instante });
	return lista;
}

/** Revocar estrecha: sin ficha. */
export function revocarConcesionDelChat(chatId: string, ruta: unknown): ConcesionChat[] {
	exigirChat(chatId);
	if (typeof ruta !== "string" || ruta === "") throw new ErrorAcceso(400, "ruta must be a non-empty string");
	const guardada = chatStore.listFileGrants(chatId).find((entrada) => comparisonPath(entrada.ruta) === comparisonPath(ruta));
	if (!guardada) throw new ErrorAcceso(404, "No hay una concesion para esa ruta.");
	registrarDecision({ area: "concesion", decision: "revocada", motivo: "revocada-por-el-alumno", tipo: "chat-path", ruta: guardada.ruta, chat: chatId });
	return chatStore.removeFileGrant(chatId, guardada.ruta);
}

// ─── Ajustes globales ────────────────────────────────────────────────────────

export interface EstadoAccesoArchivos {
	restricted: boolean;
	folders: string[];
	/** `restricted:false` explicito: el agente lee todo el disco del usuario (aviso permanente en Ajustes). */
	sinRestriccion: boolean;
	/** Hay secreto de escritorio: las rutas con ficha existen. */
	concesionesDisponibles: boolean;
	/** Configuracion ilegible: el acceso esta bloqueado hasta repararla. */
	error?: string;
}

export function estadoAccesoArchivos(): EstadoAccesoArchivos {
	const actual = readFileAccessSettings();
	if (!actual.ok) return { restricted: true, folders: [], sinRestriccion: false, concesionesDisponibles: concesionesDisponibles(), error: actual.error };
	return {
		restricted: actual.settings.restricted,
		folders: actual.settings.folders,
		sinRestriccion: !actual.settings.restricted,
		concesionesDisponibles: concesionesDisponibles(),
	};
}

/** Guarda fileAccess conservando el resto del registro. Una configuracion ilegible se trata como la de por defecto
 *  (restringida, sin carpetas): escribir una politica valida es justo lo que la repara. */
function guardarAcceso(cambio: (actual: { restricted: boolean; folders: string[] }) => { restricted: boolean; folders: string[] }): EstadoAccesoArchivos {
	const lectura = readFileAccessSettings();
	const actual = lectura.ok ? lectura.settings : { restricted: true, folders: [] as string[] };
	const record = readSettings() ?? { version: 1 };
	const agent: AgentSettings = { ...record.agent, fileAccess: cambio(actual) };
	writeSettings({ ...record, agent });
	return estadoAccesoArchivos();
}

const mismaCarpeta = (a: string, b: string): boolean => {
	try { return comparisonPath(expandFolder(a)) === comparisonPath(expandFolder(b)); }
	catch { return a === b; }
};

/** Canjea una ficha "settings-folder" y anade la carpeta (su realpath) a Ajustes. */
export function anadirCarpetaGlobal(fichaDeCarpeta: unknown): EstadoAccesoArchivos {
	exigirConcesiones();
	const ruta = verificarConcesion(ficha(fichaDeCarpeta), "settings-folder").path!;
	const { real, tipo } = rutaConcedida(ruta);
	if (tipo !== "carpeta") throw new ErrorAcceso(400, "La ruta no es una carpeta.");
	return guardarAcceso((actual) => ({
		restricted: actual.restricted,
		folders: actual.folders.some((carpeta) => mismaCarpeta(carpeta, real)) ? actual.folders : [...actual.folders, real],
	}));
}

/** Quitar una carpeta estrecha: sin ficha. */
export function quitarCarpetaGlobal(carpeta: unknown): EstadoAccesoArchivos {
	if (typeof carpeta !== "string" || carpeta === "") throw new ErrorAcceso(400, "carpeta must be a non-empty string");
	const actual = readFileAccessSettings();
	if (!actual.ok || !actual.settings.folders.some((entrada) => mismaCarpeta(entrada, carpeta))) throw new ErrorAcceso(404, "Esa carpeta no esta en la lista.");
	registrarDecision({ area: "concesion", decision: "revocada", motivo: "revocada-por-el-alumno", tipo: "settings-folder", ruta: carpeta });
	return guardarAcceso((previo) => ({ restricted: previo.restricted, folders: previo.folders.filter((entrada) => !mismaCarpeta(entrada, carpeta)) }));
}

/** Canjea una ficha "unrestrict": restricted:false (el aviso permanente lo muestra la UI). Conserva la lista de carpetas. */
export function quitarRestriccion(fichaDeConfirmacion: unknown): EstadoAccesoArchivos {
	exigirConcesiones();
	verificarConcesion(ficha(fichaDeConfirmacion), "unrestrict");
	return guardarAcceso((actual) => ({ restricted: false, folders: actual.folders }));
}

/** Restringir estrecha: sin ficha. */
export function restringir(): EstadoAccesoArchivos {
	registrarDecision({ area: "concesion", decision: "revocada", motivo: "restriccion-activada", tipo: "unrestrict" });
	return guardarAcceso((actual) => ({ restricted: true, folders: actual.folders }));
}

// ─── Escritura generica de Ajustes ──────────────────────────────────────────

/**
 * La escritura generica de Ajustes (PUT /api/settings/agent) NO puede ampliar el acceso: quitar la restriccion o
 * anadir una carpeta exige una ficha. Devuelve el motivo del rechazo, o undefined si el cambio estrecha o no cambia
 * nada. En modo navegador (sin secreto, modelo de confianza documentado) se permite como siempre.
 */
export function ampliacionDeAccesoRechazada(
	previo: { restricted: boolean; folders: readonly string[] } | undefined,
	siguiente: { restricted: boolean; folders: readonly string[] } | undefined,
): string | undefined {
	if (browserOnlyMode()) return undefined;
	const antes = previo ?? { restricted: true, folders: [] };
	const despues = siguiente ?? { restricted: true, folders: [] };
	const amplia = (antes.restricted && !despues.restricted) || despues.folders.some((carpeta) => !antes.folders.includes(carpeta));
	if (!amplia) return undefined;
	registrarDecision({ area: "ajustes", decision: "denegada", motivo: "ampliacion-por-ajustes", tipo: antes.restricted && !despues.restricted ? "unrestrict" : "settings-folder" });
	return "Widening file access is not allowed through the settings API. Use the native file-access flow in Settings " +
		"(folders: POST /api/acceso-archivos/carpetas, unrestricted: POST /api/acceso-archivos/amplio).";
}

