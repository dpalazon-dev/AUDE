/** Migración de los datos de Estudio de `core-plugin-data/estudio` a `estudio` y limpieza de los restos de plugins. */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { migrarDatosDeEstudio } from "../src/server/migrar-datos-estudio.ts";

let raiz: string;
beforeEach(() => { raiz = fs.mkdtempSync(path.join(os.tmpdir(), "lh-migrar-estudio-")); });
afterEach(() => fs.rmSync(raiz, { recursive: true, force: true }));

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
