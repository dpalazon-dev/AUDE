/** La plantilla declarativa `ExploradorDeFuncion` y la herramienta `explore_function`. */

import assert from "node:assert/strict";
import { test } from "node:test";
import { compilarExplorador, estadoVigente, exploradorResuelto, resumenInicial, valoresIniciales, type EspecificacionDeExplorador } from "../src/core/a2ui/explorador.ts";
import { ErrorDeExpresion } from "../src/core/expresion.ts";
import { createExploreFunctionTool } from "../src/agent/tools/explore-function.ts";

const bm25: EspecificacionDeExplorador = {
	titulo: "Saturación de la frecuencia en BM25",
	formula: "f(tf)=\\frac{tf\\,(k_1+1)}{tf+k_1}",
	variable: { nombre: "tf", etiqueta: "Frecuencia del término", min: 0, max: 20 },
	curva: { expresion: "tf*(k1+1)/(tf+k1)", etiqueta: "BM25: cada aparición aporta menos" },
	referencia: { expresion: "tf", etiqueta: "Contar apariciones" },
	lineas: [{ expresion: "k1+1", etiqueta: "Techo k₁ + 1" }],
	punto: "f",
	parametros: [
		{ nombre: "k1", etiqueta: "Saturación k₁", min: 0, max: 3, paso: 0.1, valor: 1.2 },
		{ nombre: "f", etiqueta: "Frecuencia del término", min: 0, max: 20, paso: 1, valor: 5 },
	],
	lecturas: [
		{ etiqueta: "Contribución", expresion: "f*(k1+1)/(f+k1)", decimales: 3 },
		{ etiqueta: "Del máximo", expresion: "100*f/(f+k1)", decimales: 1, sufijo: " %" },
	],
	estados: [
		{ cuando: "k1 == 0", texto: "Con k₁ = 0 solo cuenta la presencia del término." },
		{ texto: "Con k₁ = {k1:1}, a partir de tf ≈ {9*k1:1} el término aporta el 90 % de su máximo." },
	],
	ajustes: [{ etiqueta: "k₁ = 0", nota: "Solo presencia", valores: { k1: 0 } }],
};

test("compila y calcula el estado inicial verificado a mano", () => {
	const c = compilarExplorador(bm25);
	const s = valoresIniciales(bm25);
	assert.equal(c.lecturas[0]!.f(s).toFixed(3), "1.774");
	assert.equal(c.lecturas[1]!.f(s).toFixed(1), "80.6");
	assert.equal(estadoVigente(c, s), "Con k₁ = 1,2, a partir de tf ≈ 10,8 el término aporta el 90 % de su máximo.");
	assert.equal(estadoVigente(c, { ...s, k1: 0 }), "Con k₁ = 0 solo cuenta la presencia del término.");
	assert.match(resumenInicial(bm25, c), /Contribución = 1,774; Del máximo = 80,6 %/);
});

test("la superficie es A2UI 1.0: datos, valores en el modelo de datos y ningún código", () => {
	const m = exploradorResuelto("call_1", bm25);
	assert.equal(m.version, "1.0");
	assert.equal(m.createSurface.surfaceId, "call_1");
	const root = m.createSurface.components[0]!;
	assert.equal(root.component, "ExploradorDeFuncion");
	assert.deepEqual(root.valores, { "@path": "/valores" });
	assert.deepEqual(m.createSurface.dataModel, { valores: { k1: 1.2, f: 5 } });
	assert.doesNotMatch(JSON.stringify(m), /<script|javascript:|function\s*\(|=>/);
});

test("rechaza especificaciones incoherentes con el campo culpable", () => {
	const mal = (cambio: Partial<EspecificacionDeExplorador>, patron: RegExp) =>
		assert.throws(() => compilarExplorador({ ...bm25, ...cambio }), (e: unknown) => e instanceof ErrorDeExpresion && patron.test(e.message));
	mal({ curva: { expresion: "tf*z", etiqueta: "x" } }, /^curve: variable desconocida «z»/);
	mal({ lineas: [{ expresion: "tf", etiqueta: "x" }] }, /^lines\[0\]: variable desconocida «tf»/);
	mal({ ajustes: [{ etiqueta: "x", nota: "y", valores: { k1: 9 } }] }, /fuera de/);
	mal({ parametros: [{ ...bm25.parametros[0]!, valor: 7 }] }, /incoherentes/);
	mal({ parametros: [{ ...bm25.parametros[0]!, nombre: "pi" }] }, /nombre no válido/);
});

test("la herramienta devuelve al modelo el estado inicial o un error legible", async () => {
	const tool = createExploreFunctionTool();
	const args = {
		title: bm25.titulo,
		x: { name: "tf", label: "Frecuencia", min: 0, max: 20 },
		curve: { expr: "tf*(k1+1)/(tf+k1)", label: "BM25" },
		params: [{ name: "k1", label: "k1", min: 0, max: 3, step: 0.1, value: 1.2 }, { name: "f", label: "tf", min: 0, max: 20, step: 1, value: 5 }],
		readouts: [{ label: "Contribución", expr: "f*(k1+1)/(f+k1)", decimals: 3 }],
	};
	const ok = await tool.execute("call_ok", args as never, undefined);
	assert.match((ok.content[0] as { text: string }).text, /Shown to the learner.*Contribución = 1,774/);
	assert.equal((ok.details as { a2ui: { createSurface: { surfaceId: string } } }).a2ui.createSurface.surfaceId, "call_ok");
	const mal = await tool.execute("call_mal", { ...args, curve: { expr: "tf*(", label: "x" } } as never, undefined);
	assert.match((mal.content[0] as { text: string }).text, /^Not shown — fix the arguments and call again: curve:/);
	assert.equal((mal.details as { a2ui?: unknown }).a2ui, undefined);
});
