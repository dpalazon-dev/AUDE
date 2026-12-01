#!/usr/bin/env node
// Resumen de las sesiones registradas por HarnessAcademico (electron/registro.cjs).
//
//   npm run registros                     última sesión (instalada o de desarrollo)
//   npm run registros -- --ultimas 5      tabla de las 5 últimas y errores comunes
//   npm run registros -- --dev            solo sesiones de desarrollo
//   npm run registros -- --instalado      solo sesiones de la app instalada
//   npm run registros -- --carpeta <ruta> una carpeta de sesión o de sesiones
//   npm run registros -- --json           el resumen en JSON
//   npm run registros -- --donde          solo imprime dónde están las sesiones
//
// Solo lee archivos locales. Si una sesión no tiene resumen.json (sigue abierta
// o se cerró de golpe), lo calcula al vuelo sin escribir nada.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const R = require("../electron/registro.cjs");

const args = process.argv.slice(2);
const opcion = (nombre) => args.includes(nombre);
const valor = (nombre) => {
	const i = args.indexOf(nombre);
	return i >= 0 ? args[i + 1] : undefined;
};

function raices() {
	const carpeta = valor("--carpeta");
	if (carpeta) return [path.resolve(carpeta)];
	const appdata = process.env.APPDATA ?? path.join(process.env.HOME ?? "", ".config");
	const instalado = path.join(appdata, "HarnessAcademico", "logs", "sesiones");
	const dev = path.join(appdata, "HarnessAcademico-dev", "logs", "sesiones");
	if (opcion("--dev")) return [dev];
	if (opcion("--instalado")) return [instalado];
	return [instalado, dev];
}

/** Todas las sesiones de las raíces, de la más antigua a la más reciente. */
function sesiones() {
	const lista = [];
	for (const raiz of raices()) {
		if (existsSync(path.join(raiz, "eventos.jsonl"))) {
			lista.push({ nombre: path.basename(raiz), carpeta: raiz });
			continue;
		}
		for (const nombre of R.listarSesiones(raiz)) lista.push({ nombre, carpeta: path.join(raiz, nombre) });
	}
	return lista.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

function resumenDe(carpeta) {
	// Siempre desde eventos.jsonl, para que las mejoras del resumen valgan también
	// para sesiones viejas; del resumen guardado solo se toma si el cierre fue limpio.
	const archivo = path.join(carpeta, "resumen.json");
	const guardado = existsSync(archivo) ? JSON.parse(readFileSync(archivo, "utf8")) : null;
	return R.resumir(R.leerEventos(path.join(carpeta, "eventos.jsonl")), guardado ? { cierreLimpio: guardado.cierreLimpio } : {});
}

const min = (ms) => `${Math.round((ms ?? 0) / 60000)} min`;

if (opcion("--donde")) {
	for (const raiz of raices()) console.log(`${existsSync(raiz) ? "✓" : "·"} ${raiz}`);
	process.exit(0);
}

const todas = sesiones();
if (todas.length === 0) {
	console.error(`No hay sesiones registradas en:\n${raices().map((r) => `  ${r}`).join("\n")}`);
	process.exit(1);
}

const n = Number(valor("--ultimas") ?? 1);
if (!Number.isInteger(n) || n < 1) {
	console.error("--ultimas espera un número entero positivo");
	process.exit(2);
}

if (n === 1) {
	const { carpeta } = todas[todas.length - 1];
	const r = resumenDe(carpeta);
	if (opcion("--json")) console.log(JSON.stringify({ carpeta, ...r }, null, "\t"));
	else {
		console.log(R.resumenMarkdown(r));
		console.log(`Carpeta: ${carpeta}`);
	}
	process.exit(0);
}

const elegidas = todas.slice(-n).map((s) => ({ ...s, r: resumenDe(s.carpeta) }));
if (opcion("--json")) {
	console.log(JSON.stringify(elegidas.map(({ carpeta, r }) => ({ carpeta, ...r })), null, "\t"));
	process.exit(0);
}
console.log(`# Últimas ${elegidas.length} sesiones\n`);
console.log("| Sesión | Modo | Duración | Activo | Turnos | Coste turnos | Errores | Cierre |");
console.log("|---|---|---:|---:|---:|---:|---:|---|");
for (const { nombre, r } of elegidas) {
	console.log(`| ${nombre} | ${r.modo ?? "?"} | ${min(r.duracionMs)} | ${min(r.tiempo.activoMs)} | ${r.turnos.total} | ${(r.turnos.coste ?? 0).toFixed(4)} | ${r.errores.total} | ${r.cierreLimpio ? "limpio" : "NO limpio"} |`);
}
const grupos = new Map();
for (const { nombre, r } of elegidas) {
	for (const g of r.errores.grupos) {
		const clave = `${g.origen}|${R.claveMensaje(g.mensaje)}`;
		const x = grupos.get(clave) ?? { ...g, veces: 0, sesiones: [] };
		x.veces += g.veces;
		x.sesiones.push(nombre);
		grupos.set(clave, x);
	}
}
console.log("\n## Errores en varias sesiones\n");
const comunes = [...grupos.values()].sort((a, b) => b.sesiones.length - a.sesiones.length || b.veces - a.veces).slice(0, 20);
if (comunes.length === 0) console.log("Sin errores.");
for (const g of comunes) console.log(`- ${g.veces}× en ${g.sesiones.length} sesiones · ${g.origen} · ${g.mensaje}${g.donde?.length ? ` · ${g.donde.join("; ")}` : ""}`);
