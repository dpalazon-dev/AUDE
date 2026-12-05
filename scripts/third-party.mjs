// Avisos de terceros y SBOM del instalador. Se ejecuta al final de build-server.mjs y deja en
// .next/third-party (que electron-builder copia a resources/licenses/third-party):
//
//   THIRD-PARTY-NOTICES.md     avisos, obligaciones especiales y textos de licencia
//   sbom-npm.cdx.json          `npm sbom` filtrado a producción (superconjunto de lo distribuido)
//   sbom-kbol.cdx.json         componentes Python de KBOL que la app instala en tiempo de ejecución
//   sbom-kbol-di.cdx.json      ídem para tools/di
//   sbom-components.cdx.json   lo que no es npm ni PyPI: Electron, uv, MinGit, motor de dictado, modelo
//
// Política: todo paquete npm de producción debe tener una licencia SPDX de la lista permitida y al
// menos un texto de licencia; si no, el script falla salvo excepción verificada en
// scripts/third-party-exceptions.json. Lo mismo rige para los componentes que un binario nativo declara
// en su propio SBOM (Skia y las crates de Rust de @napi-rs/canvas): su licencia debe estar en la lista o
// tener excepción, y los textos de las licencias que no traen fichero propio salen de
// scripts/third-party-spdx-texts.json. No hay dependencias nuevas: usa `npm sbom`, `uv export` y
// los módulos de node.
//
// Uso: node scripts/third-party.mjs [--offline-ok]
//   --offline-ok  si no hay red para bajar KBOL, marca los SBOM de Python como no generados en vez de
//                 fallar. Solo para desarrollo local: la compilación de publicación NO lo usa.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { UV, GIT, ARCHIVOS } from "./tools-fetch.mjs";
import { ENGINE, MODEL } from "./stt-fetch.mjs";

const root = join(import.meta.dirname, "..");
const require = createRequire(import.meta.url);

/** Licencias SPDX compatibles con AGPL-3.0-only y con la distribución del instalador. */
export const ALLOWED = [
	"MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "0BSD", "Unlicense", "CC0-1.0", "BlueOak-1.0.0",
	"Python-2.0", "MPL-2.0", "LGPL-3.0-or-later", "CC-BY-4.0", "WTFPL", "OFL-1.1",
	// Permisivas; las usan los componentes embebidos en binarios nativos (Skia: FreeType, ICU, libjpeg-turbo, libpng, zlib).
	"Zlib", "FTL", "ICU", "libpng-2.0", "Unicode-3.0", "IJG",
];
/** Licencias permitidas cuyo texto no trae el SBOM de un binario nativo: se vuelca el de SPDX (third-party-spdx-texts.json). */
export const SPDX_TEXT_LICENSES = ["Zlib", "FTL", "ICU", "libpng-2.0", "Unicode-3.0", "IJG"];
const allowedSet = new Set(ALLOWED.map((id) => id.toLowerCase()));

/** Licencias que obligan a algo más que conservar el aviso. */
const SPECIAL = [
	["LGPL", /^lgpl-/i],
	["MPL-2.0", /^mpl-2\.0$/i],
	["CC-BY-4.0", /^cc-by-/i],
	["OFL-1.1", /^ofl-/i],
	["GPL", /^a?gpl-/i],
	["FTL", /^ftl$/i],
	["IJG", /^ijg$/i],
	["Unicode", /^(icu|unicode-3\.0)$/i],
];
const specialOf = (id) => SPECIAL.find(([, re]) => re.test(id))?.[0] ?? null;

// ---------------------------------------------------------------------------------------------
// Expresiones SPDX
// ---------------------------------------------------------------------------------------------

/** Analiza una expresión SPDX (AND, OR, paréntesis, WITH). Lanza si está mal formada.
 *  @returns {{op: "id", id: string} | {op: "AND" | "OR", args: any[]}} */
export function parseSpdx(expression) {
	const tokens = String(expression).match(/\(|\)|[^\s()]+/g) ?? [];
	let i = 0;
	const fail = () => { throw new Error(`Expresión de licencia no válida: «${expression}»`); };
	const atom = () => {
		const token = tokens[i++];
		if (token === undefined) fail();
		if (token === "(") {
			const inner = or();
			if (tokens[i++] !== ")") fail();
			return inner;
		}
		if (token === ")" || /^(and|or|with)$/i.test(token)) fail();
		if (/^with$/i.test(tokens[i] ?? "")) { i++; if (tokens[i++] === undefined) fail(); }
		return { op: "id", id: token };
	};
	const chain = (name, next) => () => {
		const args = [next()];
		while (new RegExp(`^${name}$`, "i").test(tokens[i] ?? "")) { i++; args.push(next()); }
		return args.length === 1 ? args[0] : { op: name, args };
	};
	const and = chain("AND", atom);
	const or = chain("OR", and);
	const tree = or();
	if (i !== tokens.length) fail();
	return tree;
}

/** ¿Cumple la expresión la lista permitida? OR: basta una alternativa; AND: todas. */
export function isAllowed(expression) {
	const check = (node) => node.op === "id" ? allowedSet.has(node.id.toLowerCase()) : node.op === "OR" ? node.args.some(check) : node.args.every(check);
	try { return check(parseSpdx(expression)); } catch { return false; }
}

/** Licencias con obligaciones especiales que la expresión impone de verdad: en un OR se elige la
 *  alternativa con menos (una permisiva elimina la obligación). Devuelve ids SPDX. */
export function specialLicenses(expression) {
	const need = (node) => {
		if (node.op === "id") return specialOf(node.id) ? [node.id] : [];
		const sets = node.args.map(need);
		return node.op === "OR" ? sets.reduce((a, b) => (b.length < a.length ? b : a)) : [...new Set(sets.flat())];
	};
	try { return need(parseSpdx(expression)); } catch { return []; }
}
export { specialOf };

/** Identificadores de licencia de una expresión SPDX (sin operadores). Vacío si está mal formada. */
export function licenseIds(expression) {
	const walk = (node) => node.op === "id" ? [node.id] : node.args.flatMap(walk);
	try { return [...new Set(walk(parseSpdx(expression)))]; } catch { return []; }
}

/** Expresión de un componente CycloneDX; varias entradas se exigen todas (criterio conservador). */
export function licenseOfComponent(component) {
	const parts = (component.licenses ?? []).map((l) => l.expression ?? l.license?.id ?? l.license?.name).filter(Boolean);
	if (parts.length === 0) return null;
	return parts.length === 1 ? parts[0] : parts.map((p) => `(${p})`).join(" AND ");
}

// ---------------------------------------------------------------------------------------------
// Textos de licencia
// ---------------------------------------------------------------------------------------------

const normalizeText = (text) => text.replace(/\r\n?/g, "\n").trim();
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

/** Ficheros de licencia o aviso en la raíz de un paquete. */
export function licenseFileNames(names) {
	return names.filter((n) => /^(licen[cs]e|licen[cs]es|copying|notice|unlicen[cs]e)([.\-_].*)?$/i.test(n) && !/\.(js|mjs|cjs|ts|json|map)$/i.test(n)).sort();
}

/** Deduplica textos idénticos (mismo hash tras normalizar saltos de línea). Los identificadores
 *  L001, L002… se asignan por orden de primera aparición.
 *  @param {{owner: string, file: string, text: string}[]} entries
 *  @returns {{unique: {id: string, sha256: string, text: string, usedBy: string[]}[], idOf: string[]}} */
