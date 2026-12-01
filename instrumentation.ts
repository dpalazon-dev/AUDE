/** Per-server initialization hook. A failure here must not prevent access to
 * existing learning data or teaching/practice.
 *
 * The local session log starts first so initialization errors are recorded
 * too, and onRequestError reports route errors to it (src/server/registro.ts;
 * inert unless the desktop shell asks). */
export async function register() {
	if (process.env.NEXT_RUNTIME === "nodejs") {
		try { await (await import("./src/server/registro.ts")).iniciarRegistro(); }
		catch { /* the session log never blocks startup */ }
		// Estudio arranca con el servidor: así se entera de los turnos y de los borrados desde el primero,
		// y reconcilia lo que cambió mientras el servidor estuvo parado.
		const { estudio } = await import("./src/server/estudio.ts");
		try { estudio(); }
		catch (error) { console.error("[estudio] Initialization failed; it will retry on first use:", error); }
	}
}

export async function onRequestError(
	err: unknown,
	request: { path: string; method: string },
	context: { routePath: string; routeType: string },
) {
	if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.HA_REGISTRO_CANAL !== "1") return;
	try { (await import("./src/server/registro.ts")).registrarErrorPeticion(err, request, context); }
	catch { /* never let the logger fail a request */ }
}
