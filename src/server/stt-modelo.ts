/**
 * El modelo de dictado (Parakeet, ≈670 MB) no viene con el instalador: se descarga cuando quien estudia lo pide, con el mismo
 * patrón que la lectura de PDF (`src/estudio/docling.ts`): un servicio que es dueño del estado (`listo | falta | preparando |
 * error`), avisa de cada cambio por `estudio-changed` y no bloquea la app.
 *
 * Vive fuera de los datos del usuario, en `%LOCALAPPDATA%\Aude\dictado\<versión-del-modelo>\`: es un fichero
 * descargable y reconstruible. La descarga va a `<modelo>.part`, es reanudable (cabecera Range) y solo se promueve a su
 * nombre definitivo cuando el tamaño y el SHA-256 coinciden con los fijados en `src/core/dictado-modelo.ts`; si no
 * coinciden, se descarta. Cancelar o perder la conexión deja el parcial para retomarlo. El audio nunca sale del equipo:
 * lo único que se descarga es el modelo, una vez.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { DICTADO_MODELO, DICTADO_TEMA, type DictadoEstado, type ModeloDictado, type OperacionDictado } from "../core/dictado-modelo.ts";
import { emit } from "../core/events.ts";

/** Margen libre que se pide además de lo que falta por descargar. */
const MARGEN_DE_DISCO = 64 * 1024 * 1024;

/** `%LOCALAPPDATA%\Aude\dictado\<versión>` (en otros sistemas, `~/.local/share/Aude/dictado/<versión>`). Si el arranque no pudo mover
 *  la carpeta del nombre anterior (`HarnessAcademico`) y solo existe esa, se sigue usando: son ≈670 MB y no se copian. */
export function carpetaDictado(env: Record<string, string | undefined> = process.env, home: string = os.homedir()): string {
	const datos = process.platform === "win32" ? (env.LOCALAPPDATA || path.join(/*turbopackIgnore: true*/ home, "AppData", "Local")) : path.join(/*turbopackIgnore: true*/ home, ".local", "share");
	const nueva = path.join(/*turbopackIgnore: true*/ datos, "Aude", "dictado");
	const anterior = path.join(/*turbopackIgnore: true*/ datos, "HarnessAcademico", "dictado");
	return path.join(/*turbopackIgnore: true*/ !fs.existsSync(nueva) && fs.existsSync(anterior) ? anterior : nueva, DICTADO_MODELO.version);
}

const rutaModelo = (carpeta: string, modelo: ModeloDictado) => path.join(/*turbopackIgnore: true*/ carpeta, modelo.file);
const rutaParcial = (carpeta: string, modelo: ModeloDictado) => `${rutaModelo(carpeta, modelo)}.part`;
const tamano = (archivo: string): number => { try { return fs.statSync(archivo).size; } catch { return 0; } };

/** El modelo descargado y verificado en `carpeta`, o null. Se promueve a su nombre solo tras verificarlo: basta con el tamaño. */
export function modeloGestionado(carpeta: string = carpetaDictado(), modelo: ModeloDictado = DICTADO_MODELO): string | null {
	const archivo = rutaModelo(carpeta, modelo);
	return tamano(archivo) === modelo.size ? archivo : null;
}

async function sha256(archivo: string, signal: AbortSignal): Promise<string> {
	const hash = createHash("sha256");
	await pipeline(fs.createReadStream(archivo), hash, { signal });
	return hash.digest("hex");
}

const esCancelacion = (error: unknown) => (error as { name?: string } | null)?.name === "AbortError";

/** Por qué falló una red, en palabras de quien no sabe qué es un `fetch failed`. */
function motivoDeRed(error: unknown): string {
	const causa = (error as { cause?: { code?: string } } | null)?.cause;
	if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|ECONNRESET|UND_ERR/.test(causa?.code ?? "")) return "sin conexión con Hugging Face";
	return error instanceof Error ? error.message : String(error);
}

export interface DictadoService {
	estado(): DictadoEstado;
	/** Empieza la descarga y devuelve el estado. Idempotente: si el modelo ya está o ya se descarga, no hace nada. */
	preparar(): DictadoEstado;
	/** Detiene la descarga; el parcial queda para retomarla. */
	cancelar(): DictadoEstado;
}

