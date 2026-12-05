// Comprueba que lo que se distribuye lleva sus avisos de terceros.
//
//   node scripts/verify-third-party.mjs <dist/win-unpacked>   el instalador ya empaquetado (desktop-dist-win.mjs)
//   node scripts/verify-third-party.mjs <.next/standalone>    modo rápido, antes de empaquetar
//
// Instalador: existen THIRD-PARTY-NOTICES.md y los SBOM en resources/licenses/third-party, las licencias de
// Electron y Chromium en la raíz, licenses/tools (y licenses/stt si el motor de dictado va dentro), y todo
// paquete presente en resources/server/standalone/node_modules (a cualquier profundidad) y en app.asar tiene
// su entrada «nombre@versión» en THIRD-PARTY-NOTICES.md. Los avisos salen de .next/third-party (modo rápido) o
// del propio instalador. Falla con la lista de lo que falte.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { extractFile, listPackage } from "@electron/asar";
import { installedPackages, localPathsIn, missingFromNotices } from "./third-party.mjs";

const root = resolve(import.meta.dirname, "..");
const target = process.argv[2] ? resolve(process.argv[2]) : null;
if (!target || !existsSync(target)) {
	console.error("Uso: node scripts/verify-third-party.mjs <dist/win-unpacked | .next/standalone>");
	process.exit(2);
}

const problems = [];
const must = (condition, message) => { if (!condition) problems.push(message); };
const nonEmpty = (file) => existsSync(file) && statSync(file).size > 0;

const installer = existsSync(join(target, "resources"));
const resources = join(target, "resources");
const generated = installer ? join(resources, "licenses", "third-party") : join(root, ".next", "third-party");
const standalone = installer ? join(resources, "server", "standalone") : target;
const NOTICES = "THIRD-PARTY-NOTICES.md";
const SBOMS = ["sbom-npm.cdx.json", "sbom-components.cdx.json", "sbom-kbol.cdx.json", "sbom-kbol-di.cdx.json"];

for (const name of [NOTICES, ...SBOMS]) must(nonEmpty(join(generated, name)), `falta ${join("licenses", "third-party", name)} (o está vacío)`);

if (installer) {
	for (const name of ["LICENSE.electron.txt", "LICENSES.chromium.html"]) must(nonEmpty(join(target, name)), `falta ${name} en la raíz del instalador`);
	must(existsSync(join(resources, "licenses", "tools")), "falta resources/licenses/tools");
	if (existsSync(join(resources, "stt"))) must(existsSync(join(resources, "licenses", "stt")), "el motor de dictado va en el instalador pero falta resources/licenses/stt");
	// Nada de rutas del equipo que compila en lo generado.
	if (existsSync(generated)) {
		for (const name of readdirSync(generated)) {
			const leaks = localPathsIn(readFileSync(join(generated, name), "utf8"));
			must(leaks.length === 0, `${name} contiene rutas del equipo (${leaks.join(", ")})`);
		}
	}
}

const notices = nonEmpty(join(generated, NOTICES)) ? readFileSync(join(generated, NOTICES), "utf8") : "";
const listed = (notices.match(/^### \S+@\S+$/gm) ?? []).length;

/** Los paquetes de app.asar: cada carpeta con package.json bajo un node_modules. */
function asarPackages(asar) {
	const found = [];
	for (const entry of listPackage(asar)) {
		const normalized = entry.replaceAll("\\", "/").replace(/^\//, "");
		const match = /^(?:.*\/)?node_modules\/((?:@[^/]+\/)?[^/@][^/]*)\/package\.json$/.exec(normalized);
		if (!match) continue;
		const manifest = JSON.parse(extractFile(asar, entry.slice(1)).toString("utf8"));
		found.push({ name: manifest.name, version: manifest.version, where: `app.asar:${normalized}` });
	}
	return found;
}

const server = installedPackages(standalone);
must(server.packages.length > 0, `no se encontró ningún paquete en ${installer ? "resources/server/standalone" : "el servidor"} (¿ruta equivocada?)`);
const missingServer = missingFromNotices(server.packages, notices);
must(missingServer.length === 0, `paquetes del servidor sin aviso en ${NOTICES} (${missingServer.length}):\n    ${missingServer.join("\n    ")}`);

let asarCount = 0;
if (installer) {
	const asar = join(resources, "app.asar");
	must(existsSync(asar), "falta resources/app.asar");
	if (existsSync(asar)) {
		const packages = asarPackages(asar);
		asarCount = new Set(packages.map((p) => `${p.name}@${p.version}`)).size;
		const missingAsar = missingFromNotices(packages, notices);
		must(missingAsar.length === 0, `paquetes de app.asar sin aviso en ${NOTICES} (${missingAsar.length}):\n    ${missingAsar.join("\n    ")}`);
	}
}
// Carpetas sin package.json (el trazado de Next a veces lo deja fuera): no hay versión que comprobar, pero
// el nombre, tomado de la ruta, debe tener al menos una entrada.
const nameless = [...new Set(server.skipped.map((dir) => /node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)$/.exec(dir)?.[1]?.replaceAll("\\", "/") ?? dir))];
const unlisted = nameless.filter((name) => !notices.includes(`\n### ${name}@`));
must(unlisted.length === 0, `carpetas de node_modules sin package.json y sin aviso por nombre en ${NOTICES}:\n    ${unlisted.join("\n    ")}`);
if (nameless.length > 0) console.warn(`[verify-third-party] AVISO: sin package.json (comprobadas solo por nombre): ${nameless.join(", ")}`);

if (problems.length > 0) {
	console.error(`[verify-third-party] FALLO (${problems.length}):\n  - ${problems.join("\n  - ")}`);
	process.exit(1);
}
console.log(`[verify-third-party] OK (${installer ? "instalador" : "servidor"}): ${new Set(server.packages.map((p) => `${p.name}@${p.version}`)).size} paquetes del servidor${installer ? `, ${asarCount} de app.asar` : ""}; ${listed} entradas en ${NOTICES}`);
