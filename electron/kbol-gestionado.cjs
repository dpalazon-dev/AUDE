"use strict";
/** KBOL gestionado por la app.
 *
 * Quien instala la app no clona nada: si `rutas.json` no fija `kbol` ni hay
 * `ESTUDIO_KBOL_DIR`, la app usa su propia copia de una versión de KBOL fijada
 * aquí (KBOL público, dpalazon-dev/KBOL), en
 * `%LOCALAPPDATA%\Aude\kbol\<versión>`: fuera de los datos del usuario,
 * porque es código descargable y reconstruible (con su entorno de Python, unas
 * decenas de MB).
 *
 * `prepararKbol` la deja lista sin preguntar y sin bloquear: descarga el zip de la
 * etiqueta desde GitHub, comprueba su SHA-256, lo descomprime y ejecuta
 * `uv sync --locked --no-dev` en su raíz (solo el núcleo `kbol`, ligero; Docling es aparte y
 * se prepara bajo demanda). Solo hay una petición de red, a github.com, sin enviar
 * nada del usuario. Un fallo (sin red…) se registra y se reintenta en el siguiente
 * arranque: nunca lanza. El estado queda en `estado.json`, junto a la copia, para
 * que el servidor lo lea (src/estudio/kbol-requisitos.ts). */
const childProcess = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { carpetaLocal } = require("./migracion-nombre.cjs");
const { entornoDeHijo } = require("./entorno-hijo.cjs");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");

/** KBOL 0.13.0: la primera versión pública con comandos y registros en inglés. El zip es el que GitHub
 *  generó para la etiqueta v0.13.0 de dpalazon-dev/KBOL, guardado como fichero fijo de la pre-release
 *  `kbol-v0.13.0` de este repositorio: el zip que GitHub genera al vuelo no garantiza ser idéntico byte a
 *  byte con el tiempo, y entonces el SHA-256 fallaría. */
const KBOL = {
	version: "0.13.0",
	url: "https://github.com/dpalazon-dev/harness-academico/releases/download/kbol-v0.13.0/KBOL-0.13.0.zip",
	sha256: "7b61dfec71c3ffcc00cd9cc5689331c9aca470a98cccddc3dbfde14bcb87365c",
	/** La carpeta raíz del zip. */
	raiz: "KBOL-0.13.0",
};
/** Existe solo cuando la copia está completa (descargada, verificada y sincronizada). */
const MARCA = ".harnessacademico-listo";
const ESTADO = "estado.json";

/** `%LOCALAPPDATA%\Aude\kbol` (en otros sistemas, `~/.local/share/Aude/kbol`). Si solo hay una copia lista bajo el nombre
 *  anterior (`HarnessAcademico`), se sigue usando esa: el entorno de Python de una copia no sobrevive a moverla de sitio. */
function carpetaBase({ env, home }) {
	const datos = process.platform === "win32" ? (env.LOCALAPPDATA || path.join(home, "AppData", "Local")) : path.join(home, ".local", "share");
	return carpetaLocal({ datosLocales: datos, sub: "kbol", hay: (base) => estaListo(carpetaDe(base)) });
}
const carpetaDe = (base) => path.join(base, KBOL.version);
const archivoEstado = (base) => path.join(base, ESTADO);
const estaListo = (dir) => fs.existsSync(path.join(dir, MARCA));

function escribirEstado(base, estado) {
	fs.mkdirSync(base, { recursive: true });
	fs.writeFileSync(archivoEstado(base), JSON.stringify({ version: KBOL.version, ...estado, en: new Date().toISOString() }, null, 2) + "\n", "utf8");
}

/** @returns {{estado: "preparando" | "listo" | "error", fase?: string, mensaje?: string, version: string} | null} */
function leerEstado(base) {
	try { return JSON.parse(fs.readFileSync(archivoEstado(base), "utf8")); } catch { return null; }
}

async function sha256(archivo) {
	const hash = crypto.createHash("sha256");
	await pipeline(fs.createReadStream(archivo), hash);
	return hash.digest("hex");
}

async function descargar(destino) {
	const res = await fetch(KBOL.url, { redirect: "follow" });
	if (!res.ok || !res.body) throw new Error(`GitHub respondió ${res.status}`);
	await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(destino));
	const actual = await sha256(destino);
	if (actual !== KBOL.sha256) throw new Error(`el zip descargado no es el esperado (SHA-256 ${actual})`);
}

