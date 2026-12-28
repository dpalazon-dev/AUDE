// Punto 15 del rediseño del chat: las tablas de las respuestas del tutor, sin cajas y con líneas finas.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const regla = (selector: string) => css.split(`\n${selector} {`)[1]?.split("\n}")[0]?.replace(/\/\*[\s\S]*?\*\//g, "") ?? null;

describe("tablas de la conversación", () => {
	it("sin caja exterior ni separadores de columna", () => {
		assert.doesNotMatch(regla('[data-streamdown="table"]')!, /border:/);
		assert.equal(regla('[data-streamdown="table"] :where(th, td):not(:first-child)'), null);
		assert.doesNotMatch(css, /\[data-streamdown="table"\][^{]*\{[^}]*border-left/);
	});
	it("líneas finas bajo la cabecera y entre filas, y el texto alineado con la columna", () => {
		assert.match(regla('[data-streamdown="table-header"]')!, /border-bottom: 1px solid/);
		assert.match(regla('[data-streamdown="table-body"] [data-streamdown="table-row"]')!, /border-bottom: 1px solid/);
		assert.match(regla('[data-streamdown="table"] :where(th, td):first-child')!, /padding-left: 0/);
	});
});
