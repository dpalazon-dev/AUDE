/**
 * Registro local de sesión, lado servidor (fork HarnessAcademico, 2026-11).
 *
 * El servidor no escribe archivos de registro: manda cada evento a la carcasa
 * por stdout, una línea `@@registro {json}`, y electron/registro.cjs lo guarda
 * (redacción incluida) en la sesión en curso. Solo emite si la carcasa lo
 * pidió con HA_REGISTRO_CANAL=1; en un `next dev` suelto o en las pruebas no
 * hace nada.
 *
 * Qué se registra: duración, modelo, tokens, coste y fin de cada turno (con el
 * título de la sesión), trabajos en segundo plano, extracciones,
 * compactaciones, estado de plugins, errores y avisos de consola y errores de
 * petición de Next. Nunca el texto de los mensajes.
 *
 * Todo va envuelto en try/catch: el registro jamás puede romper un turno.
 */
import { format } from "node:util";
import type { ServerEvent } from "../core/events.ts";
import type { ChatRecord, JobRecord, TurnUsage } from "../core/contracts.ts";
import type { PluginInfo } from "../core/plugins.ts";

export const PREFIJO_CANAL = "@@registro ";

type Nivel = "info" | "aviso" | "error";
type Datos = Record<string, unknown>;

export function canalActivo(env: NodeJS.ProcessEnv = process.env): boolean {
	return env.HA_REGISTRO_CANAL === "1";
}

let escribirCanal: (linea: string) => void = (linea) => { process.stdout.write(linea); };

/** Solo para pruebas: sustituye la salida del canal. */
export function _canalDePrueba(escribir: (linea: string) => void): void {
	escribirCanal = escribir;
}

/** Emite un evento a la carcasa. No-op si el canal está apagado. */
export function registrar(evento: string, datos: Datos = {}, nivel: Nivel = "info"): void {
	if (!canalActivo()) return;
	try {
		escribirCanal(`${PREFIJO_CANAL}${JSON.stringify({ evento, nivel, ...datos })}\n`);
	} catch {
		/* stdout cerrado: nada que hacer */
	}
}

const recortar = (texto: string, max = 2000) => (texto.length > max ? `${texto.slice(0, max)}…` : texto);

// ─── Consola ────────────────────────────────────────────────────────────────

let consolaEnvuelta = false;

/** console.error / console.warn siguen escribiendo como siempre y, además,
 *  emiten un evento de error / aviso. Idempotente. */
export function envolverConsola(consola: Pick<Console, "error" | "warn"> = console): void {
	if (consolaEnvuelta) return;
	consolaEnvuelta = true;
	let dentro = false;
	for (const [metodo, nivel] of [["error", "error"], ["warn", "aviso"]] as const) {
		const original = consola[metodo].bind(consola);
		consola[metodo] = (...args: unknown[]) => {
			original(...args);
			if (dentro) return;
			dentro = true;
			try {
				registrar(nivel === "error" ? "error" : "aviso", { mensaje: recortar(format(...args)) }, nivel);
			} catch {
				/* */
			} finally {
				dentro = false;
			}
		};
	}
}

// ─── Errores de petición (instrumentation.onRequestError) ───────────────────

export function registrarErrorPeticion(
	err: unknown,
	request: { path?: string; method?: string },
	context: { routePath?: string; routeType?: string },
): void {
	try {
		const error = err as { message?: unknown; stack?: unknown; digest?: unknown };
		registrar("error-peticion", {
			mensaje: recortar(error instanceof Error ? error.message : String(error?.message ?? err)),
			pila: typeof error?.stack === "string" ? recortar(error.stack, 1500) : undefined,
			digest: error?.digest !== undefined ? String(error.digest) : undefined,
			metodo: request?.method,
			ruta: typeof request?.path === "string" ? request.path.split("?")[0] : undefined,
			plantilla: context?.routePath,
			tipoRuta: context?.routeType,
		}, "error");
	} catch {
		/* */
	}
}

// ─── Observador de eventos del servidor ─────────────────────────────────────

