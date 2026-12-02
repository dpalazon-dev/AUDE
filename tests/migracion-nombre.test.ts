/** El cambio de nombre (HarnessAcademico → Aude) de electron/migracion-nombre.cjs, sobre carpetas temporales reales.
 * Lo único simulado es el fallo de `renameSync` (la versión anterior abierta, un archivo bloqueado), que en un
 * disco de prueba no se puede provocar de otro modo. */
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it, mock } from "node:test";

const require = createRequire(import.meta.url);
type Resultado = { estado: string; error?: string };
const migracion = require("../electron/migracion-nombre.cjs") as {
	migrarNombre(d: { appData: string; datosLocales: string | null; sufijo?: string }): { ajustes: Resultado; dictado: Resultado | null };
	carpetaLocal(p: { datosLocales: string; sub: string; hay(dir: string): boolean }): string;
	resumen(r: { ajustes: Resultado; dictado: Resultado | null }): string | null;
};

let raiz: string, appData: string, local: string;
beforeEach(() => {
	raiz = fs.mkdtempSync(path.join(os.tmpdir(), "aude-migracion-"));
	appData = path.join(raiz, "Roaming");
	local = path.join(raiz, "Local");
	fs.mkdirSync(appData);
	fs.mkdirSync(local);
});
afterEach(() => {
	mock.restoreAll();
	fs.rmSync(raiz, { recursive: true, force: true });
});

const escribir = (archivo: string, texto: string) => { fs.mkdirSync(path.dirname(archivo), { recursive: true }); fs.writeFileSync(archivo, texto); };
const leer = (archivo: string) => fs.readFileSync(archivo, "utf8");
const migrar = (sufijo = "") => migracion.migrarNombre({ appData, datosLocales: local, sufijo });
/** `renameSync` falla (como con la versión anterior abierta) solo al mover `origen`. */
const bloquear = (origen: string) => {
	const real = fs.renameSync;
	mock.method(fs, "renameSync", ((de: fs.PathLike, a: fs.PathLike) => {
		if (path.resolve(String(de)) === path.resolve(origen)) throw Object.assign(new Error("bloqueado"), { code: "EBUSY" });
		return real(de, a);
	}) as typeof fs.renameSync);
};

describe("instalación nueva", () => {
	it("sin carpetas anteriores no hace nada ni crea la nueva", () => {
		const r = migrar();
		assert.deepEqual(r, { ajustes: { estado: "nada" }, dictado: { estado: "nada" } });
		assert.equal(fs.readdirSync(appData).length, 0);
		assert.equal(fs.readdirSync(local).length, 0);
		assert.equal(migracion.resumen(r), null);
	});
});

describe("solo existe la carpeta anterior", () => {
	it("se renombra entera y rutas.json se lee desde la nueva", () => {
		escribir(path.join(appData, "HarnessAcademico", "rutas.json"), '{"datos":"X"}');
		escribir(path.join(appData, "HarnessAcademico", "logs", "main.log"), "log");
		const r = migrar();
		assert.equal(r.ajustes.estado, "renombrada");
		assert.equal(fs.existsSync(path.join(appData, "HarnessAcademico")), false);
		assert.equal(leer(path.join(appData, "Aude", "rutas.json")), '{"datos":"X"}');
		assert.equal(leer(path.join(appData, "Aude", "logs", "main.log")), "log");
		assert.match(migracion.resumen(r) ?? "", /ajustes: renombrada/);
	});

	it("en desarrollo mueve solo la carpeta -dev", () => {
		escribir(path.join(appData, "HarnessAcademico", "rutas.json"), "instalada");
		escribir(path.join(appData, "HarnessAcademico-dev", "rutas.json"), "dev");
		migrar("-dev");
		assert.equal(leer(path.join(appData, "Aude-dev", "rutas.json")), "dev");
		assert.equal(leer(path.join(appData, "HarnessAcademico", "rutas.json")), "instalada");
		assert.equal(fs.existsSync(path.join(appData, "Aude")), false);
	});

	it("el modelo de dictado se renombra y la copia de KBOL no se toca", () => {
		escribir(path.join(local, "HarnessAcademico", "dictado", "v1", "modelo.bin"), "modelo");
		escribir(path.join(local, "HarnessAcademico", "kbol", "0.13.0", "pyproject.toml"), "kbol");
		const r = migrar();
		assert.equal(r.dictado?.estado, "renombrada");
		assert.equal(leer(path.join(local, "Aude", "dictado", "v1", "modelo.bin")), "modelo");
		assert.equal(fs.existsSync(path.join(local, "HarnessAcademico", "dictado")), false);
		assert.equal(leer(path.join(local, "HarnessAcademico", "kbol", "0.13.0", "pyproject.toml")), "kbol");
		assert.equal(fs.existsSync(path.join(local, "Aude", "kbol")), false);
	});
});

