"use strict";
/** Cambio de nombre del producto (HarnessAcademico → Aude): qué carpetas de la app se mueven y cómo.
 *
 * Solo se mueve lo que es de la app, nunca lo que eligió quien estudia:
 *   - la carpeta de ajustes (`%APPDATA%\HarnessAcademico`, y `-dev` en desarrollo): `rutas.json`,
 *     credenciales, estado de la ventana y registros. Se renombra; si no se puede (la versión anterior
 *     está abierta, un archivo bloqueado, otro disco), se copia y la antigua se queda donde está;
 *   - el modelo de dictado (`%LOCALAPPDATA%\HarnessAcademico\dictado`, ≈670 MB): se renombra; si no se
 *     puede, no se copia: se sigue leyendo de la carpeta antigua (`carpetaLocal`).
 * La copia gestionada de KBOL no se mueve: su entorno de Python guarda rutas absolutas y no sobrevive
 * a un cambio de carpeta. Se sigue usando donde está hasta que haya una nueva (`kbol-gestionado.cjs`).
 * Las carpetas de estudio que `rutas.json` apunta no se tocan: solo cambia dónde vive `rutas.json`.
 * Nunca se borra nada y nunca se pisa una carpeta nueva que ya exista. */
const fs = require("node:fs");
const path = require("node:path");

const NOMBRE_ANTERIOR = "HarnessAcademico";
const NOMBRE = "Aude";

/**
 * Mueve `viejo` a `nuevo` una sola vez.
 * @param {string} viejo
 * @param {string} nuevo
 * @param {{copiar: boolean}} opciones  Si renombrar falla: `true` copia y deja la antigua; `false` la deja y avisa.
 * @returns {{estado: "nada" | "renombrada" | "copiada" | "pendiente" | "fallida", error?: string}}
 */
function migrarCarpeta(viejo, nuevo, { copiar }) {
	if (fs.existsSync(nuevo) || !fs.existsSync(viejo)) return { estado: "nada" };
	try {
		fs.mkdirSync(path.dirname(nuevo), { recursive: true });
		fs.renameSync(viejo, nuevo);
		return { estado: "renombrada" };
	} catch (err) {
		if (!copiar) return { estado: "pendiente", error: String(err?.code ?? err?.message ?? err) };
		// La copia se hace a un nombre provisional y se promueve al final: una copia a medias nunca
		// ocupa el sitio de la definitiva (el siguiente arranque la daría por hecha).
		const provisional = `${nuevo}.migrando`;
		try {
			fs.rmSync(provisional, { recursive: true, force: true });
			fs.cpSync(viejo, provisional, { recursive: true, errorOnExist: true, force: false });
			fs.renameSync(provisional, nuevo);
			return { estado: "copiada", error: String(err?.code ?? err?.message ?? err) };
		} catch (errorCopia) {
			try { fs.rmSync(provisional, { recursive: true, force: true }); } catch { /* se queda */ }
			return { estado: "fallida", error: String(errorCopia?.code ?? errorCopia?.message ?? errorCopia) };
		}
	}
}

/**
 * Migración de arranque, antes de que nada lea `userData`.
 * @param {{appData: string, datosLocales: string | null, sufijo?: string}} dirs
 *   `appData`: `%APPDATA%`; `datosLocales`: `%LOCALAPPDATA%` (o `~/.local/share`), null si no se conoce;
 *   `sufijo`: `-dev` en desarrollo.
 * @returns {{ajustes: ReturnType<typeof migrarCarpeta>, dictado: ReturnType<typeof migrarCarpeta> | null}}
 */
function migrarNombre({ appData, datosLocales, sufijo = "" }) {
	const ajustes = migrarCarpeta(path.join(appData, NOMBRE_ANTERIOR + sufijo), path.join(appData, NOMBRE + sufijo), { copiar: true });
	const dictado = datosLocales
		? migrarCarpeta(path.join(datosLocales, NOMBRE_ANTERIOR, "dictado"), path.join(datosLocales, NOMBRE, "dictado"), { copiar: false })
		: null;
	return { ajustes, dictado };
}

/** Una línea para el registro, o null si no había nada que hacer. */
function resumen({ ajustes, dictado }) {
	const partes = [];
	const dice = (que, r) => { if (r && r.estado !== "nada") partes.push(`${que}: ${r.estado}${r.error ? ` (${r.error})` : ""}`); };
	dice("ajustes", ajustes);
	dice("dictado", dictado);
	return partes.length ? `name migration: ${partes.join("; ")}` : null;
}

/**
 * La carpeta `sub` bajo la raíz local de la app: la nueva, salvo que solo exista la antigua
 * (la migración no pudo moverla). `hay(dir)` dice si en `dir` hay algo que valga.
 * @param {{datosLocales: string, sub: string, hay: (dir: string) => boolean}} p
 */
function carpetaLocal({ datosLocales, sub, hay }) {
	const nueva = path.join(datosLocales, NOMBRE, sub);
	const vieja = path.join(datosLocales, NOMBRE_ANTERIOR, sub);
	return !hay(nueva) && hay(vieja) ? vieja : nueva;
}

module.exports = { NOMBRE, NOMBRE_ANTERIOR, migrarCarpeta, migrarNombre, resumen, carpetaLocal };
