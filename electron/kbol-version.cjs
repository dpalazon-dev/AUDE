"use strict";
/** Qué KBOL usa la app (fork HarnessAcademico, estabilización 1, 27-nov-2026).
 *
 * Estudio ejecuta `kbol validar` y Document Intelligence desde un
 * checkout de KBOL (`ESTUDIO_KBOL_DIR`, por defecto `~\KBOL`). La carcasa deja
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

/** La línea del registro: `kbol: C:\…\KBOL commit cfbb3cd7f59b kbol 0.11.0 di 0.3.0`. */
function lineaKbol(d) {
	if (!d.existe) return `kbol: ${d.dir} no existe (incorporar PDF y validar la base avisarán)`;
	return `kbol: ${d.dir} commit ${d.commit?.slice(0, 12) ?? "desconocido"} kbol ${d.kbol ?? "?"} di ${d.di ?? "?"}`;
}

module.exports = { describirKbol, lineaKbol };