describe("existen las dos", () => {
	it("no toca ninguna: la nueva manda y la antigua se queda", () => {
		escribir(path.join(appData, "HarnessAcademico", "rutas.json"), "viejo");
		escribir(path.join(appData, "Aude", "rutas.json"), "nuevo");
		escribir(path.join(local, "HarnessAcademico", "dictado", "a"), "viejo");
		escribir(path.join(local, "Aude", "dictado", "b"), "nuevo");
		const r = migrar();
		assert.deepEqual(r, { ajustes: { estado: "nada" }, dictado: { estado: "nada" } });
		assert.equal(leer(path.join(appData, "HarnessAcademico", "rutas.json")), "viejo");
		assert.equal(leer(path.join(appData, "Aude", "rutas.json")), "nuevo");
		assert.deepEqual(fs.readdirSync(path.join(appData, "Aude")), ["rutas.json"]);
		assert.deepEqual(fs.readdirSync(path.join(local, "Aude", "dictado")), ["b"]);
		assert.equal(fs.existsSync(path.join(local, "HarnessAcademico", "dictado", "a")), true);
	});
});

describe("renombrar falla (versión anterior abierta, archivo bloqueado)", () => {
	it("los ajustes se copian y la carpeta anterior queda intacta, sin restos provisionales", () => {
		escribir(path.join(appData, "HarnessAcademico", "rutas.json"), '{"datos":"X"}');
		escribir(path.join(appData, "HarnessAcademico", "logs", "main.log"), "log");
		bloquear(path.join(appData, "HarnessAcademico"));
		const r = migrar();
		assert.equal(r.ajustes.estado, "copiada");
		assert.equal(r.ajustes.error, "EBUSY");
		assert.equal(leer(path.join(appData, "Aude", "rutas.json")), '{"datos":"X"}');
		assert.equal(leer(path.join(appData, "Aude", "logs", "main.log")), "log");
		assert.equal(leer(path.join(appData, "HarnessAcademico", "rutas.json")), '{"datos":"X"}');
		assert.deepEqual(fs.readdirSync(appData).sort(), ["Aude", "HarnessAcademico"]);
		assert.match(migracion.resumen(r) ?? "", /ajustes: copiada \(EBUSY\)/);
	});

	it("el modelo de dictado no se copia: queda donde estaba y se sigue leyendo de ahí", () => {
		escribir(path.join(local, "HarnessAcademico", "dictado", "v1", "modelo.bin"), "modelo");
		bloquear(path.join(local, "HarnessAcademico", "dictado"));
		const r = migrar();
		assert.equal(r.dictado?.estado, "pendiente");
		assert.equal(fs.existsSync(path.join(local, "Aude", "dictado")), false);
		assert.equal(leer(path.join(local, "HarnessAcademico", "dictado", "v1", "modelo.bin")), "modelo");
		const hay = (dir: string) => fs.existsSync(dir);
		assert.equal(migracion.carpetaLocal({ datosLocales: local, sub: "dictado", hay }), path.join(local, "HarnessAcademico", "dictado"));
	});

	it("si la copia también falla, no deja una carpeta nueva a medias y la antigua sigue ahí", () => {
		escribir(path.join(appData, "HarnessAcademico", "rutas.json"), "x");
		bloquear(path.join(appData, "HarnessAcademico"));
		mock.method(fs, "cpSync", () => { throw Object.assign(new Error("disco lleno"), { code: "ENOSPC" }); });
		const r = migrar();
		assert.equal(r.ajustes.estado, "fallida");
		assert.equal(fs.existsSync(path.join(appData, "Aude")), false);
		assert.equal(fs.existsSync(path.join(appData, "Aude.migrando")), false);
		assert.equal(leer(path.join(appData, "HarnessAcademico", "rutas.json")), "x");
	});
});

describe("carpetaLocal", () => {
	it("prefiere la nueva y solo cae a la antigua si la nueva no tiene nada que valga", () => {
		const hay = (dir: string) => fs.existsSync(path.join(dir, "ok"));
		const nueva = path.join(local, "Aude", "kbol");
		const vieja = path.join(local, "HarnessAcademico", "kbol");
		assert.equal(migracion.carpetaLocal({ datosLocales: local, sub: "kbol", hay }), nueva);
		escribir(path.join(vieja, "ok"), "");
		assert.equal(migracion.carpetaLocal({ datosLocales: local, sub: "kbol", hay }), vieja);
		escribir(path.join(nueva, "ok"), "");
		assert.equal(migracion.carpetaLocal({ datosLocales: local, sub: "kbol", hay }), nueva);
	});
});
