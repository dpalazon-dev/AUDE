import { estudioActivo } from "../estudio/registro.ts";
import { initializePlugins } from "./plugins.ts";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Ruta RPC de Estudio, `POST /api/estudio`: `{ operation, input }` → `{ result }` o `{ error }`. */
export async function llamarEstudio(request: Request): Promise<Response> {
	let body: unknown;
	try { body = await request.json(); } catch { return json({ error: "Expected a JSON object" }, 400); }
	if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Expected a JSON object" }, 400);
	const { operation, input } = body as { operation?: unknown; input?: unknown };
	if (typeof operation !== "string" || !operation.trim()) return json({ error: "operation must be a nonempty string" }, 400);
	// Hasta el ticket 03 el host de plugins carga Estudio y publica su instancia; esperar a que arranque.
	await initializePlugins();
	const estudio = estudioActivo();
	if (!estudio) return json({ error: "Estudio no está activo" }, 409);
	if (!Object.hasOwn(estudio.operaciones, operation)) return json({ error: `Unknown Estudio operation: ${operation}` }, 404);
	try { return json({ result: (await estudio.operaciones[operation]!(input)) ?? null }); }
	catch (error) { return json({ error: error instanceof Error ? error.message : "Estudio request failed" }, 500); }
}
