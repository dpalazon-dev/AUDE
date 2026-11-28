/** Per-server initialization hook. A failure here must not prevent access to
 * existing learning data or teaching/practice. */
export async function register() {
	if (process.env.NEXT_RUNTIME === "nodejs") {
		// Estudio arranca con el servidor: así se entera de los turnos y de los borrados desde el primero,
		// y reconcilia lo que cambió mientras el servidor estuvo parado.
		const { estudio } = await import("./src/server/estudio.ts");
		try { estudio(); }
		catch (error) { console.error("[estudio] Initialization failed; it will retry on first use:", error); }
		const { initializePlugins } = await import("./src/server/plugins.ts");
		try { await initializePlugins(); }
		catch (error) { console.error("[plugins] Initialization failed; plugin management will report the error:", error); }
	}
}