export function dedupeTexts(entries) {
	const byHash = new Map();
	const idOf = entries.map((entry) => {
		const text = normalizeText(entry.text);
		// Dos textos que solo difieren en espacios o saltos de línea son el mismo texto.
		const hash = sha256(text.replace(/\s+/g, " "));
		let item = byHash.get(hash);
		if (!item) {
			item = { id: `L${String(byHash.size + 1).padStart(3, "0")}`, sha256: hash, text, usedBy: [] };
			byHash.set(hash, item);
		}
		if (!item.usedBy.includes(entry.owner)) item.usedBy.push(entry.owner);
		return item.id;
	});
	return { unique: [...byHash.values()], idOf };
}

// ---------------------------------------------------------------------------------------------
// Inventario
// ---------------------------------------------------------------------------------------------

const keyOf = (pkg) => `${pkg.name}@${pkg.version}`;

/** Paquetes npm (de primer nivel de cada node_modules, con scopes) bajo `dir`, a cualquier
 *  profundidad. Es un recorrido real del árbol, no la lista de dependencias declaradas.
 *  @returns {{packages: {name: string, version: string, dir: string}[], skipped: string[]}} */
export function installedPackages(dir) {
	const packages = [];
	const skipped = [];
	const readPackage = (packageDir) => {
		try {
			const manifest = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
			if (typeof manifest.name !== "string" || typeof manifest.version !== "string") throw new Error("sin nombre o versión");
			packages.push({ name: manifest.name, version: manifest.version, dir: packageDir });
		} catch { skipped.push(packageDir); }
	};
	const walk = (current) => {
		let entries;
		try { entries = readdirSync(current, { withFileTypes: true }); } catch { return; }
		for (const entry of entries) {
			if (!entry.isDirectory()) continue;
			const child = join(current, entry.name);
			if (entry.name === "node_modules") {
				for (const item of readdirSync(child, { withFileTypes: true })) {
					if (!item.isDirectory() || item.name.startsWith(".")) continue;
					const itemDir = join(child, item.name);
					if (item.name.startsWith("@")) {
						for (const scoped of readdirSync(itemDir, { withFileTypes: true })) if (scoped.isDirectory()) readPackage(join(itemDir, scoped.name));
					} else readPackage(itemDir);
				}
			}
			walk(child);
		}
	};
	walk(dir);
	return { packages, skipped };
}

/** Qué paquetes de `packages` (name, version) no aparecen en los avisos generados. Cada paquete
 *  tiene un encabezado `### nombre@versión` en THIRD-PARTY-NOTICES.md. */
