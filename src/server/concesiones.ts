/**
 * Verificacion de concesiones (el otro extremo de electron/concesiones.cjs).
 *
 * Ampliar lo que el agente puede leer exige un gesto nativo del usuario. El proceso principal de Electron lo
 * convierte en una ficha firmada con una clave derivada del secreto de escritorio; el renderer nunca la ve
 * fabricada y una peticion HTTP, aunque lleve la cabecera de escritorio, no puede crearla. Aqui se comprueba
 * firma, version, tipo, caducidad y que el nonce no se haya canjeado antes.
 *
 * Sin secreto (modo navegador) no hay fichas: verificar lanza "no disponible" y las rutas responden 404.
 * El secreto se lee de LH_DESKTOP_API_SECRET en cada llamada y NO se borra de process.env (Next puede cargar
 * modulos en varios contextos y el segundo fallaria cerrado).
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { isAbsolute } from "node:path";
import { registrarDecision } from "../core/decision-seguridad.ts";

export type TipoConcesion = "chat-path" | "settings-folder" | "unrestrict" | "research-disclosure";

export interface PayloadConcesion {
	v: 1;
	kind: TipoConcesion;
	path?: string;
	chatId?: string;
	textHash?: string;
	exp: number;
	nonce: string;
}

export type CodigoConcesion = "no-disponible" | "invalida" | "caducada" | "tipo" | "reutilizada";

export class ErrorConcesion extends Error {
	constructor(readonly codigo: CodigoConcesion, mensaje: string) {
		super(mensaje);
		this.name = "ErrorConcesion";
	}
}

const MAX_BYTES_FICHA = 4 * 1024;
const MIN_SECRETO = 64;
const ID_DE_CHAT = /^[A-Za-z0-9_-]+$/;
const TIPOS: readonly TipoConcesion[] = ["chat-path", "settings-folder", "unrestrict", "research-disclosure"];

/** Nonces canjeados -> caducidad de su ficha. En globalThis: Next puede instanciar este modulo mas de una vez. */
const CLAVE_REGISTRO = Symbol.for("learnharness.concesiones.nonces");
function nonces(): Map<string, number> {
	const g = globalThis as Record<symbol, unknown>;
	return (g[CLAVE_REGISTRO] ??= new Map<string, number>()) as Map<string, number>;
}

function podarCaducados(ahora: number): void {
	for (const [nonce, exp] of nonces()) if (exp <= ahora) nonces().delete(nonce);
}

function secretoDeEscritorio(): string {
	const secreto = process.env.LH_DESKTOP_API_SECRET;
	if (!secreto || secreto.length < MIN_SECRETO) {
		throw new ErrorConcesion("no-disponible", "Las concesiones de acceso a ficheros no estan disponibles sin la aplicacion de escritorio.");
	}
	return secreto;
}

/** Hay secreto utilizable: las rutas de concesion existen. Falso en modo navegador. */
export function concesionesDisponibles(): boolean {
	const secreto = process.env.LH_DESKTOP_API_SECRET;
	return !!secreto && secreto.length >= MIN_SECRETO;
}

function invalida(): never {
	throw new ErrorConcesion("invalida", "Concesion no valida.");
}

function esPayload(valor: unknown): valor is PayloadConcesion {
	if (!valor || typeof valor !== "object" || Array.isArray(valor)) return false;
	const p = valor as Record<string, unknown>;
	if (p.v !== 1 || typeof p.kind !== "string" || !TIPOS.includes(p.kind as TipoConcesion)) return false;
	if (typeof p.exp !== "number" || !Number.isFinite(p.exp)) return false;
	if (typeof p.nonce !== "string" || p.nonce.length < 16 || p.nonce.length > 64) return false;
	if (p.path !== undefined && (typeof p.path !== "string" || !p.path || p.path.includes("\0") || !isAbsolute(p.path))) return false;
	if (p.chatId !== undefined && (typeof p.chatId !== "string" || !ID_DE_CHAT.test(p.chatId))) return false;
	if (p.textHash !== undefined && (typeof p.textHash !== "string" || !/^[0-9a-f]{64}$/.test(p.textHash))) return false;
	// Cada tipo lleva exactamente sus campos.
	const quiereRuta = p.kind === "chat-path" || p.kind === "settings-folder";
	if (quiereRuta !== (p.path !== undefined)) return false;
	if ((p.kind === "research-disclosure") !== (p.chatId !== undefined)) return false;
	if (p.textHash !== undefined && p.kind !== "research-disclosure") return false;
	return true;
}

/**
 * Comprueba una ficha y la CANJEA (un solo uso). Devuelve el payload o lanza ErrorConcesion.
 * Orden: tamano, formato, firma (tiempo constante), contenido, version/tipo, caducidad y, solo al final,
 * el nonce: una ficha rechazada por cualquier otro motivo no se quema.
 */
export function verificarConcesion(token: unknown, tipoEsperado: TipoConcesion): PayloadConcesion {
	try {
		const p = canjear(token, tipoEsperado);
		registrarDecision({ area: "concesion", decision: "concedida", motivo: "ficha-canjeada", tipo: p.kind, ...(p.path !== undefined ? { ruta: p.path } : {}), ...(p.chatId !== undefined ? { chat: p.chatId } : {}) });
		return p;
	} catch (error) {
		if (error instanceof ErrorConcesion) registrarDecision({ area: "concesion", decision: "denegada", motivo: error.codigo, tipo: tipoEsperado });
		throw error;
	}
}

function canjear(token: unknown, tipoEsperado: TipoConcesion): PayloadConcesion {
	const secreto = secretoDeEscritorio();
	if (typeof token !== "string" || token.length === 0 || Buffer.byteLength(token, "utf8") > MAX_BYTES_FICHA) invalida();
	const partes = (token as string).split(".");
	if (partes.length !== 2 || !partes[0] || !partes[1]) invalida();
	const [cuerpo, firma] = partes as [string, string];
	const clave = createHmac("sha256", secreto).update("lh-grant-v1").digest();
	const esperada = createHmac("sha256", clave).update(cuerpo).digest();
	const recibida = Buffer.from(firma, "base64url");
	if (recibida.length !== esperada.length || !timingSafeEqual(recibida, esperada)) invalida();
	let payload: unknown;
	try { payload = JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8")); }
	catch { return invalida(); }
	if (!esPayload(payload)) invalida();
	const p = payload as PayloadConcesion;
	if (p.kind !== tipoEsperado) throw new ErrorConcesion("tipo", "La concesion no es del tipo que exige esta operacion.");
	const ahora = Date.now();
	if (p.exp <= ahora) throw new ErrorConcesion("caducada", "La concesion ha caducado. Repite el gesto.");
	podarCaducados(ahora);
	if (nonces().has(p.nonce)) throw new ErrorConcesion("reutilizada", "Esta concesion ya se uso. Repite el gesto.");
	nonces().set(p.nonce, p.exp);
	return p;
}
