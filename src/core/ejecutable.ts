import fs from "node:fs";
import path from "node:path";

/** Dónde está un ejecutable, por ruta ABSOLUTA (H10).
 *
 * `git` y `uv` se lanzaban por nombre desde carpetas del usuario (`cwd` dentro de la base de conocimiento o de KBOL). En
 * Windows, un nombre sin ruta se busca primero en el directorio de trabajo del hijo: un `git.exe` o `uv.exe` dejado en
 * esa carpeta (un repositorio clonado, una sincronización) se ejecutaría en lugar del verdadero. Por eso se resuelve una
 * vez, aquí, y lo que se lanza es siempre la ruta absoluta; si no está, se falla con un mensaje claro, nunca con un
 * lanzamiento por nombre.
 *
 * La búsqueda recorre PATH ignorando el directorio de trabajo (una entrada vacía o `.` significa «aquí») y las entradas
 * relativas. En Windows respeta PATHEXT, pero solo acepta `.exe` y `.com`: lo único que CreateProcess ejecuta sin shell
 * (un `.cmd` o `.bat` no se lanza con spawn).
 *
 * `electron/herramientas.cjs` tiene la misma búsqueda (CommonJS, no importa de `src/`); `tests/ejecutable.test.ts`
 * comprueba que dan el mismo resultado. */

const DIRECTAS = new Set([".exe", ".com"]);

const esArchivo = (ruta: string): boolean => {
	try { return fs.statSync(ruta).isFile(); } catch { return false; }
};

/** Windows: `C:\...`. Una entrada `\carpeta` o `carpeta` depende del directorio actual. */
const absolutaDeUnidad = (dir: string): boolean => /^[A-Za-z]:[\\/]/.test(dir);

function extensiones(env: Record<string, string | undefined>): string[] {
	if (process.platform !== "win32") return [""];
	const clave = Object.keys(env).find((k) => k.toLowerCase() === "pathext");
	const declaradas = String(clave ? env[clave] : "").split(";").map((e) => e.trim().toLowerCase()).filter(Boolean);
	const utiles = (declaradas.length > 0 ? declaradas : [".com", ".exe", ".bat", ".cmd"]).filter((e) => DIRECTAS.has(e));
	return utiles.length > 0 ? utiles : [".exe"];
}

/** La ruta absoluta del primer `nombre` ejecutable en PATH (sin el directorio actual ni entradas relativas), o null. */
export function buscarEjecutable(nombre: string, env: Record<string, string | undefined> = process.env): string | null {
	const windows = process.platform === "win32";
	const clave = Object.keys(env).find((k) => (windows ? k.toLowerCase() === "path" : k === "PATH"));
	const sufijos = extensiones(env);
	for (const entrada of String(clave ? env[clave] : "").split(windows ? ";" : ":")) {
		const dir = entrada.trim().replace(/^"(.*)"$/, "$1");
		if (!dir || !(windows ? absolutaDeUnidad(dir) : path.isAbsolute(dir))) continue;
		for (const sufijo of sufijos) {
			const candidato = path.join(dir, nombre + sufijo);
			if (esArchivo(candidato)) return candidato;
		}
	}
	return null;
}

/** Un valor ya resuelto (el del entorno, rutas.json o el instalador) o, si no hay, el que dé PATH; si no, el nombre tal cual. */
export function ejecutableOPorNombre(nombre: string, fijado: string | undefined, env: Record<string, string | undefined> = process.env): string {
	return fijado ?? buscarEjecutable(nombre, env) ?? nombre;
}