export function createDictadoService(config: { carpeta: string; modelo: ModeloDictado }, deps: { avisar(tema: string): void }): DictadoService {
	const { carpeta, modelo } = config;
	let control: AbortController | null = null;
	let cancelando = false;
	let fase: string | null = null;
	let descargado = 0;
	let fallo: string | null = null;
	let pendiente: NodeJS.Timeout | null = null;

	const avisar = () => deps.avisar(DICTADO_TEMA);
	/** Los bytes llegan a ráfagas: como mucho un aviso cada 300 ms. */
	const avisarPronto = () => {
		if (pendiente) return;
		pendiente = setTimeout(() => { pendiente = null; avisar(); }, 300);
		pendiente.unref?.();
	};
	const porcentaje = (bytes: number) => Math.min(100, Math.floor((bytes / modelo.size) * 100));

	function estado(): DictadoEstado {
		const total = modelo.size;
		if (control) return { estado: "preparando", fase: cancelando ? "Cancelando…" : fase ?? "Empezando", descargado, total, porcentaje: porcentaje(descargado), mensaje: null };
		const parcial = Math.min(tamano(rutaParcial(carpeta, modelo)), total);
		if (fallo) return { estado: "error", fase: null, descargado: parcial, total, porcentaje: null, mensaje: fallo };
		if (modeloGestionado(carpeta, modelo)) return { estado: "listo", fase: null, descargado: total, total, porcentaje: null, mensaje: null };
		return { estado: "falta", fase: null, descargado: parcial, total, porcentaje: null, mensaje: null };
	}

	async function descargar(signal: AbortSignal): Promise<void> {
		const destino = rutaModelo(carpeta, modelo);
		const parcial = rutaParcial(carpeta, modelo);
		fs.mkdirSync(carpeta, { recursive: true });
		// Un fichero con otro tamaño no es el modelo (a medias o ajeno): se sustituye.
		fs.rmSync(destino, { force: true });
		let desde = tamano(parcial);
		if (desde > modelo.size) { fs.rmSync(parcial, { force: true }); desde = 0; }

		const libre = (() => { try { const s = fs.statfsSync(carpeta); return s.bavail * s.bsize; } catch { return Infinity; } })();
		if (libre < modelo.size - desde + MARGEN_DE_DISCO) {
			const necesario = Math.ceil((modelo.size - desde + MARGEN_DE_DISCO) / 1e6);
			throw new Error(`No hay espacio en el disco: hacen falta unos ${necesario} MB libres para el modelo de voz.`);
		}

		if (desde < modelo.size) {
			fase = "Descargando el modelo de voz";
			let respuesta: Response;
			try {
				respuesta = await fetch(modelo.url, { redirect: "follow", signal, headers: desde > 0 ? { Range: `bytes=${desde}-` } : {} });
				// 416: el parcial no encaja con el fichero del servidor; se empieza de cero.
				if (respuesta.status === 416) {
					fs.rmSync(parcial, { force: true });
					desde = 0;
					respuesta = await fetch(modelo.url, { redirect: "follow", signal });
				}
			} catch (error) {
				if (esCancelacion(error)) throw error;
				throw new Error(`No se pudo descargar el modelo de voz: ${motivoDeRed(error)}.${tamano(parcial) > 0 ? " Lo descargado se conserva y se retomará al reintentar." : ""}`);
			}
			if (!respuesta.ok || !respuesta.body) throw new Error(`Hugging Face respondió ${respuesta.status} al pedir el modelo de voz.`);
			// 206: sigue donde estaba. 200: el servidor ignoró el rango y envía el fichero entero.
			const reanuda = desde > 0 && respuesta.status === 206;
			if (!reanuda) desde = 0;
			const longitud = Number(respuesta.headers.get("content-length") ?? NaN);
			if (Number.isFinite(longitud) && longitud !== modelo.size - desde) {
				await respuesta.body.cancel().catch(() => {});
				throw new Error("El tamaño del modelo en el servidor no es el esperado; se ha cancelado la descarga.");
			}
			descargado = desde;
			avisar();
			const contar = new Transform({ transform(trozo: Buffer, _codificacion, listo) { descargado += trozo.length; avisarPronto(); listo(null, trozo); } });
			try {
				await pipeline(Readable.fromWeb(respuesta.body as never), contar, fs.createWriteStream(parcial, { flags: reanuda ? "a" : "w" }), { signal });
			} catch (error) {
				if (esCancelacion(error)) throw error;
				throw new Error(`Se interrumpió la descarga del modelo de voz: ${motivoDeRed(error)}. Lo descargado se conserva y se retomará al reintentar.`);
			}
		}

		fase = "Comprobando la descarga";
		descargado = modelo.size;
		avisar();
		const completo = tamano(parcial) === modelo.size && (await sha256(parcial, signal)) === modelo.sha256;
		if (!completo) {
			fs.rmSync(parcial, { force: true });
			throw new Error("El fichero descargado no es el modelo esperado y se ha descartado. Vuelve a intentarlo.");
		}
		fs.renameSync(parcial, destino);
	}

	return {
		estado,

		preparar() {
			if (control || modeloGestionado(carpeta, modelo)) return estado();
			const propio = new AbortController();
			control = propio;
			fallo = null; fase = "Empezando"; cancelando = false; descargado = tamano(rutaParcial(carpeta, modelo));
			void descargar(propio.signal).then(
				() => { fallo = null; },
				(error: unknown) => { fallo = cancelando || esCancelacion(error) ? null : error instanceof Error ? error.message : String(error); },
			).finally(() => {
				control = null; cancelando = false; fase = null;
				if (pendiente) { clearTimeout(pendiente); pendiente = null; }
				avisar();
			});
			avisar();
			return estado();
		},

		cancelar() {
			if (control && !cancelando) {
				cancelando = true;
				control.abort();
				avisar();
			}
			return estado();
		},
	};
}

/** El servicio del proceso: una sola descarga a la vez. Va en `globalThis` como el resto del estado del servidor, porque Next compila cada ruta con su propia copia del módulo. */
interface DictadoGlobal { __lhDictado?: DictadoService }

export function dictadoModelo(): DictadoService {
	const global = globalThis as typeof globalThis & DictadoGlobal;
	global.__lhDictado ??= createDictadoService({ carpeta: carpetaDictado(), modelo: DICTADO_MODELO }, { avisar: (topic) => emit("estudio-changed", { topic }) });
	return global.__lhDictado;
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** `GET /api/stt/model` → el estado. `POST /api/stt/model` con `{ operation: "preparar" | "cancelar" }` → el estado nuevo. */
export async function handleModelo(request: Request): Promise<Response> {
	const servicio = dictadoModelo();
	if (request.method === "GET") return json(servicio.estado());
	let body: unknown;
	try { body = await request.json(); } catch { return json({ message: "Se esperaba un objeto JSON" }, 400); }
	const operacion = (body as { operation?: unknown } | null)?.operation as OperacionDictado | undefined;
	if (operacion === "preparar") return json(servicio.preparar());
	if (operacion === "cancelar") return json(servicio.cancelar());
	return json({ message: "Operación desconocida" }, 400);
}
