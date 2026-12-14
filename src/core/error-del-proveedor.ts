/** The stored `errorMessage` of a model call cancelled for silence (the 90 s idle clock). Provider errors stay in
 * English as stored; this text is how the classifier below recognises that case. */
export const IDLE_TIMEOUT_MESSAGE = "No data from the model for 90 s; the request was cancelled.";

export type TipoDeErrorDelProveedor = "cuota" | "modelo-no-disponible" | "saturado" | "clave" | "sin-actividad" | "otro";

export interface ErrorDelProveedorExplicado {
	tipo: TipoDeErrorDelProveedor;
	/** Una frase en español: qué pasó y qué hacer. */
	frase: string;
}

/** The JSON body a provider sent with its error, if the text holds one: `{"error":{"code":429,"status":"…"}}`. */
function cuerpoJson(texto: string): Record<string, unknown> | undefined {
	const inicio = texto.indexOf("{");
	const fin = texto.lastIndexOf("}");
	if (inicio === -1 || fin <= inicio) return undefined;
	try {
		const valor: unknown = JSON.parse(texto.slice(inicio, fin + 1));
		return valor && typeof valor === "object" && !Array.isArray(valor) ? valor as Record<string, unknown> : undefined;
	} catch { return undefined; }
}

function codigoDe(valor: unknown): number | undefined {
	const n = typeof valor === "number" ? valor : typeof valor === "string" && /^\d{3}$/.test(valor) ? Number(valor) : undefined;
	return n !== undefined && Number.isInteger(n) ? n : undefined;
}

/** HTTP code and status name of the error, read from the JSON body, or from the text of an SDK error
 * («429 {…}», «status 503»). */
function senales(texto: string): { codigo?: number; estado?: string } {
	const cuerpo = cuerpoJson(texto);
	const interno = cuerpo?.error && typeof cuerpo.error === "object" ? cuerpo.error as Record<string, unknown> : cuerpo;
	const estadoJson = typeof interno?.status === "string" ? interno.status : undefined;
	const codigoJson = codigoDe(interno?.code) ?? codigoDe(interno?.status);
	const estadoTexto = /\b(RESOURCE_EXHAUSTED|NOT_FOUND|UNAVAILABLE|PERMISSION_DENIED|UNAUTHENTICATED)\b/.exec(texto)?.[1];
	const codigoTexto = /^\s*(\d{3})\b/.exec(texto)?.[1] ?? /\b(?:HTTP|status(?: code)?|code)[ :=]+(\d{3})\b/i.exec(texto)?.[1];
	return { codigo: codigoJson ?? codigoDe(codigoTexto), estado: estadoJson ?? estadoTexto };
}

/** Classifies a stored provider error by its HTTP code or the status in its body, and says in Spanish what to do.
 * Pure: the stored text does not change, so old errors read the same way. `modelo` is the id of the model that failed. */
export function explicarErrorDelProveedor(texto: string, modelo: string): ErrorDelProveedorExplicado {
	if (texto.includes(IDLE_TIMEOUT_MESSAGE)) return { tipo: "sin-actividad", frase: "El modelo dejó de responder durante 90 s y se canceló la llamada. Vuelve a intentarlo." };
	const { codigo, estado } = senales(texto);
	if (codigo === 429 || estado === "RESOURCE_EXHAUSTED") return { tipo: "cuota", frase: `Se ha agotado la cuota de ${modelo}. Espera a que se renueve o elige otro modelo.` };
	if (codigo === 404 || estado === "NOT_FOUND") return { tipo: "modelo-no-disponible", frase: `${modelo} no está disponible en el proveedor; puede que lo hayan retirado. Elige otro modelo.` };
	if (codigo === 500 || codigo === 502 || codigo === 503 || codigo === 504 || estado === "UNAVAILABLE") return { tipo: "saturado", frase: "El servicio del modelo está saturado o caído. Vuelve a intentarlo en unos minutos." };
	if (codigo === 401 || codigo === 403 || estado === "PERMISSION_DENIED" || estado === "UNAUTHENTICATED") return { tipo: "clave", frase: "El proveedor rechaza la clave. Revísala en Ajustes." };
	return { tipo: "otro", frase: "El proveedor devolvió un error." };
}
