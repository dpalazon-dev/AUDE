// Descarga y verifica las herramientas que el instalador lleva consigo, para que
// quien instale la app no tenga que instalar nada a mano. Quedan en vendor/tools,
// que el desarrollo lee directamente y que el instalador copia a resources/tools:
//
//   vendor/tools/uv/uv.exe   uv (astral-sh/uv): prepara KBOL y Docling
//   vendor/tools/git/        MinGit (Git for Windows): git, y el `sh` que ejecuta
//                            el gancho pre-commit de la base de conocimiento
//
// Cada descarga se fija por SHA-256; si no coincide, se aborta. Las descargas se
// guardan en vendor/tools-cache, así que una segunda ejecución es instantánea y sin red.
// Uso: node scripts/tools-fetch.mjs [--check]   (--check: solo verifica, sin red)
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const root = join(import.meta.dirname, "..");
const vendor = join(root, "vendor", "tools");
const cache = join(root, "vendor", "tools-cache");

/** uv 0.13.10 (24-nov-2026), Windows x64. SHA-256 publicado por Astral junto al zip. */
export const UV = {
	name: "uv-0.13.10-x86_64-pc-windows-msvc.zip",
	version: "0.13.10",
	url: "https://github.com/astral-sh/uv/releases/download/0.13.10/uv-x86_64-pc-windows-msvc.zip",
	sha256: "297b3881fe1adfb922becc2c1613202abb41dc83ea5ff43d472aa087ca1f8683",
};

/** MinGit 2.56.1 (Git for Windows v2.56.1.windows.1, 10-nov-2026), x64. Es la variante
 *  con `sh` y las utilidades POSIX que usa el gancho (grep, head, tr, mktemp…). El SHA-256
 *  lo calculó este repositorio al descargarlo: Git for Windows no lo publica junto al zip. */
export const GIT = {
	name: "MinGit-2.56.1-64-bit.zip",
	version: "2.56.1",
	url: "https://github.com/git-for-windows/git/releases/download/v2.56.1.windows.1/MinGit-2.56.1-64-bit.zip",
	sha256: "4a92850b6e917da4fd010669b614b55dccf5b0ec333a534cc4be4700dfefdafd",
};

async function sha256(file) {
	const hash = createHash("sha256");
	await pipeline(createReadStream(file), hash);
	return hash.digest("hex");
}

/** Una copia en caché y verificada de `item`; la descarga si hace falta. */
async function obtain(item, offline) {
	mkdirSync(cache, { recursive: true });
	const file = join(cache, item.name);
	if (existsSync(file) && (await sha256(file)) === item.sha256) return file;
	if (offline) throw new Error(`Falta o no coincide ${item.name} (ejecuta node scripts/tools-fetch.mjs)`);
	console.log(`[tools-fetch] Descargando ${item.name}…`);
	const res = await fetch(item.url, { redirect: "follow" });
	if (!res.ok || !res.body) throw new Error(`No se pudo descargar ${item.url} (${res.status})`);
	const partial = `${file}.part`;
	await pipeline(Readable.fromWeb(res.body), createWriteStream(partial));
	const actual = await sha256(partial);
	if (actual !== item.sha256) {
		rmSync(partial, { force: true });
		throw new Error(`SHA-256 de ${item.name} no coincide: ${actual}`);
	}
	renameSync(partial, file);
	return file;
}

/** bsdtar lee zip (Windows 10+, macOS). En Windows se llama al del sistema: el tar de Git
 *  puede ir antes en el PATH y ni lee zip ni acepta rutas con unidad. */
function unzip(zip, destination) {
	const tar = process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\Windows", "System32", "tar.exe") : "tar";
	mkdirSync(destination, { recursive: true });
	execFileSync(tar, ["-xf", zip, "-C", destination], { stdio: "inherit" });
}

/** Qué hay ya en vendor/tools: la versión instalada de cada herramienta, o null. */
function instalado() {
	try { return JSON.parse(readFileSync(join(vendor, "tools.json"), "utf8")); } catch { return {}; }
}

export const ARCHIVOS = {
	uv: join("uv", "uv.exe"),
	git: join("git", "cmd", "git.exe"),
	sh: join("git", "usr", "bin", "sh.exe"),
};

/** Comprueba que lo desempaquetado está completo. */
export function verificarHerramientas(dir = vendor) {
	const faltan = Object.values(ARCHIVOS).filter((f) => !existsSync(join(dir, f)));
	if (faltan.length > 0) throw new Error(`Faltan archivos en ${dir}: ${faltan.join(", ")}`);
}

export async function fetchTools({ offline = false } = {}) {
	const previo = instalado();
	for (const [clave, item, comprobar] of [["uv", UV, ARCHIVOS.uv], ["git", GIT, ARCHIVOS.git]]) {
		const zip = await obtain(item, offline);
		if (previo[clave] === item.sha256 && existsSync(join(vendor, comprobar))) continue;
		const destino = join(vendor, clave);
		rmSync(destino, { recursive: true, force: true });
		const temporal = mkdtempSync(join(cache, `${clave}-`));
		try {
			unzip(zip, temporal);
			mkdirSync(vendor, { recursive: true });
			if (clave === "uv") {
				// Solo uv.exe: uvw y uvx no se usan.
				mkdirSync(destino, { recursive: true });
				renameSync(join(temporal, "uv.exe"), join(destino, "uv.exe"));
			} else renameSync(temporal, destino);
		} finally {
			rmSync(temporal, { recursive: true, force: true });
		}
		previo[clave] = item.sha256;
	}
	verificarHerramientas();
	writeFileSync(join(vendor, "tools.json"), JSON.stringify({ ...previo, uvVersion: UV.version, gitVersion: GIT.version }, null, 2) + "\n");
	console.log(`[tools-fetch] Herramientas listas en ${vendor} (uv ${UV.version}, MinGit ${GIT.version})`);
}

if (import.meta.main ?? process.argv[1]?.endsWith("tools-fetch.mjs")) {
	await fetchTools({ offline: process.argv.includes("--check") });
}
