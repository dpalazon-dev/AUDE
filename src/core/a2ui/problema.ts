/**
 * Plantilla del componente `Problema` del catálogo `nucleo` (ADR 0008, ticket 20): el problema de una sesión de práctica
 * (`problem`), con sus intentos y su conclusión. Pura y determinista, sin React ni zod, como `Pregunta` y `Explicacion`:
 * la usan el servidor (la resuelta, en el `details` del resultado de `conclude`; y la validación de cada intento) y el
 * cliente (la pendiente, derivada de los argumentos de `problem` más el problema activo; y la resuelta de las
 * conversaciones antiguas, derivada de la transcripción).
 *
 * `problem` no es una llamada pendiente: su resultado es un acuse inmediato y el problema sigue activo hasta `conclude`.
 * Cada intento es un marcador `practice-thinking` que abre un turno; por eso la superficie vive varios turnos y su
 * `surfaceId` es el `toolCallId` de la llamada `problem` (ADR 0008, «Superficies de varios turnos»). La solución del
 * tutor (`modelSolution`) no viaja nunca en la superficie: queda en la traza de `conclude`.
 */

import type { ImageContent } from "@earendil-works/pi-ai";
import {
	activeProblemOf,
	cleanToolCallIds,
	PRACTICE_CONCLUDE_TOOL,
	PRACTICE_PROBLEM_TOOL,
	type LhMarkerMessage,
	type LhMessage,
} from "../native-messages.ts";
import { A2uiActionError, NUCLEO_CATALOG_ID, surfaceOfDetails, type A2uiActionMessage, type A2uiCreateSurface } from "./protocolo.ts";
import { MAX_TEXTO_PREGUNTA } from "./pregunta.ts";

/** El nombre de la acción de `Problema` que entrega un intento y abre turno con el tutor. */
export const PROBLEMA_INTENTAR = "intentar";

/** La clave del almacén de borradores de la sesión para lo que quien estudia lleva escrito en el problema activo (la de una pregunta pendiente es
 *  su propia clave): por llamada `problem`, para que sobreviva a navegar y volver. */
export const claveDeBorradorDeProblema = (problemCallId: string) => `problema:${problemCallId}`;

/** Un intento de quien estudia: su razonamiento y cuántas imágenes (dibujos) adjuntó. Las imágenes no viajan en la superficie. */
export interface IntentoDeProblema {
	texto: string;
	imagenes?: number;
}

/** El enunciado de la llamada `problem`; vacío si falta (la superficie se pinta igual: nunca queda un problema sin campo). */
function enunciadoDe(rawInput: unknown): string {
	const statement = (rawInput as { statement?: unknown } | null | undefined)?.statement;
	return typeof statement === "string" ? statement : "";
}

/** Superficie PENDIENTE: el enunciado y la acción `intentar`. Nunca lleva la solución comprometida. */
export function problemaPendiente(toolCallId: string, rawInput: unknown): A2uiCreateSurface {
	return {
		version: "1.0",
		createSurface: {
			surfaceId: toolCallId,
			catalogId: NUCLEO_CATALOG_ID,
			components: [
				{
					id: "root",
					component: "Problema",
					estado: "pendiente",
					enunciado: enunciadoDe(rawInput),
					intento: { "@path": "/intento" },
					legible: { "@path": "/legible" },
					intentar: {
						event: {
							name: PROBLEMA_INTENTAR,
							userMessage: { "@path": "/legible" },
							context: { texto: { "@path": "/intento" } },
						},
					},
				},
			],
			dataModel: { intento: "", legible: "" },
		},
	};
}

/** Superficie RESUELTA: mismo `surfaceId`, con el resultado y los intentos en línea. */
export function problemaResuelta(toolCallId: string, rawInput: unknown, resultado: string, intentos: readonly IntentoDeProblema[]): A2uiCreateSurface {
	return {
		version: "1.0",
		createSurface: {
			surfaceId: toolCallId,
			catalogId: NUCLEO_CATALOG_ID,
			components: [
				{
					id: "root",
					component: "Problema",
					estado: "resuelta",
					enunciado: enunciadoDe(rawInput),
					resultado: { resultado, intentos: intentos.map((i) => ({ ...i })) },
				},
			],
			dataModel: {},
		},
	};
}

function intentoDeMarcador(marker: LhMarkerMessage): IntentoDeProblema {
	const d = marker.details as { text?: unknown; images?: unknown } | null;
	const imagenes = Array.isArray(d?.images) ? d.images.length : 0;
	return { texto: typeof d?.text === "string" ? d.text : "", ...(imagenes > 0 ? { imagenes } : {}) };
}

function esIntentoDe(m: LhMessage, problemCallId: string): boolean {
	if ((m as { role?: string }).role !== "custom") return false;
	const marker = m as LhMarkerMessage;
	return marker.customType === "practice-thinking" && (marker.details as { problemCallId?: unknown } | null)?.problemCallId === problemCallId;
}

/** Los intentos registrados de un problema, en orden. */
export function intentosDe(messages: readonly LhMessage[], problemCallId: string): IntentoDeProblema[] {
	return messages.filter((m) => esIntentoDe(m, problemCallId)).map((m) => intentoDeMarcador(m as LhMarkerMessage));
}

