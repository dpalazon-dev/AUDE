"use strict";
/** Qué KBOL usa la app (KBOL público, dpalazon-dev/KBOL, 0.13 o posterior).
 *
 * Estudio ejecuta `kbol validate` y Document Intelligence (`python -m di add`)
 * desde KBOL (`ESTUDIO_KBOL_DIR`: el de rutas.json o el entorno, o la copia que gestiona la
 * app, kbol-gestionado.cjs). La carcasa deja
 * en su registro la carpeta, el commit y las versiones de `kbol` y de
 * `tools/di`, para saber con qué revisión se escribió la base. Solo lee
 * archivos: nada de procesos al arrancar. Nunca lanza: lo que no puede leer
 * queda como `null`. */
const fs = require("node:fs");
const path = require("node:path");

function leer(archivo) {
	try {
		return fs.readFileSync(archivo, "utf8");
	} catch {
		return null;
	}
}

/** La carpeta git: `.git` es una carpeta o, en un worktree, un archivo `gitdir: …`. */
function carpetaGit(dir) {
	const punto = path.join(dir, ".git");
	let stat;
	try {
		stat = fs.statSync(punto);
	} catch {
		return null;
	}
	if (stat.isDirectory()) return punto;
	const m = /^gitdir:\s*(.+)\s*$/m.exec(leer(punto) ?? "");
	return m ? path.resolve(dir, m[1].trim()) : null;
}

/** El commit de HEAD: separado, o la referencia suelta o empaquetada a la que apunta. */
function commitDe(dir) {
	const git = carpetaGit(dir);
	if (!git) return null;
	const head = (leer(path.join(git, "HEAD")) ?? "").trim();
	if (/^[0-9a-f]{40}$/.test(head)) return head;
	const ref = /^ref:\s*(\S+)$/.exec(head)?.[1];
	if (!ref) return null;
	// En un worktree, las referencias compartidas viven en la carpeta común.
	const comun = path.resolve(git, (leer(path.join(git, "commondir")) ?? ".").trim());
	for (const base of [git, comun]) {
		const suelta = (leer(path.join(base, ref)) ?? "").trim();
		if (/^[0-9a-f]{40}$/.test(suelta)) return suelta;
	}
	for (const base of [git, comun]) {
		for (const linea of (leer(path.join(base, "packed-refs")) ?? "").split(/\r?\n/)) {
			const [hash, nombre] = linea.split(" ");
			if (nombre === ref && /^[0-9a-f]{40}$/.test(hash)) return hash;
		}
	}
	return null;
}

/** `version = "x"` de la tabla `[project]` de un pyproject.toml. */
function versionDe(pyproject) {
	const texto = leer(pyproject);
	if (texto === null) return null;
	const proyecto = /^\[project\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(texto)?.[1] ?? "";
	return /^version\s*=\s*"([^"]+)"/m.exec(proyecto)?.[1] ?? null;
}

/** @returns {{dir: string, existe: boolean, commit: string | null, kbol: string | null, di: string | null}} */
function describirKbol(dir) {
	const existe = fs.existsSync(dir);
	return {
		dir,
		existe,
		commit: existe ? commitDe(dir) : null,
		kbol: existe ? versionDe(path.join(dir, "pyproject.toml")) : null,
		di: existe ? versionDe(path.join(dir, "tools", "di", "pyproject.toml")) : null,
	};
}

/** Desde KBOL 0.13 los comandos, los registros y la estructura están en inglés: una versión anterior (el KBOL en español) no sirve. */
function esAnterior013(version) {
	const m = /^(\d+)\.(\d+)/.exec(version ?? "");
	return m !== null && Number(m[1]) === 0 && Number(m[2]) < 13;
}

/** La línea del registro: `kbol: C:\…\KBOL commit cfbb3cd7f59b kbol 0.13.0 di 0.3.0`; con un KBOL anterior a 0.13, lo avisa. */
function lineaKbol(d) {
	if (!d.existe) return `kbol: ${d.dir} aún no existe (la app lo descarga en segundo plano si es su copia gestionada; si no, incorporar PDF y validar la base avisarán)`;
	const linea = `kbol: ${d.dir} commit ${d.commit?.slice(0, 12) ?? "desconocido"} kbol ${d.kbol ?? "?"} di ${d.di ?? "?"}`;
	return esAnterior013(d.kbol) ? `${linea} (la app necesita KBOL 0.13 o posterior: el KBOL público, en inglés)` : linea;
}

module.exports = { describirKbol, lineaKbol };