interface MensajeLigero {
	role?: string;
	stopReason?: string;
	errorMessage?: string;
	isError?: boolean;
	content?: unknown;
}

export interface DependenciasObservador {
	subscribe(listener: (event: ServerEvent) => void): () => void;
	getChat(id: string): Pick<ChatRecord, "title" | "messages" | "turns" | "kind"> | null;
	listJobs(chatId: string): JobRecord[];
	costeTurno(turn: TurnUsage): number | null;
	costeTrabajo(job: JobRecord): number | null;
	extracciones(): { chatId: string; part?: { i: number; n: number }; phase: string; startedAt: number }[];
	plugins(): Promise<PluginInfo[]>;
	ahora?: () => number;
}

const sumar = (xs: (number | undefined)[]) => xs.reduce<number>((a, b) => a + (typeof b === "number" && Number.isFinite(b) ? b : 0), 0);

/** Traduce el bus de eventos (src/core/events.ts) a eventos de registro. */
export function crearObservadorServidor(deps: DependenciasObservador): () => void {
	const ahora = deps.ahora ?? Date.now;
	const turnos = new Map<string, { t0: number; mensajes: number; usos: number }>();
	const trabajosVivos = new Map<string, number>(); // id → inicio (ms)
	const extraccionesVivas = new Map<string, { inicio: number; fase: string }>();
	const compactaciones = new Map<string, number>();
	const erroresPlugin = new Map<string, string>();

	const alEmpezarTurno = (chatId: string) => {
		const chat = deps.getChat(chatId);
		turnos.set(chatId, { t0: ahora(), mensajes: chat?.messages.length ?? 0, usos: chat?.turns?.length ?? 0 });
	};

	const alTerminarTurno = (chatId: string) => {
		const inicio = turnos.get(chatId);
		turnos.delete(chatId);
		const chat = deps.getChat(chatId);
		const usos = (chat?.turns ?? []).slice(inicio?.usos ?? 0);
		const nuevos = (chat?.messages ?? []).slice(inicio?.mensajes ?? 0) as MensajeLigero[];
		const asistente = nuevos.filter((m) => m.role === "assistant");
		const ultimo = asistente[asistente.length - 1];
		const pasos = usos.flatMap((u) => u.steps ?? []);
		const costes = usos.map((u) => deps.costeTurno(u));
		const herramientas = sumar(asistente.map((m) => Array.isArray(m.content) ? m.content.filter((p: { type?: string }) => p?.type === "toolCall").length : 0));
		const herramientasFallidas = nuevos.filter((m) => m.role === "toolResult" && m.isError).length;
		const error = asistente.map((m) => m.errorMessage).find((x) => typeof x === "string" && x.length > 0);
		registrar("turno", {
			chatId,
			titulo: chat?.title ? recortar(chat.title, 120) : undefined,
			tipo: chat?.kind ?? "teach",
			ms: inicio ? ahora() - inicio.t0 : undefined,
			modelo: usos[usos.length - 1]?.model,
			llamadas: pasos.length,
			tokensEntrada: sumar(pasos.map((p) => p.inputTokens)),
			tokensSalida: sumar(pasos.map((p) => p.outputTokens)),
			cacheLectura: sumar(pasos.map((p) => p.cacheReadTokens)),
			cacheEscritura: sumar(pasos.map((p) => p.cacheWriteTokens)),
			coste: costes.length && costes.every((c) => typeof c === "number") ? sumar(costes as number[]) : undefined,
			herramientas,
			herramientasFallidas,
			fin: ultimo?.stopReason,
			error: error ? recortar(error, 500) : undefined,
		}, error || ultimo?.stopReason === "error" ? "error" : "info");
	};

	const alCambiarTrabajos = (chatId: string) => {
		for (const job of deps.listJobs(chatId)) {
			if (job.status === "running") {
				if (!trabajosVivos.has(job.id)) trabajosVivos.set(job.id, Date.parse(job.createdAt) || ahora());
				continue;
			}
			const inicio = trabajosVivos.get(job.id);
			if (inicio === undefined) continue; // ya terminado antes de verlo: histórico
			trabajosVivos.delete(job.id);
			registrar("trabajo", {
				chatId,
				tipo: job.kind === "plugin" && job.plugin ? `plugin:${job.plugin.pluginId}` : job.kind,
				estado: job.status,
				ms: (Date.parse(job.updatedAt) || ahora()) - inicio,
				modelo: job.usage?.model,
				coste: deps.costeTrabajo(job) ?? undefined,
				error: job.error ? recortar(job.error, 500) : undefined,
			}, job.status === "error" ? "error" : "info");
		}
	};

	const alCambiarActividad = () => {
		const vivas = new Set<string>();
		for (const run of deps.extracciones()) {
			const id = run.part ? `${run.chatId}#${run.part.i}` : run.chatId;
			vivas.add(id);
			const previa = extraccionesVivas.get(id);
			extraccionesVivas.set(id, { inicio: previa?.inicio ?? run.startedAt ?? ahora(), fase: run.phase });
		}
		for (const [id, run] of extraccionesVivas) {
			if (vivas.has(id)) continue;
			extraccionesVivas.delete(id);
			registrar("extraccion", { chatId: id.split("#")[0], ms: ahora() - run.inicio, ultimaFase: run.fase });
		}
	};

	const alCambiarPlugins = async () => {
		try {
			for (const info of await deps.plugins()) {
				const previo = erroresPlugin.get(info.id);
				if (info.status === "error") {
					if (previo !== info.error) registrar("plugin-estado", { plugin: info.id, estado: info.status, error: recortar(info.error ?? "", 500) }, "error");
					erroresPlugin.set(info.id, info.error ?? "");
				} else if (previo !== undefined) {
					erroresPlugin.delete(info.id);
					registrar("plugin-estado", { plugin: info.id, estado: info.status });
				}
			}
		} catch {
			/* */
		}
	};

	const cancelar = deps.subscribe((event) => {
		try {
			switch (event.type) {
				case "turn-started": alEmpezarTurno(event.chatId); break;
				case "turn-settled": alTerminarTurno(event.chatId); break;
				case "jobs-changed": if (event.chatId) alCambiarTrabajos(event.chatId); break;
				case "activity-changed": alCambiarActividad(); break;
				case "compaction-changed":
					if (event.running) compactaciones.set(event.chatId, ahora());
					else {
						const t0 = compactaciones.get(event.chatId);
						compactaciones.delete(event.chatId);
						registrar("compactacion", { chatId: event.chatId, ms: t0 === undefined ? undefined : ahora() - t0 });
					}
					break;
				case "plugins-changed": void alCambiarPlugins(); break;
			}
		} catch {
			/* el registro nunca rompe el bus */
		}
	});
	void alCambiarPlugins();
	return cancelar;
}

// ─── Arranque ───────────────────────────────────────────────────────────────

let iniciado = false;

/** Desde instrumentation.register(): envuelve la consola y observa el bus. */
export async function iniciarRegistro(): Promise<void> {
	if (iniciado || !canalActivo()) return;
	iniciado = true;
	try {
		envolverConsola();
		const [{ subscribe }, { stores }, pricing, { extractionStatuses }, { getPluginHost }] = await Promise.all([
			import("../core/events.ts"),
			import("./stores.ts"),
			import("./pricing.ts"),
			import("../agent/subagents/extraction.ts"),
			import("./plugins.ts"),
		]);
		crearObservadorServidor({
			subscribe,
			getChat: (id) => stores.chatStore.getChat(id),
			listJobs: (chatId) => stores.jobStore.listJobs(chatId),
			costeTurno: pricing.turnCost,
			costeTrabajo: pricing.jobCost,
			extracciones: extractionStatuses,
			plugins: async () => (await getPluginHost()).list(),
		});
		registrar("servidor-iniciado", { node: process.version });
	} catch (err) {
		registrar("error", { mensaje: `registro del servidor no disponible: ${err instanceof Error ? err.message : String(err)}` }, "error");
	}
}
