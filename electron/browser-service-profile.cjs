"use strict";
// Perfil temporal del ayudante --browser-service. Las demos del modelo se ejecutan en este Chromium y no tienen que
// compartir cookies, almacenamiento ni caché con la app ni con el lanzamiento anterior: cada lanzamiento usa su propio
// userData, recién creado bajo la carpeta temporal, y se borra al salir (H1/H7).

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const PREFIX = "lh-browser-service-";

function alive(pid) {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return error.code === "EPERM"; // existe, es de otro usuario
	}
}

/**
 * El borrado al salir puede fallar (en Windows los procesos hijos de Chromium aún tienen abiertas las cachés cuando
 * llega "quit") y un lanzamiento forzado ni lo intenta. Cada carpeta lleva el pid de su dueño en el nombre, y el
 * siguiente lanzamiento borra las de quien ya no existe. Las de un ayudante vivo no se tocan.
 */
function sweepStaleProfiles(tmpdir) {
	let names = [];
	try {
		names = fs.readdirSync(tmpdir);
	} catch {
		return;
	}
	for (const name of names) {
		const match = name.match(/^lh-browser-service-(\d+)-/);
		if (!match || alive(Number(match[1]))) continue;
		try {
			fs.rmSync(path.join(tmpdir, name), { recursive: true, force: true });
		} catch {
			/* sin permiso o aún bloqueada: se intentará en el siguiente */
		}
	}
}

/**
 * Fija un userData temporal y exclusivo del lanzamiento. Debe llamarse antes de app.whenReady (Chromium lo lee al
 * iniciarse). El borrado al salir es de mejor esfuerzo: en Windows un fichero aún abierto puede impedirlo, y entonces
 * lo recoge el barrido del siguiente lanzamiento (ver sweepStaleProfiles). Devuelve la ruta.
 */
function useTemporaryProfile(app) {
	const tmpdir = os.tmpdir();
	sweepStaleProfiles(tmpdir);
	const dir = fs.mkdtempSync(path.join(tmpdir, `${PREFIX}${process.pid}-`));
	app.setPath("userData", dir);
	app.once("quit", () => {
		try {
			fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
		} catch {
			/* mejor esfuerzo */
		}
	});
	return dir;
}

module.exports = { useTemporaryProfile, TEMPORARY_PROFILE_PREFIX: PREFIX };