export function missingFromNotices(packages, notices) {
	const listed = new Set([...notices.matchAll(/^### (\S+@\S+)$/gm)].map((m) => m[1]));
	return [...new Set(packages.map(keyOf))].filter((key) => !listed.has(key)).sort();
}

const npmCli = () => {
	if (process.env.npm_execpath?.endsWith(".js")) return process.env.npm_execpath;
	const next = join(dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
	return existsSync(next) ? next : join(dirname(process.execPath), "..", "lib", "node_modules", "npm", "bin", "npm-cli.js");
};
const npm = (...args) => execFileSync(process.execPath, [npmCli(), ...args], { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });

/** Normaliza una URL de repositorio a https. */
const httpsUrl = (url) => {
	if (!url) return null;
	const clean = String(url).replace(/^git\+/, "").replace(/\.git$/, "");
	const github = /^(?:github:|git@github\.com:)?([\w.-]+\/[\w.-]+)$/.exec(clean);
	if (github) return `https://github.com/${github[1]}`;
	return clean.replace(/^git:\/\//, "https://").replace(/^ssh:\/\/git@/, "https://");
};

/** Rutas de node_modules que lista `npm ls --all --parseable` (con `--omit=dev` si se pide), por nombre@versión. */
function npmDirs(omitDev) {
	const dirs = new Map();
	for (const line of npm("ls", ...(omitDev ? ["--omit=dev"] : []), "--all", "--parseable").split(/\r?\n/).filter(Boolean)) {
		if (line === root) continue;
		try {
			const manifest = JSON.parse(readFileSync(join(line, "package.json"), "utf8"));
			const key = `${manifest.name}@${manifest.version}`;
			if (!dirs.has(key)) dirs.set(key, line);
		} catch { /* ruta que npm lista pero no está instalada (opcional de otra plataforma) */ }
	}
	return dirs;
}

/** El inventario npm: el SBOM de producción más, por paquete, dónde está en node_modules y su licencia.
 *
 *  `npm sbom --omit dev` NO sirve tal cual: omite paquetes de producción (en este árbol, ms, debug,
 *  yargs-parser, agent-base…: unos 70 que el servidor lleva) aunque `npm ls --omit=dev` los resuelve. Se
 *  toma por tanto el SBOM completo de npm y se filtra a los paquetes que `npm ls --omit=dev --all` instala.
 *
 *  Además, si el servidor standalone ya está compilado, se añade todo paquete que lleve y no sea de
 *  producción: el trazado de Next arrastra algunos de desarrollo (cadena de electron-builder). Si se
 *  distribuyen, necesitan su aviso aunque no deberían estar. */
function npmInventory() {
	const full = JSON.parse(npm("sbom", "--sbom-format", "cyclonedx"));
	const prod = npmDirs(true);
	const everything = npmDirs(false);
	const standalone = join(root, ".next", "standalone");
	const swept = new Set();
	if (existsSync(join(standalone, "server.js"))) {
		for (const pkg of installedPackages(standalone).packages) {
			const key = keyOf(pkg);
			if (prod.has(key)) continue;
			if (!everything.has(key)) throw new Error(`El servidor lleva ${key}, que no está instalado en node_modules`);
			prod.set(key, everything.get(key));
			swept.add(key);
		}
	}
	const dirs = prod;
	const nameOf = (component) => (component.group ? `${component.group}/${component.name}` : component.name);
	const bomKeys = new Set(full.components.map((c) => `${nameOf(c)}@${c.version}`));
	const absent = [...dirs.keys()].filter((key) => !bomKeys.has(key));
	if (absent.length > 0) throw new Error(`Paquetes que npm sbom no lista: ${absent.join(", ")}`);
	const components = full.components.filter((c) => dirs.has(`${nameOf(c)}@${c.version}`)).map((c) => {
		if (!swept.has(`${nameOf(c)}@${c.version}`)) return c;
		return { ...c, properties: [...(c.properties ?? []), { name: "harnessacademico:note", value: "development dependency carried into the server payload by Next's file tracing" }] };
	});
	const refs = new Set(components.map((c) => c["bom-ref"]));
	const rootPackage = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
	// El nombre del componente raíz sale del directorio de trabajo: lo fijamos al del paquete.
	const rootRef = `${rootPackage.name}@${rootPackage.version}`;
	const renamed = (ref) => (ref === full.metadata.component["bom-ref"] ? rootRef : ref);
	const bom = {
		...full,
		metadata: { ...full.metadata, component: { ...full.metadata.component, name: rootPackage.name, "bom-ref": rootRef } },
		components,
		dependencies: (full.dependencies ?? [])
			.map((d) => ({ ...d, ref: renamed(d.ref), dependsOn: (d.dependsOn ?? []).filter((r) => refs.has(r)) }))
			.filter((d) => d.ref === rootRef || refs.has(d.ref)),
	};
	const packages = components.map((component) => {
		const name = nameOf(component);
		const dir = dirs.get(`${name}@${component.version}`);
		const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
		const repository = httpsUrl(component.externalReferences?.find((r) => r.type === "vcs")?.url ?? (typeof manifest.repository === "string" ? manifest.repository : manifest.repository?.url));
		const tarball = component.externalReferences?.find((r) => r.type === "distribution")?.url ?? null;
		return { name, version: component.version, dir, license: licenseOfComponent(component) ?? (typeof manifest.license === "string" ? manifest.license : null), repository, tarball };
	});
	return { bom, packages: packages.sort((x, y) => keyOf(x).localeCompare(keyOf(y))) };
}

// ---------------------------------------------------------------------------------------------
// Política y excepciones
// ---------------------------------------------------------------------------------------------

/** Plataformas, arquitecturas y ABI de los paquetes de binario nativo (`-win32-x64-msvc`, `-linux-arm-gnueabihf`, `-linuxmusl-x64`…). */
const PLATFORMS = "win32|darwin|linux|linuxmusl|android|freebsd";
const ARCH_ABI = "(?:x64|arm64|arm|ia32|ppc64|riscv64|s390x|wasm32)(?:-(?:msvc|gnu|musl|gnueabihf|eabi))?";

/** Expresión regular de un `namePattern` de excepción: un prefijo literal terminado en «-» y un único «*» final,
 *  que solo casa con un sufijo de plataforma conocido (plataforma, arquitectura y ABI; solo arquitectura y ABI si el prefijo ya acaba en una plataforma). `@napi-rs/canvas-*` casa con `@napi-rs/canvas-linux-x64-gnu`
 *  y no con `@napi-rs/canvas`, `@napi-rs/canvas-extra` ni `@napi-rs/canvas-linux-x64-gnu-extra`. Lanza si el patrón no es válido. */
export function platformNameRegex(pattern) {
	const match = /^((?:@[a-z0-9._-]+\/)?[a-z0-9._-]*-)\*$/.exec(String(pattern));
	if (!match) throw new Error(`namePattern no válido: «${pattern}» (se espera prefijo terminado en «-» y un solo «*» final)`);
	const prefix = match[1].replace(/[\^$.*+?()[\]{}|/-]/g, "\\$&");
	// Si el prefijo ya fija la plataforma (`@img/sharp-win32-*`), el comodín es solo arquitectura y ABI.
	const fixesPlatform = new RegExp(`-(?:${PLATFORMS})-$`).test(match[1]);
	return new RegExp(`^${prefix}${fixesPlatform ? "" : `(?:${PLATFORMS})-`}${ARCH_ABI}$`);
}

/** La excepción de un paquete: la de clave exacta `nombre@version` o, si no, la de un `namePattern` de la misma versión exacta. */
export function exceptionFor(exceptions, name, version) {
	const exact = exceptions[`${name}@${version}`];
	if (exact) return exact;
	for (const item of Object.values(exceptions)) {
		if (item.namePattern !== undefined && item.version === version && platformNameRegex(item.namePattern).test(name)) return item;
	}
	return null;
}

/** Carga las excepciones y los textos de licencia verificados que aportan (scripts/third-party-texts).
 *  @returns {Record<string, any>} */
export function loadExceptions() {
	const data = JSON.parse(readFileSync(join(import.meta.dirname, "third-party-exceptions.json"), "utf8"));
	const exceptions = {};
	for (const [key, item] of Object.entries(data)) {
		if (key.startsWith("_")) continue;
		if (typeof item.license !== "string" || !item.verified?.source || !item.verified?.on) {
			throw new Error(`Excepción ${key}: faltan license, verified.source o verified.on`);
		}
		const texts = (item.texts ?? []).map((t) => {
			const text = readFileSync(join(import.meta.dirname, t.path), "utf8");
			if (sha256(normalizeText(text)) !== t.sha256) throw new Error(`Excepción ${key}: ${t.path} no coincide con el sha256 verificado`);
			return { name: `(verified text: ${basename(t.path)})`, text };
		});
		if (item.namePattern !== undefined) {
			platformNameRegex(item.namePattern);
			if (typeof item.version !== "string" || key !== `${item.namePattern}@${item.version}`) {
				throw new Error(`Excepción ${key}: con namePattern la clave es namePattern@version y version es obligatoria (versión exacta)`);
			}
		}
		if (texts.length === 0 && !item.noText && !item.buildOnly && item.packageLicenseSha256 === undefined) {
			throw new Error(`Excepción ${key}: sin texts, sin packageLicenseSha256 y sin noText ni buildOnly que expliquen la ausencia`);
		}
		exceptions[key] = { ...item, texts };
	}
	return exceptions;
}

/** Textos SPDX sellados de las licencias de los componentes embebidos. Falla si falta alguno de
 *  `SPDX_TEXT_LICENSES` o si un fichero no coincide con su sha256.
 *  @returns {{tag: string, texts: Map<string, {id: string, text: string, source: string}>, icuLicense: {text: string, source: string, commit: string}}} */
export function loadSpdxTexts() {
	const data = JSON.parse(readFileSync(join(import.meta.dirname, "third-party-spdx-texts.json"), "utf8"));
	if (!/^v\d+\.\d+/.test(data.tag ?? "")) throw new Error("third-party-spdx-texts.json: falta la etiqueta fija de license-list-data");
	const texts = new Map();
	for (const id of SPDX_TEXT_LICENSES) {
		const item = data.texts?.[id];
		if (!item) throw new Error(`third-party-spdx-texts.json: falta el texto de ${id}`);
		if (!item.source?.includes(`/license-list-data/${data.tag}/`)) throw new Error(`third-party-spdx-texts.json: ${id} no apunta a la etiqueta ${data.tag}`);
		const text = readFileSync(join(import.meta.dirname, item.path), "utf8");
		if (sha256(normalizeText(text)) !== item.sha256) throw new Error(`third-party-spdx-texts.json: ${item.path} no coincide con el sha256 sellado`);
		texts.set(id.toLowerCase(), { id, text, source: item.source });
	}
	const icu = data.vendored?.ICU;
	if (!icu) throw new Error("third-party-spdx-texts.json: falta vendored.ICU (el LICENSE completo de ICU que vendoriza Skia)");
	if (icu.commit !== ICU.commit || icu.source !== icuLicenseUrl(ICU.repository, ICU.commit)) throw new Error(`third-party-spdx-texts.json: vendored.ICU no apunta al commit verificado (${ICU.commit})`);
	const icuText = readFileSync(join(import.meta.dirname, icu.path), "utf8");
	if (sha256(normalizeText(icuText)) !== icu.sha256) throw new Error(`third-party-spdx-texts.json: ${icu.path} no coincide con el sha256 sellado`);
	return { tag: data.tag, texts, icuLicense: { text: icuText, source: icu.source, commit: icu.commit } };
}

/** Aplica la política a cada paquete: licencia efectiva, textos y errores. Pura sobre sus entradas
 *  salvo la lectura de los ficheros de licencia de `pkg.dir`. */
export function applyPolicy(packages, exceptions) {
	const errors = [];
	const resolved = packages.map((pkg) => {
		const key = keyOf(pkg);
		const exception = exceptionFor(exceptions, pkg.name, pkg.version);
		const files = [];
		if (pkg.dir) {
			for (const name of licenseFileNames(readdirSync(pkg.dir))) {
				const file = join(pkg.dir, name);
				if (!statSync(file).isFile() || statSync(file).size > 512 * 1024) continue;
				files.push({ name, text: readFileSync(file, "utf8") });
			}
		}
		if (exception?.packageLicenseSha256 && !files.some((f) => sha256(normalizeText(f.text)) === exception.packageLicenseSha256)) {
			errors.push(`${key}: ningún fichero de licencia del paquete coincide con el sha256 verificado de la excepción`);
		}
		files.push(...(exception?.texts ?? []));
		const license = exception ? exception.license : pkg.license;
		if (!pkg.dir) errors.push(`${key}: está en el SBOM pero no instalado en node_modules`);
		else if (!license) errors.push(`${key}: sin licencia declarada y sin excepción verificada`);
		else if (!exception && !isAllowed(license)) errors.push(`${key}: licencia «${license}» fuera de la lista permitida y sin excepción verificada`);
		if (pkg.dir && files.length === 0 && !exception?.noText) errors.push(`${key}: sin ningún fichero de licencia ni texto en excepciones`);
		return { ...pkg, license, files, exception };
	});
	// La LGPL exige acompañar su texto: debe haber uno entre los de los paquetes.
	const lgpl = resolved.filter((p) => p.license && specialLicenses(p.license).some((id) => specialOf(id) === "LGPL"));
	const hasLgplText = resolved.some((p) => p.files.some((f) => /GNU LESSER GENERAL PUBLIC LICENSE/i.test(f.text)));
	if (lgpl.length > 0 && !hasLgplText) errors.push(`licencia LGPL (${lgpl.map(keyOf).join(", ")}) sin el texto de la LGPL entre los textos de licencia`);
	return { resolved, errors };
}

// ---------------------------------------------------------------------------------------------
// Componentes que no son npm
// ---------------------------------------------------------------------------------------------

const sha = (hex) => [{ alg: "SHA-256", content: hex }];

/** Componentes que un binario nativo declara en el SBOM CycloneDX que publica junto a él (`sbom.cdx.json`):
 *  Skia y sus dependencias en C++, o las crates de Rust. Se omiten el propio fichero y lo que es código del
 *  propio paquete (`cdx:rust:source=local`). */
export function embeddedComponents(bom) {
	return (bom?.components ?? [])
		.filter((c) => c.type !== "file" && !(c.properties ?? []).some((p) => p.name === "cdx:rust:source" && p.value === "local"))
		.map((c) => ({ component: c, name: c.name, version: c.version ?? "", license: licenseOfComponent(c) }));
}

/** Los paquetes con binario nativo: con SBOM propio (`withSbom`) y sin él (`withoutSbom`: el aviso lo dice). */
function nativeInventory(packages) {
	const withSbom = [];
	const withoutSbom = [];
	for (const pkg of packages) {
		const sbomFile = join(pkg.dir, "sbom.cdx.json");
		if (existsSync(sbomFile)) {
			withSbom.push({ pkg, components: embeddedComponents(JSON.parse(readFileSync(sbomFile, "utf8"))) });
		} else if (readdirSync(pkg.dir).some((name) => name.endsWith(".node"))) {
			withoutSbom.push(pkg);
		}
	}
	return { withSbom, withoutSbom };
}

/** Aplica la política a lo que llevan dentro los binarios nativos: la licencia efectiva (la de la excepción
 *  verificada si la hay, si no la del SBOM del paquete) debe estar en la lista permitida. Sin licencia, o fuera
 *  de la lista y sin excepción, es un error. Las crates de compilación (`buildOnly` en su excepción) no se
 *  enlazan en el binario: se conservan, marcadas, para documentarlas, pero no cuentan como distribuidas.
 *  @returns {{withSbom: {pkg: any, components: any[]}[], withoutSbom: any[], errors: string[]}} */
export function applyNativePolicy(native, exceptions) {
	const errors = [];
	const withSbom = native.withSbom.map(({ pkg, components }) => ({
		pkg,
		components: components.map((c) => {
			const key = `${c.name}@${c.version}`;
			const exception = exceptions[key] ?? null;
			const license = exception ? exception.license : c.license;
			const where = `${key} (${keyOf(pkg)})`;
			if (!license) errors.push(`${where}: sin licencia declarada en el SBOM del paquete y sin excepción verificada`);
			else if (!exception && !isAllowed(license)) errors.push(`${where}: licencia «${license}» fuera de la lista permitida y sin excepción verificada`);
			return { ...c, license, declared: c.license, exception, buildOnly: exception?.buildOnly ?? null };
		}),
	}));
	return { withSbom, withoutSbom: native.withoutSbom, errors };
}

/** El componente tal como lo declara el SBOM del paquete, con la licencia verificada si hay excepción. */
function embeddedBomComponent(c) {
	if (!c.exception) return c.component;
	const properties = [...(c.component.properties ?? []), { name: "harnessacademico:license-verified", value: c.exception.verified.source }];
	if (c.buildOnly) properties.push({ name: "harnessacademico:distribution", value: "build-time-only, not linked into the binary" });
	return { ...c.component, licenses: [{ expression: c.license }], properties };
}

/** CycloneDX de lo que no es npm ni PyPI. `distribution` dice si viaja en el instalador. */
export function componentsBom(rootPackage, native) {
	const electronVersion = JSON.parse(readFileSync(join(root, "node_modules", "electron", "package.json"), "utf8")).version;
	const engineVersion = /-(b\d+)-/.exec(ENGINE.name)?.[1] ?? "unknown";
	const property = (value) => [{ name: "harnessacademico:distribution", value }];
	const components = [
		{
			type: "framework", name: "Electron", version: electronVersion, purl: `pkg:generic/electron@${electronVersion}`,
			licenses: [{ license: { id: "MIT" } }], properties: property("bundled-in-installer"),
			externalReferences: [{ type: "vcs", url: "https://github.com/electron/electron" }],
			description: "Runtime (Chromium and Node.js included). Licences: LICENSE.electron.txt and LICENSES.chromium.html at the installation root.",
		},
		{
			type: "application", name: "uv", version: UV.version, purl: `pkg:generic/uv@${UV.version}`, hashes: sha(UV.sha256),
			licenses: [{ expression: "MIT OR Apache-2.0" }], properties: property("bundled-in-installer"),
			externalReferences: [{ type: "distribution", url: UV.url }, { type: "vcs", url: "https://github.com/astral-sh/uv" }],
		},
		{
			type: "application", name: "MinGit", version: GIT.version, purl: `pkg:generic/mingit@${GIT.version}`, hashes: sha(GIT.sha256),
			licenses: [{ license: { name: "GPL-2.0 (Git) and the licences of the MSYS2 packages it carries; see tools/git" } }], properties: property("bundled-in-installer"),
			externalReferences: [{ type: "distribution", url: GIT.url }, { type: "vcs", url: "https://github.com/git-for-windows/git" }],
		},
		{
			type: "application", name: "whisper.cpp (parakeet-cli and ggml libraries)", version: engineVersion, purl: `pkg:generic/whisper.cpp@${engineVersion}`, hashes: sha(ENGINE.sha256),
			licenses: [{ license: { id: "MIT" } }], properties: property("bundled-in-installer"),
			externalReferences: [{ type: "distribution", url: ENGINE.url }, { type: "vcs", url: "https://github.com/ggml-org/whisper.cpp" }],
		},
		{
			type: "library", name: "Microsoft Visual C++ Redistributable (app-local)", version: "unspecified", purl: "pkg:generic/msvc-redistributable",
			licenses: [{ license: { name: "Visual Studio redistributable code terms" } }], properties: property("bundled-in-installer"),
		},
		{
			type: "machine-learning-model", name: "Parakeet TDT 0.6B v3 (GGUF q8_0)", version: MODEL.name, purl: "pkg:generic/parakeet-tdt-0.6b-v3-gguf", hashes: sha(MODEL.sha256),
			licenses: [{ license: { id: "CC-BY-4.0" } }], properties: property("installed-by-app-on-demand"),
			externalReferences: [{ type: "distribution", url: MODEL.url }, { type: "vcs", url: "https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3" }],
			description: "Not in the installer: downloaded on request. Original by NVIDIA (CC-BY-4.0); GGUF conversion by ggml-org (MIT).",
		},
	].map((c) => ({ "bom-ref": `${c.name}@${c.version}`, ...c }));
	// What the native binaries carry inside, as subcomponents of the npm package that ships them.
	for (const { pkg, components: inner } of native.withSbom) {
		components.push({
			type: "library", name: pkg.name, version: pkg.version, "bom-ref": `${pkg.name}@${pkg.version}`,
			purl: `pkg:npm/${pkg.name.replace("@", "%40")}@${pkg.version}`,
			licenses: [{ expression: pkg.license }], properties: property("bundled-in-installer"),
			description: "Native binary: the components below are the ones its own SBOM (sbom.cdx.json) declares.",
			components: inner.map(embeddedBomComponent),
		});
	}
	return {
		bomFormat: "CycloneDX", specVersion: "1.5", version: 1,
		metadata: { component: { type: "application", name: rootPackage.name, version: rootPackage.version, "bom-ref": `${rootPackage.name}@${rootPackage.version}` } },
		components,
	};
}

// ---------------------------------------------------------------------------------------------
// Componentes Python (KBOL, que la app instala en tiempo de ejecución)
// ---------------------------------------------------------------------------------------------

async function kbolArchive(kbol) {
	const cache = join(root, "vendor", "tools-cache");
	mkdirSync(cache, { recursive: true });
	const file = join(cache, basename(kbol.url));
	if (existsSync(file) && sha256Buffer(readFileSync(file)) === kbol.sha256) return file;
	console.log(`[third-party] Descargando ${basename(kbol.url)}…`);
	const res = await fetch(kbol.url, { redirect: "follow" });
	if (!res.ok) throw new Error(`No se pudo descargar ${kbol.url} (${res.status})`);
	const bytes = Buffer.from(await res.arrayBuffer());
	const actual = sha256Buffer(bytes);
	if (actual !== kbol.sha256) throw new Error(`SHA-256 de ${basename(kbol.url)} no coincide: ${actual}`);
	writeFileSync(file, bytes);
	return file;
}
const sha256Buffer = (buffer) => createHash("sha256").update(buffer).digest("hex");

function resolveUv() {
	const bundled = join(root, "vendor", "tools", ARCHIVOS.uv);
	if (existsSync(bundled)) return bundled;
	console.warn("[third-party] AVISO: no hay vendor/tools/uv (ejecuta scripts/tools-fetch.mjs); uso el uv del PATH, que puede ser de otra versión.");
	return "uv";
}

/** Extrae un zip. bsdtar lo lee en Windows (el del sistema, porque el tar de Git no) y macOS; el GNU tar de Linux no,
 *  así que allí se usa unzip. */
function extractZip(zip, dest) {
	const [tool, args, install] = process.platform === "linux"
		? ["unzip", ["-q", zip, "-d", dest], "instala el paquete unzip"]
		: [process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar", ["-xf", zip, "-C", dest], "instala bsdtar (tar.exe viene con Windows 10+, tar con macOS)"];
	try {
		execFileSync(tool, args, { stdio: "inherit" });
	} catch (error) {
		if (error.code === "ENOENT") throw new Error(`no se encuentra \`${tool}\` para extraer el zip de KBOL: ${install}`);
		throw error;
	}
}

/** SBOM CycloneDX de la raíz de KBOL y de tools/di. Devuelve {kbol, di} (objetos) o lanza. */
async function kbolBoms(kbol) {
	const zip = await kbolArchive(kbol);
	const work = mkdtempSync(join(tmpdir(), "third-party-kbol-"));
	try {
		extractZip(zip, work);
		const base = join(work, kbol.raiz);
		const uv = resolveUv();
		const exportBom = (dir) => JSON.parse(execFileSync(uv, ["export", "--format", "cyclonedx1.5", "--frozen", "--no-dev"], {
			cwd: dir, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: { ...process.env, UV_NO_PROGRESS: "1" }, stdio: ["ignore", "pipe", "pipe"],
		}));
		return { kbol: exportBom(base), di: exportBom(join(base, "tools", "di")) };
	} finally {
		rmSync(work, { recursive: true, force: true });
	}
}

// ---------------------------------------------------------------------------------------------
// THIRD-PARTY-NOTICES.md
// ---------------------------------------------------------------------------------------------

const anchor = (id) => `<a id="${id}"></a>`;

function pythonTable(bom) {
	if (!bom) return "_Not generated (`--offline-ok`). This build must not be released._\n";
	const rows = (bom.components ?? []).map((c) => [c.name, c.version ?? "", licenseOfComponent(c) ?? "not stated in uv.lock"]).sort((a, b) => a[0].localeCompare(b[0]));
	return `| Package | Version | Licence |\n| --- | --- | --- |\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n`;
}

/** La FreeType que Skia vendoriza en el binario (SBOM de @napi-rs/canvas): el crédito que pide la FTL lleva el año
 *  de la versión usada. Si cambia el commit, hay que volver a mirarlo (docs/FTL.TXT y los años de la cabecera de
 *  include/freetype/freetype.h en ese commit de https://chromium.googlesource.com/chromium/src/third_party/freetype2). */
export const FREETYPE = { commit: "264b5fbf5b912b39f98d038bf75d39be0a73f21b", version: "2.14.2 plus later commits (2.14.3 development)", year: "2026" };
/** La frase que la FTL sugiere para el crédito, con el año de la versión usada. */
export const FREETYPE_CREDIT = `Portions of this software are copyright © ${FREETYPE.year} The FreeType Project (www.freetype.org). All rights reserved.`;
/** La ICU que Skia vendoriza en el binario (SBOM de @napi-rs/canvas): Chromium `deps/icu`. Su `LICENSE` completo (Unicode-3.0 más los
 *  avisos de datos y herramientas de terceros) se vuelca entero en el apéndice. Si cambia el commit en el SBOM, hay que
 *  volver a bajar ese fichero (scripts/third-party-texts/icu.LICENSE.txt, sellado en third-party-spdx-texts.json),
 *  releerlo y revisar los avisos de «Special obligations». */
export const ICU = { commit: "d578f2e8b7bd5938e21cfb6bf15c079e0aa5b738", repository: "https://chromium.googlesource.com/chromium/deps/icu" };
const icuLicenseUrl = (repository, commit) => `${repository.replace(/\.git$/, "")}/+/${commit}/LICENSE`;
/** Frase que exige la licencia IJG cuando solo se distribuye código ejecutable. */
export const IJG_STATEMENT = "This software is based in part on the work of the Independent JPEG Group.";

const shortVersion = (version) => (/^[0-9a-f]{40}$/.test(version) ? version.slice(0, 12) : version);

function renderNative(native, where, textIdOf) {
	const textsOf = (license, name) => [...licenseIds(license).map((id) => textIdOf.get(id.toLowerCase())), ...(/^icu$/i.test(name) ? [textIdOf.get("icu-full")] : [])].filter(Boolean).map((id) => `[${id}](#${id})`).join(", ") || "-";
	const blocks = native.withSbom.map(({ pkg, components }) => {
		const linked = components.filter((c) => !c.buildOnly);
		const buildOnly = components.filter((c) => c.buildOnly);
		const corrected = linked.filter((c) => c.exception && c.declared !== c.license);
		const rows = linked.map((c) => [c.name, c.version, c.license, textsOf(c.license, c.name)]).sort((x, y) => x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]));
		const correctedList = corrected.map((c) => `- \`${c.name} ${c.version}\`: its SBOM states «${c.declared}», which is not a valid SPDX expression; verified as «${c.license}» (${c.exception.verified.source}).`).join("\n");
		const buildOnlyList = buildOnly.map((c) => `- \`${c.name} ${c.version}\` (${c.license}; verified: ${c.exception.verified.source})`).join("\n");
		return `#### ${pkg.name}@${pkg.version}

${where(pkg)}. The list is the one the package's own SBOM (\`sbom.cdx.json\`) declares: ${components.length} components (the libraries
linked into the binary and the crates it is built from), ${linked.length} of them linked or built into the binary. It is also in \`sbom-components.cdx.json\`.

| Component | Version | Licence | Text |
| --- | --- | --- | --- |
${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}
${correctedList ? `\n**Licences corrected by a verified exception** (\`scripts/third-party-exceptions.json\`):\n\n${correctedList}\n` : ""}${buildOnlyList ? `\n**Excluded: build-time crates, not linked into the binary.** The package's SBOM lists them without a licence. They are pulled in only by \`cxxbridge-cmd\`, a command-line tool that \`cxx\` declares as a build dependency under \`cfg(any())\` (never active) and that Cargo does not compile into the module, so they are not distributed and the licence check does not apply to them. Their licence, shown for the record, was read in the \`Cargo.toml\` of the published crate:\n\n${buildOnlyList}\n` : ""}`;
	}).join("\n");
	const limits = native.withoutSbom.length === 0 ? "" : `
**Limitation.** These packages ship a native binary and publish neither an SBOM nor a list of the libraries linked into it, so what they embed is not itemised here: ${native.withoutSbom.map((p) => `\`${keyOf(p)}\` (${p.license ?? "licence not stated"})`).join(", ")}. Their own licence is in the npm section above.
`;
	return `### Libraries embedded in native binaries

Some npm packages ship a compiled binary that links other libraries statically. The npm inventory above lists the
package, not what is inside the binary. When the package publishes an SBOM, its components are listed here, and the
licence policy applies to them as to the npm packages: each licence must be on the allow-list or have a verified
exception, and the build fails otherwise. The \`Text\` column links the full text, taken from the SPDX licence list
(the SBOMs ship none), for the licences that have one in the appendix; for the other licences of the embedded
components (MIT, Apache-2.0, BSD and similar) this document lists the licence, not a text per component. The exception
is ICU, whose complete \`LICENSE\` (with the notices of the third-party data and code it includes) is in the appendix; see
"ICU and Unicode" under Special obligations.

${blocks}${limits}`;
}

/** Secciones de «Special obligations» de las licencias de componentes embebidos que piden algo más que conservar el
 *  aviso: FTL (crédito), IJG (mención) y ICU/Unicode (aviso en la documentación). Solo salen las que hay.
 *  @param {{pkg: any, c: any}[]} embedded componentes enlazados (no los `buildOnly`) */
function embeddedSpecialSections(embedded, textIdOf) {
	const byFamily = (family) => embedded.filter(({ c }) => specialLicenses(c.license).some((id) => specialOf(id) === family));
	const labels = (items) => {
		const packages = [...new Set(items.map(({ pkg }) => keyOf(pkg)))];
		return `${items.map(({ c }) => `\`${c.name} ${shortVersion(c.version)}\``).join(", ")} (in ${packages.map((p) => `\`${p}\``).join(", ")})`;
	};
	const textLink = (id) => (textIdOf.has(id) ? `[${textIdOf.get(id)}](#${textIdOf.get(id)})` : "see the appendix");
	const sections = [];

	const ftl = byFamily("FTL");
	if (ftl.length > 0) {
		for (const { c } of ftl) {
			if (c.version !== FREETYPE.commit) throw new Error(`FreeType ${c.version} no es el commit verificado (${FREETYPE.commit}): comprueba el año de su versión y actualiza FREETYPE en scripts/third-party.mjs`);
		}
		sections.push(`### FreeType (FTL)

FreeType is linked into the native binary: ${labels(ftl)}. Obligation (FreeType Project LICENSE, "Credits"): acknowledge
somewhere in the documentation that the FreeType code is used. The licence suggests this credit, with the year of the
FreeType version actually used; the copy Skia vendors is Chromium's \`freetype2\` at commit \`${FREETYPE.commit}\`
(FreeType ${FREETYPE.version}, copyright 1996-${FREETYPE.year} in its headers):

> ${FREETYPE_CREDIT}

The licence text is ${textLink("ftl")}; apart from whitespace it is the \`docs/FTL.TXT\` of that commit.
`);
	}

	const ijg = byFamily("IJG");
	if (ijg.length > 0) {
		sections.push(`### IJG (Independent JPEG Group)

The IJG licence is one of those of ${labels(ijg)}. Obligation: when only executable code is distributed, the
accompanying documentation must state that the software is based in part on the work of the Independent JPEG Group, and
the names of the IJG authors may not be used in advertising or publicity (the software may be referred to only as "the
Independent JPEG Group's software"). Statement:

> ${IJG_STATEMENT}

The licence text is ${textLink("ijg")}.
`);
	}

	const unicode = byFamily("Unicode");
	if (unicode.length > 0) {
		const icu = unicode.find(({ c }) => /^icu$/i.test(c.name));
		const icuFull = textIdOf.has("icu-full") ? textLink("icu-full") : null;
		sections.push(`### ICU and Unicode (ICU and Unicode-3.0 licences)

Used by ${labels(unicode)}. Obligation: the copyright and permission notice must appear in the accompanying documentation
(ICU: "supporting documentation"; Unicode-3.0: "associated Documentation"), and the name of the copyright holder may not
be used in advertising or to promote the product. This document is that documentation: the texts are ${textLink("icu")} (ICU)
and ${textLink("unicode-3.0")} (Unicode-3.0).${icu && icuFull ? `

The ICU copy that Skia vendors is Chromium's \`deps/icu\` at commit \`${icu.c.version}\`. Its complete \`LICENSE\` is reproduced
in ${icuFull}, and that full text is the one that governs: besides Unicode-3.0 it carries the notices of the third-party
data and code that ICU includes, namely the Chinese/Japanese, Lao and Burmese word-break dictionaries (BSD-style and
copyright notices), the IANA time zone database (public domain), Google double-conversion (BSD-3-Clause), nlohmann/json
(MIT) and, for ICU4C's build files, \`aclocal.m4\` and \`config.guess\` (GNU GPL with the Autoconf configure-script
exception), \`install-sh\` (MIT/X11-style) and a note on \`sorttable.js\` (MIT, ICU4J only). Reproducing that file in full
satisfies the notice condition of the BSD, MIT and similar licences in it for the data and code that is compiled in.

The GPL notices do not impose anything on this distribution. They cover \`aclocal.m4\` and \`config.guess\`, autotools
scripts that ICU4C uses to configure its own build and that are not compiled into any library: Skia builds this ICU with
GN, not with those scripts, and the package's \`.node\` binary does not contain them (no GPL component is in the package's
SBOM, which lists only Skia and its vendored libraries, and no string of those files is in the binary). In any case the
exception in those notices lets the file be distributed under the terms of the program that contains it, and the file
is not distributed here except as quoted text. \`sorttable.js\` is ICU4J (Java) only and \`nlohmann/json\` is used only by ICU4C tools, so neither is in the binary.`
		: ""}
`);
	}
	return sections.length === 0 ? "" : `${sections.join("\n")}\n`;
}

/** Documento de avisos a partir de los paquetes ya resueltos.
 *  @param {{rootPackage: any, kbol: any, packages: any[], pythonBoms: {kbol: any, di: any} | null, distributed: Set<string> | null, native: {withSbom: any[], withoutSbom: any[]}, spdxTexts?: {tag: string, texts: Map<string, {id: string, text: string, source: string}>}}} input */
export function renderNotices({ rootPackage, kbol, packages, pythonBoms, distributed, native, spdxTexts = { tag: "", texts: new Map() } }) {
	// Textos SPDX de las licencias de los componentes embebidos que se enlazan (no las crates de compilación).
	const embedded = native.withSbom.flatMap(({ pkg, components }) => components.filter((c) => !c.buildOnly).map((c) => ({ pkg, c })));
	const spdxUsers = new Map();
	for (const { pkg, c } of embedded) {
		for (const id of licenseIds(c.license)) {
			if (!spdxTexts.texts.has(id.toLowerCase())) continue;
			if (!spdxUsers.has(id.toLowerCase())) spdxUsers.set(id.toLowerCase(), new Set());
			spdxUsers.get(id.toLowerCase()).add(`${c.name} (embedded in ${keyOf(pkg)})`);
		}
	}
	const spdxEntries = [...spdxUsers].sort((x, y) => x[0].localeCompare(y[0])).map(([id, users]) => ({ id, owner: [...users].join(", "), file: spdxTexts.texts.get(id).id, text: spdxTexts.texts.get(id).text, source: spdxTexts.texts.get(id).source, from: `SPDX licence list, tag \`${spdxTexts.tag}\`` }));
	// LICENSE completo de ICU (solo si ICU va enlazado): lleva los avisos de datos y herramientas de terceros que el texto SPDX no trae.
	const icuEmbedded = embedded.find(({ c }) => /^icu$/i.test(c.name));
	if (icuEmbedded) {
		if (icuEmbedded.c.version !== ICU.commit) throw new Error(`ICU ${icuEmbedded.c.version} no es el commit verificado (${ICU.commit}): baja su LICENSE completo, revísalo y actualiza ICU y third-party-spdx-texts.json`);
		if (!spdxTexts.icuLicense) throw new Error("renderNotices: falta el LICENSE completo de ICU (loadSpdxTexts().icuLicense)");
		spdxEntries.push({ id: "icu-full", owner: `icu (embedded in ${keyOf(icuEmbedded.pkg)})`, file: "LICENSE", text: spdxTexts.icuLicense.text, source: spdxTexts.icuLicense.source, from: `Chromium deps/icu at commit \`${ICU.commit}\`, the one in the package's SBOM; complete file, unmodified` });
	}
	const { unique, idOf } = dedupeTexts([
		...packages.flatMap((pkg) => pkg.files.map((f) => ({ owner: keyOf(pkg), file: f.name, text: f.text }))),
		...spdxEntries,
	]);
	const npmFiles = packages.reduce((n, pkg) => n + pkg.files.length, 0);
	const textIdOf = new Map(spdxEntries.map((entry, index) => [entry.id, idOf[npmFiles + index]]));
	const spdxSourceOf = new Map(spdxEntries.map((entry) => [textIdOf.get(entry.id), `${entry.source} (${entry.from})`]));
	let cursor = 0;
	const textIds = packages.map((pkg) => pkg.files.map((f) => ({ file: f.name, id: idOf[cursor++] })));

	const counts = new Map();
	for (const pkg of packages) counts.set(pkg.license, (counts.get(pkg.license) ?? 0) + 1);
	const summary = [...counts].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).map(([license, n]) => `| ${license} | ${n} |`).join("\n");

	const specials = new Map();
	packages.forEach((pkg, index) => {
		for (const id of specialLicenses(pkg.license)) {
			const family = specialOf(id);
			if (!specials.has(family)) specials.set(family, []);
			specials.get(family).push({ pkg, id, ids: textIds[index] });
		}
	});
	const where = (pkg) => {
		if (!distributed) return "server payload: not checked (the standalone server had not been built)";
		return distributed.has(keyOf(pkg)) ? "present in the server payload" : "not in the server payload";
	};
	const list = (family, extra) => (specials.get(family) ?? []).map(({ pkg, id }) => `- \`${keyOf(pkg)}\` (${id}). Source: ${pkg.repository ?? "see its npm page"}${pkg.tarball ? `; npm tarball: ${pkg.tarball}` : ""}. ${where(pkg)}.${extra?.(pkg) ?? ""}`).join("\n") || "- None in this build.";

	const embeddedObligations = embeddedSpecialSections(embedded, textIdOf);
	const obligations = `## Special obligations

Preserving the notices below is not the only thing some licences require. These are the ones this build
triggers, listed apart so that they are not lost among the notices.

### LGPL (GNU Lesser General Public License, version 3 or later)

Obligation: ship the licence text (it is in the licence texts of the packages below, which include the LGPL-3.0 and
the GPL-3.0 it refers to) and offer the corresponding source of the library, which must stay replaceable by the user
(the library is a separate dynamic module, not merged into the application). For libvips, the \`@img/sharp-*\` and
\`@img/sharp-libvips-*\` packages carry binaries built from <https://github.com/libvips/libvips>; the recipe that builds them is at
<https://github.com/lovell/sharp-libvips>. Anyone who cannot obtain that source there can request it in the issues of
<https://github.com/dpalazon-dev/AUDE/issues>.

${list("LGPL")}

### MPL-2.0 (Mozilla Public License)

Obligation: the source of the MPL-covered files must stay available to the recipient, and the licence text and notices
must be kept. The packages below are distributed unmodified; the source of every file is the one in the package itself
and in the repository or tarball listed.

${list("MPL-2.0")}

### CC-BY-4.0 (Creative Commons Attribution)

Obligation: credit the creator, give the licence link (<https://creativecommons.org/licenses/by/4.0/>) and indicate
whether changes were made. These packages are distributed unmodified.

${list("CC-BY-4.0")}

### OFL-1.1 (SIL Open Font License)

Obligation: keep the copyright notice and the licence with the font, and do not sell the font on its own.

${list("OFL-1.1")}

${embeddedObligations}### GPL and AGPL dependencies

${(specials.get("GPL")?.length ?? 0) > 0 ? list("GPL") : "- No npm package in this build requires a GPL or AGPL licence."}

### GPL: MinGit (Git for Windows)

MinGit (\`resources/tools/git\`) is GPL-2.0 and carries MSYS2 packages under their own licences (GPL, LGPL, MIT, BSD and
others). Texts, the pointer to its source and the offer to supply it are in \`resources/licenses/tools/NOTICE.md\` (\`licenses/tools\` in
the repository) and, per package, in \`resources/tools/git/*/share/licenses\`.

### Electron and Chromium

Electron is MIT; Chromium and its dependencies (some under LGPL and MPL) are covered by \`LICENSES.chromium.html\`, which
sits at the installation root next to \`LICENSE.electron.txt\`.

### Speech model (not in the installer)

Parakeet TDT 0.6B v3 is CC-BY-4.0 (NVIDIA); the app downloads the GGUF conversion by ggml-org (MIT) on request and
does not host it. Attribution and notice of the modification: \`resources/licenses/stt/NOTICE.md\`.
`;

	const npmSection = packages.map((pkg, index) => {
		const refs = textIds[index].map(({ file, id }) => `[${id}](#${id}) (${file})`).join(", ");
		const license = pkg.exception ? `${pkg.license} (exception, verified: ${pkg.exception.verified.source})` : pkg.license;
		const texts = refs || `none shipped: ${pkg.exception?.noText ?? "no licence text"}`;
		return `### ${keyOf(pkg)}\nLicence: ${license}${pkg.repository ? ` · Repository: ${pkg.repository}` : ""}\nTexts: ${texts}\n`;
	}).join("\n");

	const nativeSection = renderNative(native, where, textIdOf);

	const texts = unique.map((t) => `${anchor(t.id)}\n### ${t.id}\nUsed by: ${t.usedBy.join(", ")}${spdxSourceOf.has(t.id) ? `\nSource: ${spdxSourceOf.get(t.id)}` : ""}\n\n\`\`\`text\n${t.text}\n\`\`\`\n`).join("\n");

	return `# Third-party notices: ${rootPackage.name} ${rootPackage.version}

This file is generated at build time by \`scripts/third-party.mjs\`; it is not edited by hand. It sits in the installer
at \`resources/licenses/third-party\` next to the SBOMs it summarises.

## What this covers and what it does not

- **Covers:** every npm package in the production dependency set of the application (\`npm sbom\`, filtered to what \`npm ls --omit=dev\` installs). That
  set is a superset of what is distributed: the standalone server, the third-party code bundled into the client chunks
  of \`.next/static\` and the dependency tree of \`app.asar\` (electron-updater and jose). The installer build checks that
  every package actually present in the server payload and in \`app.asar\` has an entry here
  (\`scripts/verify-third-party.mjs\`). It also lists the few development packages that Next's file tracing carried
  into the server payload (marked in \`sbom-npm.cdx.json\`), because what is distributed needs its notice whether or
  not it should be there.
- **Covers separately:** components that are not npm packages (section "Components that are not npm packages"), and the
  Python components that the application installs at run time (KBOL), which are not distributed in the installer.
- **Does not cover:** the licences of what the application downloads on request or the user adds; the notices of the
  application's own code (see \`NOTICE.md\` and \`LICENSE\`: AGPL-3.0-only); the Chromium licences, which are in
  \`LICENSES.chromium.html\`.
- **Does not exhaust the obligations.** A notice is not the only thing a licence can ask for: those that go beyond it
  are in "Special obligations".

SBOM (CycloneDX): \`sbom-npm.cdx.json\`, \`sbom-components.cdx.json\`, \`sbom-kbol.cdx.json\` and \`sbom-kbol-di.cdx.json\`.

## Licences found (npm production packages: ${packages.length})

| SPDX licence | Packages |
| --- | --- |
${summary}

${obligations}
## npm packages

Each entry lists the SPDX licence the package declares, its repository and the licence files it ships. The texts are
in the appendix, once per distinct text.

${npmSection}
## Components that are not npm packages

| Component | Version | Distribution | Licence and notices |
| --- | --- | --- | --- |
| Electron (with Chromium and Node.js) | ${JSON.parse(readFileSync(join(root, "node_modules", "electron", "package.json"), "utf8")).version} | installer | \`LICENSE.electron.txt\` and \`LICENSES.chromium.html\` at the installation root |
| uv | ${UV.version} | installer | MIT or Apache-2.0; \`resources/licenses/tools\` |
| MinGit | ${GIT.version} | installer | GPL-2.0 and others; \`resources/licenses/tools\` (see "Special obligations") |
| whisper.cpp (parakeet-cli, ggml) | ${/-(b\d+)-/.exec(ENGINE.name)?.[1] ?? ""} | installer | MIT; \`resources/licenses/stt\` |
| Microsoft Visual C++ runtime | n/a | installer | redistributable code; \`resources/licenses/stt/NOTICE.md\` |
| Parakeet TDT 0.6B v3 (GGUF) | q8_0 | downloaded by the app on request | CC-BY-4.0; \`resources/licenses/stt/NOTICE.md\` |

${nativeSection}
## Python components installed by the application

The application prepares KBOL (${kbol.version}, pinned by SHA-256) at run time with uv, from its \`uv.lock\`.
They are not distributed in the installer. Licences appear only when uv exports them; otherwise they are in each
package's own metadata after installation.

### KBOL

${pythonTable(pythonBoms?.kbol)}
### KBOL tools/di (document ingestion, on request)

${pythonTable(pythonBoms?.di)}
## Appendix: licence texts

${texts}`;
}

// ---------------------------------------------------------------------------------------------
// Salida
// ---------------------------------------------------------------------------------------------

/** Falla si algún texto generado contiene rutas del equipo que compila. */
export function localPathsIn(text) {
	const needles = [root, homedir(), tmpdir()].flatMap((p) => [p, p.replaceAll("\\", "/"), p.replaceAll("\\", "\\\\")]).filter((p) => p.length > 8);
	const hits = needles.filter((p) => text.includes(p));
	if (/[A-Za-z]:[\\/]+Users[\\/]/.test(text)) hits.push("C:\\Users\\…");
	return hits;
}

export async function generate({ offlineOk = false } = {}) {
	const out = join(root, ".next", "third-party");
	const rootPackage = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
	const { KBOL } = require("../electron/kbol-gestionado.cjs");

	const { bom, packages } = npmInventory();
	const exceptions = loadExceptions();
	const { resolved, errors } = applyPolicy(packages, exceptions);
	const failPolicy = (list) => {
		console.error(`[third-party] ${list.length} problema(s) de licencias:\n${list.map((e) => `  - ${e}`).join("\n")}`);
		console.error("[third-party] Resuélvelo o añade una excepción verificada en scripts/third-party-exceptions.json.");
		process.exit(1);
	};
	if (errors.length > 0) failPolicy(errors);
	const native = applyNativePolicy(nativeInventory(resolved), exceptions);
	if (native.errors.length > 0) failPolicy(native.errors);

	let pythonBoms = null;
	try {
		pythonBoms = await kbolBoms(KBOL);
	} catch (error) {
		if (!offlineOk) {
			console.error(`[third-party] No se pudieron generar los SBOM de KBOL: ${error.message}`);
			if (/ENOENT/.test(error.message)) console.error("[third-party] uv no está disponible: ejecuta `node scripts/tools-fetch.mjs` (deja vendor/tools/uv) o instala uv en el PATH (versión fijada en UV de scripts/tools-fetch.mjs; en CI, astral-sh/setup-uv).");
			console.error("[third-party] Hace falta red (GitHub) y uv. Solo en desarrollo local: --offline-ok (nunca en una compilación de publicación).");
			process.exit(1);
		}
		console.warn(`[third-party] AVISO: SBOM de KBOL no generados (${error.message}). Compilación NO apta para publicar.`);
	}

	const standalone = join(root, ".next", "standalone");
	const distributed = existsSync(join(standalone, "server.js")) ? new Set(installedPackages(standalone).packages.map(keyOf)) : null;
	const notices = renderNotices({ rootPackage, kbol: KBOL, packages: resolved, pythonBoms, distributed, native, spdxTexts: loadSpdxTexts() });
	const files = {
		"THIRD-PARTY-NOTICES.md": notices,
		"sbom-npm.cdx.json": `${JSON.stringify(bom, null, 2)}\n`,
		"sbom-components.cdx.json": `${JSON.stringify(componentsBom(rootPackage, native), null, 2)}\n`,
	};
	if (pythonBoms) {
		files["sbom-kbol.cdx.json"] = `${JSON.stringify(pythonBoms.kbol, null, 2)}\n`;
		files["sbom-kbol-di.cdx.json"] = `${JSON.stringify(pythonBoms.di, null, 2)}\n`;
	}
	for (const [name, text] of Object.entries(files)) {
		const leaks = localPathsIn(text);
		if (leaks.length > 0) {
			console.error(`[third-party] REFUSING: ${name} contiene rutas del equipo (${leaks.join(", ")}).`);
			process.exit(1);
		}
	}
	rmSync(out, { recursive: true, force: true });
	mkdirSync(out, { recursive: true });
	for (const [name, text] of Object.entries(files)) writeFileSync(join(out, name), text);

	const uniqueTexts = (notices.match(/^### L\d{3}$/gm) ?? []).length;
	console.log(`[third-party] ${resolved.length} paquetes npm de producción, ${uniqueTexts} textos únicos; ${pythonBoms ? "SBOM de KBOL generados" : "SBOM de KBOL NO generados"}`);
	for (const name of Object.keys(files)) console.log(`[third-party]   ${relative(root, join(out, name)).replaceAll("\\", "/")} (${statSync(join(out, name)).size} bytes)`);
	return { out, packages: resolved };
}

if (import.meta.main ?? process.argv[1]?.endsWith("third-party.mjs")) {
	await generate({ offlineOk: process.argv.includes("--offline-ok") });
}
