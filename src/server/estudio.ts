import { PATHS } from "../../config.ts";
import { tutorRecommendationsEnabled } from "../core/settings-resolution.ts";
import { emit, subscribe } from "../core/events.ts";
import { crearEstudio, type Estudio } from "../estudio/estudio.ts";
import { ModelReplyError } from "../estudio/study/types.ts";
import { compactionInFlight } from "./compaction.ts";
import { crearInferenciaEstudio } from "./estudio-inferencia.ts";
import { migrarDatosDeEstudio } from "./migrar-datos-estudio.ts";
import { effectiveSettings, stores } from "./stores.ts";
import { registrar } from "./registro.ts";
import { isTurnRunning } from "./turn-liveness.ts";


/** Estudio es estado vivo (caché de búsqueda, resúmenes pendientes): una sola instancia por proceso. Va en
 * `globalThis` como el resto del estado del servidor, porque Next compila cada ruta con su propia copia del módulo. */
interface EstudioGlobal { __lhEstudio?: Estudio }

/** La instancia de Estudio, creada la primera vez. Si falla al crearse no se recuerda el fallo: el siguiente uso reintenta. */
export function estudio(): Estudio {
	const global = globalThis as typeof globalThis & EstudioGlobal;
	if (global.__lhEstudio) return global.__lhEstudio;
	// Estudio no se apaga mientras el servidor vive.
	const signal = new AbortController().signal;
	// Cada vez que se crea la instancia (también al reintentar tras un fallo; es idempotente), antes de abrir nada: lleva los datos de cuando era un plugin a `datos/estudio`.
	const DATA_DIRECTORY = migrarDatosDeEstudio(PATHS.data);
	const instance = crearEstudio({
		dataDirectory: DATA_DIRECTORY, signal,
		inference: crearInferenciaEstudio({ signal, dataDirectory: DATA_DIRECTORY }).inference,
		learning: {
			listSessions: () => stores.chatStore.listChats().map((s) => ({ ...s, busy: isTurnRunning(s.id), compacting: compactionInFlight(s.id) })),
			getSession(id) {
				if (typeof id !== "string" || !/^[A-Za-z0-9_-]+$/.test(id)) throw new Error("Invalid learning session id");
				return stores.chatStore.getChat(id);
			},
		},
		avisar: (topic) => emit("estudio-changed", { topic }),
		recomendacionesActivas: () => tutorRecommendationsEnabled(effectiveSettings()),
		registrarEvento: (evento, datos) => registrar(evento, datos, "aviso"),
	});
	// Lo que el núcleo anuncia por el bus de eventos: cambios en la lista de conversaciones y turnos terminados.
	subscribe((event) => {
		if (event.type === "chats-changed") instance.alCambiarChats();
		else if (event.type === "turn-settled") instance.alTerminarTurno(event.chatId);
	});
	global.__lhEstudio = instance;
	return instance;
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Ruta RPC de Estudio, `POST /api/estudio`: `{ operation, input }` → `{ result }` o `{ error }`. */
export async function llamarEstudio(request: Request): Promise<Response> {
	let body: unknown;
	try { body = await request.json(); } catch { return json({ error: "Expected a JSON object" }, 400); }
	if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Expected a JSON object" }, 400);
	const { operation, input } = body as { operation?: unknown; input?: unknown };
	if (typeof operation !== "string" || !operation.trim()) return json({ error: "operation must be a nonempty string" }, 400);
	// Registro local de sesión: duración y resultado de cada operación (sin la entrada ni el resultado).
	const t0 = performance.now();
	try {
		const { operaciones } = estudio();
		if (!Object.hasOwn(operaciones, operation)) return json({ error: `Unknown Estudio operation: ${operation}` }, 404);
		const result = (await operaciones[operation]!(input)) ?? null;
		registrar("estudio-op", { operacion: operation, ms: Math.round(performance.now() - t0), ok: true });
		return json({ result });
	}
	catch (error) {
		registrar("estudio-op", {
			operacion: operation, ms: Math.round(performance.now() - t0), ok: false, estado: 500,
			mensaje: error instanceof Error ? error.message : String(error),
			pila: error instanceof Error ? error.stack?.split("\n").slice(0, 6).join("\n") : undefined,
		}, "error");
		// A failed model call also carries its parts, so the screen can explain the provider error and fold the original away.
		const failure = error instanceof ModelReplyError ? { summary: error.summary, detail: error.detail, model: error.model, kind: error.kind } : undefined;
		return json({ error: error instanceof Error ? error.message : "Estudio request failed", ...(failure ? { failure } : {}) }, 500);
	}
}
