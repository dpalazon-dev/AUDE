/** Migración de los datos de Estudio de `core-plugin-data/estudio` a `estudio` y limpieza de los restos de plugins. */
import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, mock, test } from "node:test";
import { migrarDatosDeEstudio } from "../src/server/migrar-datos-estudio.ts";

let raiz: string;
beforeEach(() => { raiz = fs.mkdtempSync(path.join(os.tmpdir(), "lh-migrar-estudio-")); });
afterEach(() => { mock.restoreAll(); syncBuiltinESMExports(); fs.rmSync(raiz, { recursive: true, force: true }); });

/** Sustituye `fs.renameSync` (simula el fallo del sistema de ficheros; el código bajo prueba no cambia). */
const simularRename = (impl: (de: fs.PathLike, a: fs.PathLike) => void) => {
	mock.method(fs, "renameSync", impl);
	syncBuiltinESMExports();
};

const escribir = (...partes: string[]) => {
	const ultimo = partes.pop()!;
	const destino = path.join(raiz, ...partes, ultimo);
	fs.mkdirSync(path.dirname(destino), { recursive: true });
	fs.writeFileSync(destino, ultimo);
	return destino;
};

test("renombra los datos viejos a datos/estudio sin perder nada y borra los restos de plugins", () => {
	escribir("core-plugin-data", "estudio", "study", "intentos.json");
	escribir("core-plugin-data", "estudio", "lecturas-proactivas.jsonl");
	escribir("core-plugin-data", "drawing-pad", "x.json");
	escribir("plugins", "comunitario", "plugin.json");
	escribir("plugins-state.json");
	escribir("chats", "a.json");

	assert.equal(migrarDatosDeEstudio(raiz), path.join(raiz, "estudio"));

	assert.equal(fs.readFileSync(path.join(raiz, "estudio", "study", "intentos.json"), "utf8"), "intentos.json");
	assert.equal(fs.readFileSync(path.join(raiz, "estudio", "lecturas-proactivas.jsonl"), "utf8"), "lecturas-proactivas.jsonl");
	assert.equal(fs.existsSync(path.join(raiz, "core-plugin-data")), false, "queda vacía y se borra");
	assert.equal(fs.existsSync(path.join(raiz, "plugins")), false);
	assert.equal(fs.existsSync(path.join(raiz, "plugins-state.json")), false);
	assert.equal(fs.existsSync(path.join(raiz, "chats", "a.json")), true, "no toca nada más");
});

test("arrancar dos veces no vuelve a mover nada", () => {
	escribir("core-plugin-data", "estudio", "datos.json");
	migrarDatosDeEstudio(raiz);
	const nueva = path.join(raiz, "estudio");
	fs.writeFileSync(path.join(nueva, "nuevo.json"), "posterior");

	assert.equal(migrarDatosDeEstudio(raiz), nueva);

	assert.deepEqual(fs.readdirSync(nueva).sort(), ["datos.json", "nuevo.json"]);
	assert.equal(fs.existsSync(path.join(raiz, "core-plugin-data")), false);
});

test("si ya existe datos/estudio no se toca la carpeta vieja", () => {
	escribir("estudio", "actual.json");
	escribir("core-plugin-data", "estudio", "viejo.json");
	escribir("core-plugin-data", "flashcards", "baraja.json");

	assert.equal(migrarDatosDeEstudio(raiz), path.join(raiz, "estudio"));

	assert.deepEqual(fs.readdirSync(path.join(raiz, "estudio")), ["actual.json"]);
	assert.equal(fs.readFileSync(path.join(raiz, "core-plugin-data", "estudio", "viejo.json"), "utf8"), "viejo.json");
	assert.equal(fs.existsSync(path.join(raiz, "core-plugin-data", "flashcards")), false, "los demás plugins sí se borran");
});

test("sin carpetas de datos no hace nada y no crea nada", () => {
	assert.equal(migrarDatosDeEstudio(raiz), path.join(raiz, "estudio"));
	assert.deepEqual(fs.readdirSync(raiz), []);
});

test("si el renombrado falla y la vieja sigue, se lee de la vieja sin perder ni borrar nada, y se registra", () => {
	escribir("core-plugin-data", "estudio", "datos.json");
	escribir("core-plugin-data", "otro", "x.json");
	const error = mock.method(console, "error", () => {});
	simularRename(() => { throw Object.assign(new Error("busy"), { code: "EPERM" }); });

	const vieja = path.join(raiz, "core-plugin-data", "estudio");
	assert.equal(migrarDatosDeEstudio(raiz), vieja);

	assert.equal(error.mock.callCount(), 1);
	assert.equal(fs.readFileSync(path.join(vieja, "datos.json"), "utf8"), "datos.json");
	assert.equal(fs.existsSync(path.join(raiz, "estudio")), false);
	assert.equal(fs.existsSync(path.join(raiz, "core-plugin-data", "otro")), false, "los restos de otros plugins sí se limpian");
});

test("carrera entre procesos: si otro ya renombró cuando falla el nuestro, se usa la nueva y no se recrea la vieja", () => {
	escribir("core-plugin-data", "estudio", "datos.json");
	const error = mock.method(console, "error", () => {});
	// Otro proceso gana: hace el renombrado justo antes que el nuestro, que entonces falla con ENOENT.
	const real = fs.renameSync;
	simularRename((de, a) => {
		real(de, a);
		throw Object.assign(new Error("gone"), { code: "ENOENT" });
	});

	const nueva = path.join(raiz, "estudio");
	assert.equal(migrarDatosDeEstudio(raiz), nueva);

	assert.equal(error.mock.callCount(), 0, "no es un fallo: los datos están donde toca");
	assert.equal(fs.readFileSync(path.join(nueva, "datos.json"), "utf8"), "datos.json");
	assert.equal(fs.existsSync(path.join(raiz, "core-plugin-data")), false);
});

test("con una datos/estudio vacía preexistente no se toca la vieja (con datos) y se avisa", () => {
	// Es la decisión del ticket: la nueva manda aunque esté vacía. Los datos de la vieja no se pierden, pero
	// quedan varados: de ahí el aviso, para que quede rastro en los registros.
	fs.mkdirSync(path.join(raiz, "estudio"));
	escribir("core-plugin-data", "estudio", "datos.json");
	const aviso = mock.method(console, "warn", () => {});

	assert.equal(migrarDatosDeEstudio(raiz), path.join(raiz, "estudio"));

	assert.equal(aviso.mock.callCount(), 1);
	assert.match(String(aviso.mock.calls[0]!.arguments[0]), /no se mueve ni se borra nada/);
	assert.deepEqual(fs.readdirSync(path.join(raiz, "estudio")), []);
	assert.equal(fs.readFileSync(path.join(raiz, "core-plugin-data", "estudio", "datos.json"), "utf8"), "datos.json");
});
