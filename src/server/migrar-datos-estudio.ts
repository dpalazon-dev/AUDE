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
	const nueva = path.join(/*turbopackIgnore: true*/ dataRoot, "estudio");
	const dirViejoPlugins = path.join(/*turbopackIgnore: true*/ dataRoot, "core-plugin-data");
	const vieja = path.join(/*turbopackIgnore: true*/ dirViejoPlugins, "estudio");
	let usar = nueva;
	if (fs.existsSync(vieja) && !fs.existsSync(nueva)) {
		try { fs.renameSync(vieja, nueva); }
		catch (error) {
			// Otro proceso pudo ganar la carrera: si la vieja ya no está y la nueva sí, los datos están donde toca.
			if (!fs.existsSync(vieja) && fs.existsSync(nueva)) return limpiar(dataRoot, nueva);
			console.error(`[estudio] No se pudo mover ${vieja} a ${nueva}; se sigue leyendo de la ruta vieja:`, error);
			usar = vieja;
		}
	} else if (fs.existsSync(vieja)) {
		console.warn(`[estudio] Existen ${vieja} y ${nueva}: no se mueve ni se borra nada. Si los datos buenos están en la vieja, revisa ${nueva} y muévelos a mano.`);
	}
	return limpiar(dataRoot, usar);
}

/** Borra los restos del sistema de plugins y devuelve `usar` tal cual. */
function limpiar(dataRoot: string, usar: string): string {
	const dirViejoPlugins = path.join(/*turbopackIgnore: true*/ dataRoot, "core-plugin-data");
	const quitar = (target: string) => {
		try { fs.rmSync(target, { recursive: true, force: true }); }
		catch (error) { console.error(`[estudio] No se pudo borrar el resto de plugins ${target}:`, error); }
	};
	quitar(path.join(/*turbopackIgnore: true*/ dataRoot, "plugins"));
	quitar(path.join(/*turbopackIgnore: true*/ dataRoot, "plugins-state.json"));
	try {
		for (const nombre of fs.readdirSync(dirViejoPlugins)) {
			// `estudio` solo sigue aquí si no se pudo mover o si ya existía la nueva: no se toca.
			if (nombre !== "estudio") quitar(path.join(/*turbopackIgnore: true*/ dirViejoPlugins, nombre));
		}
		if (fs.readdirSync(dirViejoPlugins).length === 0) fs.rmdirSync(dirViejoPlugins);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.error(`[estudio] No se pudo limpiar ${dirViejoPlugins}:`, error);
	}
	return usar;
}