/** El servidor, al concluir: la resuelta del problema activo con sus intentos hasta ahora. `undefined` si no hay un problema
 *  activo en el registro (entonces el resultado de `conclude` va sin superficie y se lee por el adaptador). */
export function problemaResueltaAlConcluir(messages: readonly LhMessage[], resultado: string): A2uiCreateSurface | undefined {
	const activo = activeProblemOf(messages);
	return activo ? problemaResuelta(activo.toolCallId, activo.input, resultado, intentosDe(messages, activo.toolCallId)) : undefined;
}

/** La resolución de cada problema ya terminado de una transcripción, por `toolCallId` de su llamada `problem`.
 *  Dos orígenes con el mismo resultado: la superficie que el servidor guardó en el `details` de `conclude` (`surfaceId` =
 *  el problema) y, para los problemas antiguos (sin ella), la que se deriva de la propia transcripción: la llamada
 *  `problem`, el `conclude` que la cerró (o su descarte) y los marcadores `practice-thinking` entre medias. No reescribe
 *  nada. Un problema sin conclusión limpia (el activo, o una llamada que nunca se acusó) no figura. */
export function resolucionesDeProblemas(messages: readonly LhMessage[]): ReadonlyMap<string, A2uiCreateSurface> {
	const limpias = cleanToolCallIds(messages);
	const detalles = new Map<string, unknown>();
	for (const m of messages) {
		if ((m as { role?: string }).role === "toolResult") detalles.set((m as { toolCallId: string }).toolCallId, (m as { details?: unknown }).details);
	}
	const salida = new Map<string, A2uiCreateSurface>();
	let actual: { id: string; input: unknown; intentos: IntentoDeProblema[] } | null = null;
	for (const m of messages) {
		const role = (m as { role?: string }).role;
		if (role === "custom") {
			const marker = m as LhMarkerMessage;
			if (!actual) continue;
			if (marker.customType === "practice-thinking" && esIntentoDe(m, actual.id)) actual.intentos.push(intentoDeMarcador(marker));
			else if (marker.customType === "problem-dismissed" && (marker.details as { problemCallId?: unknown } | null)?.problemCallId === actual.id) {
				salida.set(actual.id, problemaResuelta(actual.id, actual.input, "dismissed", actual.intentos));
				actual = null;
			}
			continue;
		}
		if (role !== "assistant") continue;
		for (const block of (m as { content: Array<{ type: string; id?: string; name?: string; arguments?: unknown }> }).content) {
			if (block.type !== "toolCall" || !block.id || !limpias.has(block.id)) continue;
			if (block.name === PRACTICE_PROBLEM_TOOL) actual = { id: block.id, input: block.arguments, intentos: [] };
			else if (block.name === PRACTICE_CONCLUDE_TOOL && actual) {
				const guardada = surfaceOfDetails(detalles.get(block.id));
				const outcome = (block.arguments as { outcome?: unknown } | null)?.outcome;
				salida.set(
					actual.id,
					guardada?.createSurface.surfaceId === actual.id
						? guardada
						: problemaResuelta(actual.id, actual.input, typeof outcome === "string" ? outcome : "", actual.intentos),
				);
				actual = null;
			}
		}
	}
	return salida;
}

/** Cómo se pinta en el hilo la llamada `problem` de un problema: resuelta (su línea, en el sitio de la llamada), activa (nada
 *  aquí: el campo de intento vive una sola vez, al final del hilo) o ninguna de las dos (la tarjeta de siempre). */
export type VistaDeProblema = { tipo: "resuelta"; mensaje: A2uiCreateSurface } | { tipo: "activa" } | { tipo: "tarjeta" };

export function vistaDeProblema(toolCallId: string, activoId: string | null, resoluciones: ReadonlyMap<string, A2uiCreateSurface>): VistaDeProblema {
	const resuelta = resoluciones.get(toolCallId);
	if (resuelta) return { tipo: "resuelta", mensaje: resuelta };
	return activoId === toolCallId ? { tipo: "activa" } : { tipo: "tarjeta" };
}

/** El texto del intento que lleva una acción `intentar` ya recibida (recortado), para el marcador optimista del cliente. */
export function textoDeIntento(action: A2uiActionMessage): string | undefined {
	if (action.name !== PROBLEMA_INTENTAR) return undefined;
	const texto = action.context.texto;
	return typeof texto === "string" ? texto.trim() : undefined;
}

/** La acción `intentar` → el texto del intento. Rechaza sin escribir nada una acción o un origen desconocidos, un texto que
 *  no es texto o desmesurado, o un intento sin texto ni imágenes. */
export function resolverIntentoDesdeAccion(action: A2uiActionMessage, images?: readonly ImageContent[]): string {
	if (action.name !== PROBLEMA_INTENTAR) throw new A2uiActionError(`acción desconocida: ${action.name}`);
	if (action.sourceComponentId !== "root") throw new A2uiActionError("componente de origen desconocido");
	const bruto = action.context.texto;
	if (bruto !== undefined && bruto !== null && typeof bruto !== "string") throw new A2uiActionError("texto no es texto");
	const texto = (bruto ?? "").trim();
	if (texto.length > MAX_TEXTO_PREGUNTA) throw new A2uiActionError("texto demasiado largo");
	if (texto === "" && !images?.length) throw new A2uiActionError("intento vacío");
	return texto;
}
