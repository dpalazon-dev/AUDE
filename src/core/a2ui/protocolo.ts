/**
 * A2UI v1.0 en el núcleo (ADR 0008): los tipos del mensaje `createSurface` que
 * produce una plantilla y del mensaje `action` que devuelve el renderer, y su
 * lectura estricta en el servidor. Código puro: lo importan el servidor y el
 * cliente.
 */

/** Identificador del catálogo `nucleo` (versionado). */
export const NUCLEO_CATALOG_ID = "aude.app:nucleo/v1";

/** Identificador del catálogo `estudio` (versionado, propio: no reutiliza el de `nucleo`). */
export const ESTUDIO_CATALOG_ID = "aude.app:estudio/v1";

/** Identificadores de catálogo anteriores al cambio de nombre (HarnessAcademico → Aude) → los actuales. Se conservan para
 *  que las superficies guardadas en conversaciones existentes sigan validando y pintándose. Solo se leen: no se escriben. */
export const CATALOG_IDS_ANTERIORES: Readonly<Record<string, string>> = {
	"harnessacademico.app:nucleo/v1": NUCLEO_CATALOG_ID,
	"harnessacademico.app:estudio/v1": ESTUDIO_CATALOG_ID,
};

/** El `catalogId` vigente de uno posiblemente anterior; cualquier otro valor pasa tal cual. */
export function catalogIdActual(catalogId: string): string {
	return CATALOG_IDS_ANTERIORES[catalogId] ?? catalogId;
}

/** v1.0 `createSurface` autocontenido: componentes y modelo de datos en línea. */
export interface A2uiCreateSurface {
	version: "1.0";
	createSurface: {
		surfaceId: string;
		catalogId: string;
		components: Array<Record<string, unknown> & { id: string; component: string }>;
		dataModel?: Record<string, unknown>;
	};
}

/** El mensaje `action` de la v1.0, tal cual lo emite el renderer. */
export interface A2uiActionMessage {
	name: string;
	surfaceId: string;
	sourceComponentId: string;
	timestamp: string;
	context: Record<string, unknown>;
	/** Solo la línea legible de la transcripción, compuesta por el cliente. Nunca la lee el modelo. */
	userMessage?: string;
}

/** Lo que añade A2UI al `details` del resultado de una respuesta: la superficie resuelta (mismo `surfaceId` que la
 *  llamada) y la acción tal cual. Cada herramienta dueña lo combina con su propio registro de respuesta. */
export interface DetallesA2ui {
	a2ui: A2uiCreateSurface;
	a2uiAction: A2uiActionMessage;
}

/** La superficie que lleva el `details` del resultado de una respuesta, si la hay. */
export function surfaceOfDetails(details: unknown): A2uiCreateSurface | undefined {
	const surface = (details as { a2ui?: A2uiCreateSurface } | null | undefined)?.a2ui;
	return surface && surface.version === "1.0" && typeof surface.createSurface?.surfaceId === "string" ? surface : undefined;
}

/** Tamaño máximo del `context` de una acción, serializado. */
export const MAX_CONTEXTO_ACCION = 10_000;

/** Lee el `action` de una entrada `a2ui-action`; `undefined` si no es un mensaje `action` v1.0 completo. */
export function parseA2uiAction(raw: unknown): A2uiActionMessage | undefined {
	if (typeof raw !== "object" || raw === null) return undefined;
	const a = raw as Partial<A2uiActionMessage>;
	if (typeof a.name !== "string" || a.name.length === 0) return undefined;
	if (typeof a.surfaceId !== "string" || a.surfaceId.length === 0) return undefined;
	if (typeof a.sourceComponentId !== "string" || typeof a.timestamp !== "string") return undefined;
	if (typeof a.context !== "object" || a.context === null || Array.isArray(a.context)) return undefined;
	// Acota lo que se guarda tal cual en el registro (la spec deja abierto el aviso GHSA: se limita antes de validar).
	if (JSON.stringify(a.context).length > MAX_CONTEXTO_ACCION) return undefined;
	return {
		name: a.name,
		surfaceId: a.surfaceId,
		sourceComponentId: a.sourceComponentId,
		timestamp: a.timestamp,
		context: a.context as Record<string, unknown>,
		...(typeof a.userMessage === "string" ? { userMessage: a.userMessage } : {}),
	};
}

/** La acción no se puede aplicar (superficie desconocida, respuesta inválida…): un 400 honesto, sin escribir nada. */
export class A2uiActionError extends Error {}
