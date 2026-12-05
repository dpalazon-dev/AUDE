/**
 * Divulgacion de la investigacion en internet por conversacion (H1): el lado servidor del permiso que el alumno
 * concede con un gesto nativo, y el estado que consultan el job `research` y la interfaz.
 *
 * Una conversacion queda marcada con «datos privados» cuando una herramienta de ficheros devuelve un resultado
 * correcto (agent/tools/concesiones-chat.ts). Marcada y sin permiso, `research` no se despacha. CONCEDER el
 * permiso (ampliar lo que puede salir) exige una ficha "research-disclosure" firmada por el proceso principal
 * tras un dialogo nativo, ligada al chat de la ruta; QUITARLO estrecha y no necesita ficha.
 *
 * Modo navegador (sin secreto de escritorio): no hay proceso principal que firme, asi que el permiso se concede
 * con un POST sin ficha. Es el modelo de confianza documentado del modo navegador, igual que el resto de la API.
 */

import { registrarDecision } from "../core/decision-seguridad.ts";
import { chatStore } from "../store/chats.ts";
import { verificarConcesion, concesionesDisponibles } from "./concesiones.ts";
import { ErrorAcceso, exigirChat } from "./acceso-archivos.ts";
import { browserOnlyMode } from "./desktop-access.ts";
import type { EstadoDivulgacion } from "../agent/tools/divulgacion.ts";

/** Herramientas cuyo resultado correcto en un registro anterior a la marca prueba que se leyeron ficheros. */
const LECTURAS: ReadonlySet<string> = new Set(["read", "ls", "find", "grep", "show_image", "pdf"]);

function leyoFicheros(mensajes: readonly unknown[]): boolean {
	return mensajes.some((m) => {
		const r = m as { role?: unknown; toolName?: unknown; isError?: unknown } | null;
		return r?.role === "toolResult" && r.isError !== true && typeof r.toolName === "string" && LECTURAS.has(r.toolName);
	});
}

/**
 * Estado de la conversacion para el agente. Los registros anteriores a la marca no la tienen: si su historial
 * contiene una lectura correcta se marcan ahora (la marca es pegajosa), para que no sean un atajo.
 */
export function estadoDeDivulgacionDelChat(chatId: string): EstadoDivulgacion {
	const actual = chatStore.researchDisclosure(chatId);
	let datosPrivados = actual.privateData;
	if (!datosPrivados) {
		const registro = chatStore.getChat(chatId);
		if (registro && leyoFicheros(registro.messages)) {
			chatStore.markPrivateData(chatId);
			datosPrivados = true;
		}
	}
	return { datosPrivados, investigacionConcedida: actual.granted !== undefined };
}

export interface EstadoDivulgacionHttp {
	/** La conversacion contiene datos privados (el tutor leyo archivos). */
	datosPrivados: boolean;
	/** El alumno permitio investigar en internet (ISO), o ausente. */
	concedida?: string;
	/** Hay proceso principal que firme: el permiso se concede con un dialogo nativo. Falso en modo navegador. */
	gestoNativo: boolean;
}

export function estadoDeDivulgacionHttp(chatId: string): EstadoDivulgacionHttp {
	exigirChat(chatId);
	const { datosPrivados } = estadoDeDivulgacionDelChat(chatId);
	const { granted } = chatStore.researchDisclosure(chatId);
	return { datosPrivados, ...(granted !== undefined ? { concedida: granted } : {}), gestoNativo: concesionesDisponibles() };
}

/** Concede el permiso. Con secreto de escritorio exige la ficha del chat de la ruta; sin el, solo el modo navegador la omite. */
export function concederDivulgacion(chatId: string, ficha: unknown): EstadoDivulgacionHttp {
	exigirChat(chatId);
	if (concesionesDisponibles()) {
		if (typeof ficha !== "string" || ficha === "") throw new ErrorAcceso(400, "token must be a non-empty string");
		const { chatId: delChat } = verificarConcesion(ficha, "research-disclosure");
		if (delChat !== chatId) {
			registrarDecision({ area: "concesion", decision: "denegada", motivo: "chat-distinto", tipo: "research-disclosure", chat: chatId });
			throw new ErrorAcceso(403, "La concesion es de otra conversacion.");
		}
	} else if (!browserOnlyMode()) {
		throw new ErrorAcceso(404, "No disponible: el permiso de investigar requiere la aplicacion de escritorio.");
	} else {
		// Sin ficha del proceso principal: lo unico que concede es el modelo de confianza del modo navegador.
		registrarDecision({ area: "concesion", decision: "concedida", motivo: "modo-navegador", tipo: "research-disclosure", chat: chatId });
	}
	chatStore.setResearchDisclosure(chatId, new Date().toISOString());
	return estadoDeDivulgacionHttp(chatId);
}

/** Quitar el permiso estrecha: sin ficha. */
export function revocarDivulgacion(chatId: string): EstadoDivulgacionHttp {
	exigirChat(chatId);
	registrarDecision({ area: "concesion", decision: "revocada", motivo: "revocada-por-el-alumno", tipo: "research-disclosure", chat: chatId });
	chatStore.setResearchDisclosure(chatId, null);
	return estadoDeDivulgacionHttp(chatId);
}
