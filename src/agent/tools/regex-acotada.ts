import { Worker } from "node:worker_threads";

/**
 * Una expresion regular que escribio el modelo, ejecutada en un hilo aparte con tiempo limite (H11).
 *
 * Un patron como `(a+)+$` sobre una linea larga de aes tarda un tiempo exponencial, y `RegExp.test` no se puede
 * interrumpir: en el hilo principal bloquea TODO el servidor (otros chats, la interfaz, el latido de la carcasa).
 * Aqui la busqueda corre en un `worker_thread`; si un fichero tarda mas de `REGEX_TIMEOUT_MS`, el hilo se termina
 * (`terminate()` corta aunque este dentro de la regex) y la herramienta falla con un mensaje claro.
 *
 * El codigo del hilo va como texto (`eval: true`): un fichero .ts aparte no existe en el servidor empaquetado ni lo
 * resuelve el empaquetador de Next. Solo hace falta para patrones regex; los literales se escapan y no retroceden.
 */

/** Tiempo maximo de una busqueda sobre UN fichero. */
export const REGEX_TIMEOUT_MS = 2_000;

export class RegexTimeoutError extends Error {
	constructor() {
		super(`The search pattern took longer than ${REGEX_TIMEOUT_MS / 1000}s on a single file and was stopped (a pattern with nested repetition such as (a+)+ can take exponential time). Simplify the regex, or pass literal: true for plain text.`);
		this.name = "RegexTimeoutError";
	}
}

const CODIGO_DEL_HILO = `
const { parentPort, workerData } = require("node:worker_threads");
const regex = new RegExp(workerData.source, workerData.flags);
parentPort.on("message", ({ id, lines }) => {
	const hits = [];
	for (let i = 0; i < lines.length; i++) if (regex.test(lines[i])) hits.push(i);
	parentPort.postMessage({ id, hits });
});
`;

export interface BuscadorDeRegex {
	/** Los indices de las lineas que casan. Lanza RegexTimeoutError si tarda mas del limite. */
	lineasQueCasan(lines: readonly string[]): Promise<number[]>;
	cerrar(): Promise<void>;
}

/** El hilo se crea con la primera busqueda y se termina en `cerrar()`. La regex ya debe estar validada por quien llama. */
export function crearBuscadorDeRegex(source: string, flags: string): BuscadorDeRegex {
	let hilo: Worker | null = null;
	let siguiente = 0;

	const abrir = (): Worker => {
		const nuevo = new Worker(CODIGO_DEL_HILO, { eval: true, workerData: { source, flags } });
		nuevo.unref();
		return nuevo;
	};

	return {
		lineasQueCasan(lines) {
			const worker = (hilo ??= abrir());
			const id = ++siguiente;
			return new Promise<number[]>((resolve, reject) => {
				const limpiar = () => {
					clearTimeout(reloj);
					worker.off("message", alMensaje);
					worker.off("error", alError);
					worker.off("exit", alSalir);
				};
				const reloj = setTimeout(() => {
					limpiar();
					// Un hilo que se pasa del tiempo no se reutiliza: se corta y el siguiente fichero abre otro.
					if (hilo === worker) hilo = null;
					void worker.terminate();
					reject(new RegexTimeoutError());
				}, REGEX_TIMEOUT_MS);
				const alMensaje = (mensaje: { id: number; hits: number[] }) => {
					if (mensaje.id !== id) return;
					limpiar();
					resolve(mensaje.hits);
				};
				const alError = (error: Error) => { limpiar(); if (hilo === worker) hilo = null; reject(error); };
				const alSalir = () => { limpiar(); if (hilo === worker) hilo = null; reject(new Error("The regex worker stopped unexpectedly")); };
				worker.on("message", alMensaje);
				worker.on("error", alError);
				worker.on("exit", alSalir);
				worker.postMessage({ id, lines });
			});
		},
		async cerrar() {
			const worker = hilo;
			hilo = null;
			if (worker) await worker.terminate();
		},
	};
}
