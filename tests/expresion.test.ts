/** El intérprete seguro de expresiones (src/core/expresion.ts). */

import assert from "node:assert/strict";
import { test } from "node:test";
import { compilar, compilarPlantilla, ErrorDeExpresion, formatear } from "../src/core/expresion.ts";

const cerca = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≉ ${b}`);

test("BM25: los valores verificados a mano", () => {
	const f = compilar("tf*(k1+1)/(tf+k1)", ["tf", "k1"]);
	cerca(f({ tf: 5, k1: 1.2 }), 11 / 6.2); // 1,774
	cerca(f({ tf: 5, k1: 0 }), 1);
	cerca(f({ tf: 1, k1: 2.7 }), 1); // tf = 1 vale 1 con cualquier k1
});

test("precedencia, potencia por la derecha y menos unario", () => {
	cerca(compilar("2+3*4", [])({}), 14);
	cerca(compilar("2^3^2", [])({}), 512);
	cerca(compilar("-2^2", [])({}), -4);
	cerca(compilar("(1+2)*-3", [])({}), -9);
	cerca(compilar("1e-3*2", [])({}), 0.002);
});

test("funciones, constantes, comparaciones y condicional", () => {
	cerca(compilar("max(1, x, 3)", ["x"])({ x: 7 }), 7);
	cerca(compilar("exp(-x^2/2)/sqrt(2*pi)", ["x"])({ x: 0 }), 1 / Math.sqrt(2 * Math.PI));
	cerca(compilar("k == 0 ? 1 : 2", ["k"])({ k: 0 }), 1);
	cerca(compilar("a > 1 && b <= 2", ["a", "b"])({ a: 2, b: 2 }), 1);
});

test("alineado con calc de CopilotKit: módulo y negación", () => {
	cerca(compilar("7 % 3", [])({}), 1);
	cerca(compilar("!annual ? 1 : 0.8", ["annual"])({ annual: 0 }), 1);
	cerca(compilar("seats * 29 * (annual ? 0.8 : 1)", ["seats", "annual"])({ seats: 10, annual: 1 }), 232);
	cerca(compilar("a != b", ["a", "b"])({ a: 1, b: 2 }), 1);
});

test("funciones especiales: gamma, lgamma y erf", () => {
	cerca(compilar("gamma(5)", [])({}), 24);
	assert.ok(Math.abs(compilar("gamma(0.5)", [])({}) - Math.sqrt(Math.PI)) < 1e-10);
	assert.ok(Math.abs(compilar("erf(1)", [])({}) - 0.8427007929) < 2e-7);
	// Densidad t de Student en 0 con ν = 1 (Cauchy): 1/π.
	const t = compilar("exp(lgamma((n+1)/2) - lgamma(n/2)) / sqrt(n*pi) * (1 + x^2/n)^(-(n+1)/2)", ["x", "n"]);
	assert.ok(Math.abs(t({ x: 0, n: 1 }) - 1 / Math.PI) < 1e-10);
});

test("rechaza lo que no es una expresión numérica cerrada", () => {
	for (const src of ["constructor", "x.constructor", "alert(1)", "process.exit()", "x[0]", "`x`", "a = 1", "this", "__proto__", "toString(1)", "1;2", ""]) {
		assert.throws(() => compilar(src, ["x"]), ErrorDeExpresion, src);
	}
	assert.throws(() => compilar("y+1", ["x"]), /variable desconocida «y»/);
	assert.throws(() => compilar("min(1)", []), /no admite 1 argumentos/);
	assert.throws(() => compilar("(".repeat(60) + "1" + ")".repeat(60), []), /anidada/);
	assert.throws(() => compilar("1+".repeat(300) + "1", []), /larga/);
});

test("formato en español y plantillas", () => {
	assert.equal(formatear(1.7741935, 3), "1,774");
	assert.equal(formatear(-0.0001, 2), "0,00");
	assert.equal(formatear(Infinity), "—");
	const t = compilarPlantilla("Con k₁ = {k1:1}, a partir de tf ≈ {9*k1:1}", ["k1"]);
	assert.equal(t({ k1: 1.2 }), "Con k₁ = 1,2, a partir de tf ≈ 10,8");
	assert.throws(() => compilarPlantilla("{z}", ["k1"]), ErrorDeExpresion);
});
