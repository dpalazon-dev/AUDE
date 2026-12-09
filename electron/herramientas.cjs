"use strict";
/** Qué `uv`, qué `git` y qué gancho usa el compilado (fork HarnessAcademico).
 *
 * El instalador lleva `uv` y una git portátil (MinGit) en `resources/tools`
 * (`scripts/tools-fetch.mjs`), para que nadie tenga que instalarlos a mano. La
 * carcasa los pasa al servidor por variables de entorno explícitas, sin tocar el
 * PATH de nadie:
 *
 *   ESTUDIO_UV   rutas.json o la variable > el del instalador > `uv` del PATH
 *   ESTUDIO_GIT  la variable > el `git` del sistema (PATH) > el MinGit del instalador
 *   ESTUDIO_GANCHO  el gancho pre-commit que la app instala en la base de conocimiento
 *
 * En desarrollo (sin empaquetar) solo vale lo del sistema (el PATH). En todos los casos se pasa una ruta ABSOLUTA (H10):
 * lo que se encuentra en el PATH se resuelve aquí. Si no hay nada, no se fija nada.
 * Solo lee el disco; nunca lanza procesos ni falla. */
const fs = require("node:fs");
const path = require("node:path");

function esArchivo(ruta) {
	try { return fs.statSync(ruta).isFile(); } catch { return false; }
}

/** Windows: una entrada que empieza por una unidad (`C:` y una barra). Una entrada `carpeta` depende del directorio actual. */
const absolutaDeUnidad = (dir) => /^[A-Za-z]:[\\/]/.test(dir);

/** Extensiones que se prueban: en Windows las de PATHEXT que CreateProcess ejecuta sin shell (.exe y .com). */
function extensiones(env) {
	if (process.platform !== "win32") return [""];
	const clave = Object.keys(env).find((k) => k.toLowerCase() === "pathext");
	const declaradas = String(clave ? env[clave] : "").split(";").map((e) => e.trim().toLowerCase()).filter(Boolean);
	const utiles = (declaradas.length > 0 ? declaradas : [".com", ".exe", ".bat", ".cmd"]).filter((e) => e === ".exe" || e === ".com");
	return utiles.length > 0 ? utiles : [".exe"];
}

/** La ruta ABSOLUTA del primer ejecutable con ese nombre en el PATH, o null (H10). Ignora el directorio actual (una entrada
 *  vacía o `.` significa «aquí») y las entradas relativas: un git.exe o uv.exe dejado en una carpeta del usuario no se
 *  ejecuta en lugar del verdadero. Es la misma búsqueda que src/core/ejecutable.ts (el servidor); tests/ejecutable.test.ts
 *  comprueba que coinciden. */
function enElPath(nombre, env) {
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

/** Carpeta de las herramientas del instalador: `resources/tools`. */
function carpetaDeHerramientas(recursos) {
	return path.join(recursos, "tools");
}

/**
 * @param {{env: Record<string, string | undefined>, empaquetada: boolean, recursos: string, raiz: string, fijadas?: Record<string, string>}} options
 *   `fijadas`: el entorno que ya resolvió rutas.cjs (la clave `uv` de rutas.json llega como ESTUDIO_UV).
 * @returns {{entorno: Record<string, string>, uv: {ruta: string | null, origen: string}, git: {ruta: string | null, origen: string}}}
 */
function resolverHerramientas({ env, empaquetada, recursos, raiz, fijadas = {} }) {
	const entorno = {};
	const base = carpetaDeHerramientas(recursos);
	const sufijo = process.platform === "win32" ? ".exe" : "";

	// Siempre por ruta absoluta (H10): lo que sale del PATH se resuelve aquí y se pasa al servidor; un nombre sin ruta
	// (uv, git) se buscaría primero en el directorio de trabajo del hijo, que es una carpeta del usuario. Si no se
	// encuentra nada no se fija nada, y el servidor falla con un mensaje claro en vez de lanzar el nombre.
	const absoluta = (valor) => (path.isAbsolute(valor) ? valor : (enElPath(valor.replace(/\.(exe|com)$/i, ""), env) ?? valor));

	let uv = { ruta: null, origen: "PATH" };
	const uvFijado = fijadas.ESTUDIO_UV || env.ESTUDIO_UV;
	if (uvFijado) uv = { ruta: absoluta(uvFijado), origen: fijadas.ESTUDIO_UV ? "rutas.json o ESTUDIO_UV" : "ESTUDIO_UV" };
	else if (empaquetada && esArchivo(path.join(base, "uv", `uv${sufijo}`))) uv = { ruta: path.join(base, "uv", `uv${sufijo}`), origen: "instalador" };
	else uv = { ruta: enElPath("uv", env), origen: "PATH" };
	if (uv.ruta) entorno.ESTUDIO_UV = uv.ruta;

	let git = { ruta: null, origen: "PATH" };
	const gitDelPath = enElPath("git", env);
	if (env.ESTUDIO_GIT) git = { ruta: absoluta(env.ESTUDIO_GIT), origen: "ESTUDIO_GIT" };
	else if (gitDelPath) git = { ruta: gitDelPath, origen: "PATH" };
	else if (empaquetada && esArchivo(path.join(base, "git", "cmd", `git${sufijo}`))) git = { ruta: path.join(base, "git", "cmd", `git${sufijo}`), origen: "instalador" };
	if (git.ruta) entorno.ESTUDIO_GIT = git.ruta;

	const gancho = empaquetada ? path.join(recursos, "conocimiento", "pre-commit") : path.join(raiz, "scripts", "conocimiento", "pre-commit");
	if (env.ESTUDIO_GANCHO) entorno.ESTUDIO_GANCHO = env.ESTUDIO_GANCHO;
	else if (esArchivo(gancho)) entorno.ESTUDIO_GANCHO = gancho;

	return { entorno, uv, git };
}

module.exports = { resolverHerramientas, carpetaDeHerramientas, enElPath };
