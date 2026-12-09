// La tabla de fusibles que comprueba desktop-dist-win.mjs sobre el exe final es la de electron-builder.yml.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "js-yaml";
import { FUSIBLES_ESPERADOS } from "../scripts/electron-fuses.mjs";

test("electronFuses de electron-builder.yml coincide con la tabla que se comprueba en el binario", () => {
	const config = load(readFileSync(new URL("../electron-builder.yml", import.meta.url), "utf8")) as { electronFuses?: Record<string, boolean>; asar?: unknown };
	assert.notEqual(config.asar, false, "los fusibles de asar exigen una app empaquetada en asar");
	const tabla = Object.fromEntries(Object.entries(FUSIBLES_ESPERADOS).map(([nombre, [, valor]]) => [nombre, valor]));
	assert.deepEqual(config.electronFuses, tabla);
});

test("desktop-dist-win.mjs comprueba los fusibles del exe tras empaquetar", () => {
	const script = readFileSync(new URL("../scripts/desktop-dist-win.mjs", import.meta.url), "utf8");
	assert.match(script, /await comprobarFusibles\(runtime\)/);
});
