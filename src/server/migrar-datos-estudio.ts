import * as fs from "node:fs";
import * as path from "node:path";

/**
 * Migración única de la carpeta de datos, de cuando Estudio era un plugin (ADR 0009):
 * - `core-plugin-data/estudio/` pasa a `estudio/` con un solo renombrado, solo si existe la vieja y no la nueva;
 * - se borran los restos del sistema de plugins: `plugins/`, `plugins-state.json` y las carpetas de los demás
 *   plugins en `core-plugin-data/` (y esta, si queda vacía).
 * Nunca copia ni borra datos de Estudio: si el renombrado falla se registra y se devuelve la ruta vieja, que sigue
 * intacta. Devuelve la carpeta de la que Estudio debe leer.
 */
export function migrarDatosDeEstudio(dataRoot: string): string {
	const nueva = path.join(dataRoot, "estudio");
	const dirViejoPlugins = path.join(dataRoot, "core-plugin-data");
	const vieja = path.join(dirViejoPlugins, "estudio");
	let usar = nueva;
	if (fs.existsSync(vieja) && !fs.existsSync(nueva)) {
		try { fs.renameSync(vieja, nueva); }
		catch (error) {
			console.error(`[estudio] No se pudo mover ${vieja} a ${nueva}; se sigue leyendo de la ruta vieja:`, error);
			usar = vieja;
		}
	}
	const quitar = (target: string) => {
		try { fs.rmSync(target, { recursive: true, force: true }); }
		catch (error) { console.error(`[estudio] No se pudo borrar el resto de plugins ${target}:`, error); }
	};
	quitar(path.join(dataRoot, "plugins"));
	quitar(path.join(dataRoot, "plugins-state.json"));
	try {
		for (const nombre of fs.readdirSync(dirViejoPlugins)) {
			// `estudio` solo sigue aquí si no se pudo mover o si ya existía la nueva: no se toca.
			if (nombre !== "estudio") quitar(path.join(dirViejoPlugins, nombre));
		}
		if (fs.readdirSync(dirViejoPlugins).length === 0) fs.rmdirSync(dirViejoPlugins);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.error(`[estudio] No se pudo limpiar ${dirViejoPlugins}:`, error);
	}
	return usar;
}
