/** Una llamada al modelo que falló: sus partes, para que la pantalla explique el error del proveedor y pliegue el original. */
export interface FalloDelModelo { summary: string; detail: string; model: string; kind: "provider" | "no-json" | "format" }

/** El error de una operación de Estudio; `failure` solo viene cuando falló la llamada al modelo. */
export class ErrorDeEstudio extends Error {
	readonly failure?: FalloDelModelo;
	constructor(message: string, failure?: FalloDelModelo) {
		super(message);
		this.name = "ErrorDeEstudio";
		this.failure = failure;
	}
}


/** Llama a una operación de Estudio por su ruta RPC, `/api/estudio`. */
export async function llamarEstudio<T = unknown>(operation: string, input?: unknown): Promise<T> {
	const res = await fetch("/api/estudio", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ operation, input }),
		cache: "no-store",
	});
	const body = await res.json().catch(() => null) as { result?: unknown; error?: unknown; failure?: FalloDelModelo } | null;
	if (!res.ok) throw new ErrorDeEstudio(typeof body?.error === "string" ? body.error : `Estudio no respondió (${res.status})`, body?.failure);
	return body?.result as T;
}

/** Un cambio de quien estudia en los elementos de su plan; se aplica al momento (spec de planes, decisión 9). */
export type CambioDelPlan =
	| { op: "add"; tipo: "tema" | "tarea" | "hito"; titulo: string; fecha?: string; index?: number }
	| { op: "remove"; elementoId: string }
	| { op: "move"; elementoId: string; index: number }
	| { op: "edit"; elementoId: string; titulo?: string; hecho?: boolean; fecha?: string | null };

export async function cambiarPlan(plan: { id: string; revision: number }, ...ops: CambioDelPlan[]): Promise<void> {
	await llamarEstudio("cambiar-plan", { id: plan.id, expectedRevision: plan.revision, ops });
}
