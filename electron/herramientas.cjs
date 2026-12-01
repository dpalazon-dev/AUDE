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
 * En desarrollo (sin empaquetar) solo vale lo del sistema: no se fija nada.
 * Solo lee el disco; nunca lanza procesos ni falla. */
const fs = require("node:fs");
const path = require("node:path");

function esArchivo(ruta) {
	try { return fs.statSync(ruta).isFile(); } catch { return false; }
}

/** El primer ejecutable con ese nombre en el PATH, o null. */
function enElPath(nombre, env) {
	const sufijo = process.platform === "win32" ? ".exe" : "";
	for (const dir of String(env.PATH ?? env.Path ?? "").split(path.delimiter).filter(Boolean)) {
		const candidato = path.join(dir, nombre + sufijo);
		if (path.isAbsolute(candidato) && esArchivo(candidato)) return candidato;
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

	let uv = { ruta: null, origen: "PATH" };
	const uvFijado = fijadas.ESTUDIO_UV || env.ESTUDIO_UV;
	if (uvFijado) uv = { ruta: uvFijado, origen: fijadas.ESTUDIO_UV ? "rutas.json o ESTUDIO_UV" : "ESTUDIO_UV" };
	else if (empaquetada && esArchivo(path.join(base, "uv", `uv${sufijo}`))) uv = { ruta: path.join(base, "uv", `uv${sufijo}`), origen: "instalador" };
	if (uv.ruta) entorno.ESTUDIO_UV = uv.ruta;

	let git = { ruta: null, origen: "PATH" };
	if (env.ESTUDIO_GIT) git = { ruta: env.ESTUDIO_GIT, origen: "ESTUDIO_GIT" };
	else if (empaquetada && !enElPath("git", env) && esArchivo(path.join(base, "git", "cmd", `git${sufijo}`))) git = { ruta: path.join(base, "git", "cmd", `git${sufijo}`), origen: "instalador" };
	if (git.ruta) entorno.ESTUDIO_GIT = git.ruta;

	const gancho = empaquetada ? path.join(recursos, "conocimiento", "pre-commit") : path.join(raiz, "scripts", "conocimiento", "pre-commit");
	if (env.ESTUDIO_GANCHO) entorno.ESTUDIO_GANCHO = env.ESTUDIO_GANCHO;
	else if (esArchivo(gancho)) entorno.ESTUDIO_GANCHO = gancho;

	return { entorno, uv, git };
}

module.exports = { resolverHerramientas, carpetaDeHerramientas, enElPath };
