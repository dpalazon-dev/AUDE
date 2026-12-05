import { AsyncLocalStorage } from "node:async_hooks";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import { registrarDecision } from "../../core/decision-seguridad.ts";
import { marcarDatosPrivados } from "./divulgacion.ts";

/**
 * La conversacion de una llamada de ficheros (H1/H3).
 *
 * La politica efectiva de lectura es las carpetas de Ajustes MAS las concesiones de la conversacion que hace
 * la llamada. Las herramientas no reciben el chat como argumento (el modelo no debe poder elegirlo): se fija
 * al CONSTRUIR cada registro, envolviendo el execute de cada herramienta que toca el disco. Asi el contexto
 * existe dentro de execute, llegue la llamada del bucle del agente o del puente MCP de Claude Code, y se
 * propaga por AsyncLocalStorage a toda la cadena asincrona de esa llamada.
 *
 * Fuera de una conversacion no hay concesiones: la politica cae a la global (falla cerrado).
 */

/** Herramientas que abren rutas del alumno. `pdf` y `visual` validan la ruta al despachar el job. */
export const HERRAMIENTAS_DE_FICHEROS: ReadonlySet<string> = new Set(["read", "ls", "find", "grep", "show_image", "pdf", "visual"]);

/** En globalThis: Next puede instanciar el modulo mas de una vez y el contexto no debe partirse. */
const CLAVE = Symbol.for("learnharness.concesiones.chat");
function almacen(): AsyncLocalStorage<{ chatId: string }> {
	const g = globalThis as Record<symbol, unknown>;
	return (g[CLAVE] ??= new AsyncLocalStorage<{ chatId: string }>()) as AsyncLocalStorage<{ chatId: string }>;
}

/** La conversacion de la llamada en curso, o undefined fuera de cualquiera. */
export function chatDeLaLlamada(): string | undefined {
	return almacen().getStore()?.chatId;
}

/** Ejecuta `run` con la conversacion fijada (jobs en segundo plano, que no pasan por un registro). */
export function enChat<T>(chatId: string, run: () => T): T {
	return almacen().run({ chatId }, run);
}

/** execute envuelto -> su execute original, la conversacion a la que se ato y la herramienta. */
const envueltos = new WeakMap<object, { original: unknown; chatId: string; herramienta: string }>();

type Execute = AgentTool<any>["execute"];

/**
 * Una llamada de ficheros que salio bien deja la conversacion marcada con datos privados (H1). Es el UNICO
 * sitio donde se pone la marca: cubre read, ls, find, grep y show_image; `pdf` (el job lee el archivo que
 * este despacho acaba de validar) y `visual` solo cuando lleva una imagen del alumno. Un resultado de error
 * (lanzado o isError) o una ruta denegada no marcan.
 */
function leyoDatosPrivados(herramienta: string, params: unknown, resultado: unknown): boolean {
	if ((resultado as { isError?: unknown } | undefined)?.isError === true) return false;
	if (herramienta === "visual") return typeof (params as { image?: unknown } | undefined)?.image === "string";
	return true;
}

/** La ruta que la llamada pidio (`path`, o `image` en visual); sin ella, la llamada usa las carpetas permitidas. */
function rutaPedida(params: unknown): string | undefined {
	const { path, image } = (params ?? {}) as { path?: unknown; image?: unknown };
	const ruta = typeof path === "string" ? path : image;
	return typeof ruta === "string" && ruta !== "" ? ruta : undefined;
}

/**
 * Cada llamada de ficheros deja una linea en el registro de decisiones (core/decision-seguridad.ts): la ruta
 * negada con su motivo, o la llamada permitida. Solo la ruta etiquetada y la herramienta; nunca el contenido.
 * Una llamada que falla por otra razon (el fichero no existe) no es una decision de seguridad y no se registra.
 */
function registrarLlamada(herramienta: string, params: unknown, chatId: string, error?: unknown): void {
	const ruta = rutaPedida(params);
	if (error !== undefined) {
		const { name, motivo } = (error ?? {}) as { name?: unknown; motivo?: unknown };
		if (name !== "AccesoDenegado" || typeof motivo !== "string") return;
		registrarDecision({ area: "ficheros", decision: "denegada", motivo, herramienta, chat: chatId, ...(ruta !== undefined ? { ruta } : {}) });
		return;
	}
	// `visual` sin imagen no abre ningun fichero del alumno.
	if (herramienta === "visual" && ruta === undefined) return;
	registrarDecision({ area: "ficheros", decision: "permitida", motivo: "dentro-de-la-politica", herramienta, chat: chatId, ...(ruta !== undefined ? { ruta } : {}) });
}

function atar(execute: Execute, chatId: string, herramienta: string): Execute {
	const previo = envueltos.get(execute);
	const original = (previo?.original ?? execute) as Execute;
	const envuelto = ((...args: Parameters<Execute>) => enChat(chatId, async () => {
		let resultado: Awaited<ReturnType<Execute>>;
		try { resultado = await original(...args); }
		catch (error) {
			registrarLlamada(herramienta, args[1], chatId, error ?? new Error("sin detalle"));
			throw error;
		}
		if ((resultado as { isError?: unknown } | undefined)?.isError !== true) registrarLlamada(herramienta, args[1], chatId);
		if (leyoDatosPrivados(herramienta, args[1], resultado)) marcarDatosPrivados(chatId);
		return resultado;
	})) as Execute;
	envueltos.set(envuelto, { original, chatId, herramienta });
	return envuelto;
}

/** El execute sin envolver, para reconocer una herramienta aunque ya lleve el contexto. */
export function ejecucionOriginal(execute: Execute): Execute {
	return (envueltos.get(execute)?.original ?? execute) as Execute;
}

/** Sustituye la logica de una herramienta conservando la conversacion a la que estaba atada (si lo estaba). */
export function reemplazarEjecucion(actual: Execute, nueva: Execute): Execute {
	const previo = envueltos.get(actual);
	return previo ? atar(nueva, previo.chatId, previo.herramienta) : nueva;
}

/** Ata a `chatId` el execute de cada herramienta de ficheros del registro. El resto pasa intacto. */
export function conConcesionesDelChat(tools: Record<string, AgentTool<any>>, chatId: string): Record<string, AgentTool<any>> {
	return Object.fromEntries(Object.entries(tools).map(([name, tool]) => [
		name,
		HERRAMIENTAS_DE_FICHEROS.has(name) ? { ...tool, execute: atar(tool.execute, chatId, name) } : tool,
	]));
}
