import { INVESTIGACION_BLOQUEADA_PREFIJO } from "../../core/contracts.ts";

/**
 * Datos privados y divulgacion (H1): leer no es divulgar.
 *
 * Cuando una herramienta de ficheros devuelve un resultado correcto, la conversacion queda marcada como
 * «con datos privados» (marca pegajosa). En una conversacion marcada, el job `research` solo se despacha si el
 * alumno concedio el permiso de investigar en internet (un gesto nativo, revocable): lo que el tutor escribe en
 * la pregunta sale hacia el proveedor de busqueda y los sitios consultados, y podria incluir lo que leyo.
 *
 * La composicion del servidor fija las dos funciones (como las concesiones de lectura, ver file-access.ts):
 * el agente no importa el almacen. Sin composicion falla cerrado: research queda bloqueada.
 */

export interface EstadoDivulgacion {
	/** La conversacion contiene lo que leyo una herramienta de ficheros. */
	datosPrivados: boolean;
	/** El alumno permitio investigar en internet en esta conversacion. */
	investigacionConcedida: boolean;
}

/** Sin composicion instalada no se sabe que leyo la conversacion: se trata como marcada y sin permiso (falla
 *  cerrado, como CLOSED_POLICY en file-access.ts). `marcar` sin composicion no puede registrar nada y no hace
 *  falta: el estado por defecto ya bloquea research. */
const SIN_COMPOSICION: EstadoDivulgacion = { datosPrivados: true, investigacionConcedida: false };

interface Proveedor {
	leer: (chatId: string) => EstadoDivulgacion;
	marcar: (chatId: string) => void;
}

/** En globalThis: Next puede instanciar este modulo mas de una vez y la composicion fija el proveedor en una sola. */
const CLAVE = Symbol.for("learnharness.divulgacion.proveedor");
function proveedor(): Proveedor {
	const g = globalThis as Record<symbol, Proveedor | undefined>;
	return g[CLAVE] ?? { leer: () => SIN_COMPOSICION, marcar: () => {} };
}

export function setEstadoDeDivulgacion(nuevo: Proveedor): void {
	(globalThis as Record<symbol, Proveedor>)[CLAVE] = nuevo;
}

/** Marca la conversacion como con datos privados. Si no se puede registrar, lanza: mejor que la herramienta
 *  falle a devolver datos de los que no queda rastro. */
export function marcarDatosPrivados(chatId: string): void {
	proveedor().marcar(chatId);
}

/** Estado actual. Si no se puede leer se trata como marcada y sin permiso (falla cerrado). */
export function estadoDeDivulgacion(chatId: string): EstadoDivulgacion {
	try { return proveedor().leer(chatId); }
	catch { return { datosPrivados: true, investigacionConcedida: false }; }
}

/** Mensaje de la herramienta `research` cuando la conversacion tiene datos privados y no hay permiso. */
export const INVESTIGACION_BLOQUEADA =
	INVESTIGACION_BLOQUEADA_PREFIJO + ": it contains the learner's private files (you have read them), " +
	"and a research question could carry that information to the search provider and the websites consulted. " +
	"The learner has to allow it: the app shows them a button for it. Do not dispatch research again until they do; " +
	"tell the learner that research is paused and that they can allow it from the notice in the conversation, " +
	"and continue teaching from what you already know.";