/** bsdtar lee zip (Windows 10+, macOS); en Windows se usa el del sistema, porque el tar de Git no lee zip. */
function descomprimir(zip, destino) {
	const tar = process.platform === "win32" ? path.join(process.env.SystemRoot ?? "C:\Windows", "System32", "tar.exe") : "tar";
	return ejecutar(tar, ["-xf", zip, "-C", destino], destino, entornoDeHijo("minimo"));
}

/** `env` es obligatorio: ningún hijo hereda el entorno entero (H4, ./entorno-hijo.cjs). */
function ejecutar(comando, args, cwd, env) {
	return new Promise((resolve, reject) => {
		const hijo = childProcess.spawn(comando, args, { cwd, env, windowsHide: true });
		let salida = "";
		const guardar = (trozo) => { salida = (salida + trozo).slice(-4000); };
		hijo.stdout?.setEncoding("utf8").on("data", guardar);
		hijo.stderr?.setEncoding("utf8").on("data", guardar);
		hijo.on("error", (err) => reject(new Error(err.code === "ENOENT" ? `no encuentro ${path.basename(comando)}` : err.message)));
		hijo.on("close", (codigo) => codigo === 0 ? resolve() : reject(new Error(`${path.basename(comando)} terminó con código ${codigo}: ${salida.trim().split(/\r?\n/).slice(-4).join(" | ")}`)));
	});
}

/**
 * Deja lista la copia gestionada. Idempotente; nunca lanza.
 * @param {{base: string, uv: string, log: (linea: string) => void}} options  `uv`: la ruta o `uv` si ha de salir del PATH.
 * @returns {Promise<{ok: boolean, dir: string}>}
 */
async function prepararKbol({ base, uv, log }) {
	const dir = carpetaDe(base);
	if (estaListo(dir)) {
		if (leerEstado(base)?.estado !== "listo") escribirEstado(base, { estado: "listo" });
		return { ok: true, dir };
	}
	const fase = (nombre) => { log(`kbol: ${nombre}`); escribirEstado(base, { estado: "preparando", fase: nombre }); };
	try {
		if (!fs.existsSync(path.join(dir, "pyproject.toml"))) {
			fase("descargando KBOL " + KBOL.version);
			fs.mkdirSync(base, { recursive: true });
			const temporal = fs.mkdtempSync(path.join(base, "tmp-"));
			try {
				const zip = path.join(temporal, "kbol.zip");
				await descargar(zip);
				fase("descomprimiendo KBOL");
				const salida = path.join(temporal, "contenido");
				fs.mkdirSync(salida);
				await descomprimir(zip, salida);
				const raiz = path.join(salida, KBOL.raiz);
				if (!fs.existsSync(path.join(raiz, "pyproject.toml"))) throw new Error("el zip no trae la carpeta esperada");
				// Una carpeta a medias de un intento anterior se descarta.
				fs.rmSync(dir, { recursive: true, force: true });
				fs.renameSync(raiz, dir);
			} finally {
				fs.rmSync(temporal, { recursive: true, force: true });
			}
		}
		fase("preparando el entorno de KBOL con uv");
		// Por ruta absoluta (H10): un nombre sin ruta se buscaría primero en la carpeta de KBOL.
		if (!path.isAbsolute(uv)) throw new Error("no encuentro uv: no está en el PATH ni lo fija rutas.json");
		await ejecutar(uv, ["sync", "--locked", "--no-dev"], dir, entornoDeHijo("uv-sync", { UV_NO_PROGRESS: "1" }));
		fs.writeFileSync(path.join(dir, MARCA), `${KBOL.version}\n`, "utf8");
		escribirEstado(base, { estado: "listo" });
		log(`kbol: ${KBOL.version} lista en ${dir}`);
		return { ok: true, dir };
	} catch (err) {
		const mensaje = String(err?.message ?? err).slice(0, 600);
		log(`kbol: no se pudo preparar (${mensaje}); se reintentará al abrir la app`);
		try { escribirEstado(base, { estado: "error", mensaje }); } catch { /* sin disco no hay más que hacer */ }
		return { ok: false, dir };
	}
}

module.exports = { KBOL, MARCA, ESTADO, carpetaBase, carpetaDe, archivoEstado, estaListo, leerEstado, prepararKbol };
