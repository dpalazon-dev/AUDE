#!/usr/bin/env node
/**
 * vendor-sync.mjs: copia a public/vendor/ las bibliotecas que cargan los widgets y las demos (H1/H7).
 *
 * El servidor de la app sirve public/ tal cual (build-server.mjs lo copia al servidor empaquetado), asi que
 * /vendor/katex/... y /vendor/chartjs/... salen del propio origen y las paginas generadas no necesitan red.
 * Las copias estan versionadas; tests/vendor-local.test.ts falla si difieren de node_modules.
 *
 *   node scripts/vendor-sync.mjs           copia (tras actualizar katex o chart.js)
 *   node scripts/vendor-sync.mjs --check   solo compara; sale con 1 si hay diferencias
 */
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..");
const KATEX = path.join(ROOT, "node_modules", "katex");
const CHARTJS = path.join(ROOT, "node_modules", "chart.js");
const KURKLE = path.join(ROOT, "node_modules", "@kurkle", "color");

/** Solo woff2: el CSS de KaTeX lista woff2 primero y Chromium (Electron) siempre lo soporta; woff y ttf no se piden. */
const katexFonts = fs.existsSync(path.join(KATEX, "dist", "fonts"))
	? fs.readdirSync(path.join(KATEX, "dist", "fonts")).filter((f) => f.endsWith(".woff2")).sort()
	: [];

/** Cada entrada: origen en node_modules y destino bajo public/vendor/. */
export const VENDOR_FILES = [
	{ from: path.join(KATEX, "dist", "katex.min.js"), to: "katex/katex.min.js" },
	{ from: path.join(KATEX, "dist", "katex.min.css"), to: "katex/katex.min.css" },
	{ from: path.join(KATEX, "dist", "contrib", "auto-render.min.js"), to: "katex/contrib/auto-render.min.js" },
	...katexFonts.map((f) => ({ from: path.join(KATEX, "dist", "fonts", f), to: `katex/fonts/${f}` })),
	{ from: path.join(KATEX, "LICENSE"), to: "katex/LICENSE" },
	{ from: path.join(CHARTJS, "dist", "chart.umd.min.js"), to: "chartjs/chart.umd.min.js" },
	{ from: path.join(CHARTJS, "LICENSE.md"), to: "chartjs/LICENSE.md" },
	// El UMD de Chart.js lleva incluida @kurkle/color (MIT): su licencia viaja con ella.
	{ from: path.join(KURKLE, "LICENSE.md"), to: "chartjs/LICENSE-kurkle-color.md" },
];

export const VENDOR_DIR = path.join(ROOT, "public", "vendor");

const sha256 = (file) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

/** Rutas (relativas a public/vendor) cuya copia falta o difiere del origen. */
export function vendorDrift() {
	const drift = [];
	for (const { from, to } of VENDOR_FILES) {
		const dest = path.join(VENDOR_DIR, to);
		if (!fs.existsSync(from)) drift.push(`${to} (falta el origen ${path.relative(ROOT, from)})`);
		else if (!fs.existsSync(dest) || sha256(from) !== sha256(dest)) drift.push(to);
	}
	return drift;
}

/** Ficheros de public/vendor que el manifiesto no conoce (restos de una version anterior). */
export function vendorStray() {
	const known = new Set(VENDOR_FILES.map((f) => f.to));
	const found = [];
	const walk = (dir) => {
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) walk(full);
			else found.push(path.relative(VENDOR_DIR, full).split(path.sep).join("/"));
		}
	};
	if (fs.existsSync(VENDOR_DIR)) walk(VENDOR_DIR);
	return found.filter((f) => !known.has(f));
}

function sync() {
	fs.rmSync(VENDOR_DIR, { recursive: true, force: true });
	for (const { from, to } of VENDOR_FILES) {
		const dest = path.join(VENDOR_DIR, to);
		fs.mkdirSync(path.dirname(dest), { recursive: true });
		fs.copyFileSync(from, dest);
	}
	console.log(`[vendor-sync] ${VENDOR_FILES.length} ficheros en public/vendor`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	if (process.argv.includes("--check")) {
		const drift = [...vendorDrift(), ...vendorStray().map((f) => `${f} (sobra)`)];
		if (drift.length) {
			console.error(`[vendor-sync] public/vendor no coincide con node_modules:\n  ${drift.join("\n  ")}`);
			process.exit(1);
		}
		console.log("[vendor-sync] public/vendor al dia");
	} else sync();
}
