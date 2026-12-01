/**
 * Vista «Conocimiento»: la traducción pura de la lectura `kb-grafo` a datos del lienzo y el estado vacío.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { aCanvas, coincide, detalleDe, textBandsPorDefecto, ConocimientoEstudio } from "../components/estudio/conocimiento.tsx";
import { RUTA_CONOCIMIENTO } from "../components/estudio/conocimiento-ruta.ts";
import type { AreaLectura, LecturaGrafo, NodoGrafo, Peldano } from "../components/estudio/tipos.ts";

const COLORES = { node: "#111111", edge: "#222222", label: "#333333", hoverText: "#444444", clusterLightness: { ring: 42, label: 30 } };
const nodo = (id: string, peldano: Peldano = "capturado", extra: Partial<NodoGrafo> = {}): NodoGrafo =>
	({ id, tipo: "hecho", titulo: `Título ${id}`, texto: `Texto ${id}`, citas: [], anteriores: [], peldano, ...extra });
const cero = { capturado: 0, producido: 0, consolidado: 0 };
const area = (id: string, miembros: string[], profundidad: number, hijas: AreaLectura[] = [], unidades: AreaLectura["unidades"] = []): AreaLectura =>
	({ id, nombre: `Área ${id}`, profundidad, miembros, hijas, recuento: cero, unidades });
const POS = new Map([["a", { x: 0, y: 0 }], ["b", { x: 10, y: 5 }]]);

describe("aCanvas", () => {
	it("aplana la jerarquía: un área con una hija da dos regiones con su profundidad", () => {
		const lectura: LecturaGrafo = {
			nodos: [nodo("a"), nodo("b")], aristas: [],
			areas: [area("raiz", ["a", "b"], 0, [area("hija", ["b"], 1, [], [{ unidadId: "u1", titulo: "U", registrosAqui: 1, etapa: { kind: "nueva", label: "Sin practicar", days: null } }])])],
		};
		const datos = aCanvas(lectura, POS, COLORES, "sans");
		assert.deepEqual(datos.clusters.map(c => [c.id, c.depth, c.label, c.members, c.dashed]), [
			["raiz", 0, "Área raiz", ["a", "b"], false],
			["hija", 1, "Área hija", ["b"], true],
		]);
	});

	it("marca por peldaño: capturado contorno, producido relleno suave, consolidado relleno completo", () => {
		const lectura: LecturaGrafo = {
			nodos: [nodo("a", "capturado"), nodo("b", "producido"), nodo("c", "consolidado")], aristas: [], areas: [],
		};
		const datos = aCanvas(lectura, new Map(), COLORES, "sans");
		assert.deepEqual(datos.nodes.map(n => n.mark), ["outline", "light", "solid"]);
	});

	it("el nodo lleva título, detalle y posición; las aristas solo entre nodos presentes", () => {
		const lectura: LecturaGrafo = {
			nodos: [nodo("a"), nodo("b")],
			aristas: [{ desde: "a", hacia: "b", campo: "basada_en" }, { desde: "a", hacia: "fuera", campo: "afecta_a" }],
			areas: [],
		};
		const datos = aCanvas(lectura, POS, COLORES, "sans");
		assert.deepEqual(datos.nodes[1], { id: "b", x: 10, y: 5, label: "Título b", detail: "hecho\nTexto b", mark: "outline" });
		assert.deepEqual(datos.edges, [{ from: "a", to: "b" }]);
		assert.equal(datos.fontFamily, "sans");
	});
});

describe("detalleDe", () => {
	it("empieza por el tipo en minúscula, un salto de línea y el texto", () => {
		assert.equal(detalleDe({ tipo: "sintesis", texto: "Una afirmación." }), "síntesis\nUna afirmación.");
		assert.ok(!detalleDe({ tipo: "hecho", texto: "x" }).includes("·"));
	});
	it("recorta el texto largo en una palabra entera y con puntos suspensivos", () => {
		const d = detalleDe({ tipo: "pregunta", texto: "palabra ".repeat(60) });
		const [tipo, texto] = d.split("\n");
		assert.equal(tipo, "pregunta");
		assert.ok(texto!.endsWith("palabra…") && texto!.length <= 111);
	});
	it("junta los saltos de línea del texto", () => {
		assert.equal(detalleDe({ tipo: "entidad", texto: "a\n\nb" }), "entidad\na b");
	});
});

describe("textBandsPorDefecto", () => {
	it("tiene una banda por profundidad de área más título y detalle, descendentes", () => {
		for (const profundidades of [1, 2, 3]) {
			const b = textBandsPorDefecto(profundidades);
			assert.equal(b.length, profundidades + 2);
			assert.deepEqual(b, [...b].sort((x, y) => y - x));
			assert.equal(new Set(b).size, b.length);
		}
	});
});

describe("coincide", () => {
	it("busca en título y texto sin distinguir mayúsculas ni acentos", () => {
		const n = nodo("a", "capturado", { titulo: "Árboles de expansión", texto: "Conexión mínima" });
		assert.ok(coincide(n, "arboles"));
		assert.ok(coincide(n, "CONEXION"));
		assert.ok(coincide(n, "  "));
		assert.ok(!coincide(n, "flujo"));
	});
});

describe("ConocimientoEstudio", () => {
	it("vacío: dice que no hay conocimiento y no pinta lienzo", () => {
		const html = renderToStaticMarkup(<ConocimientoEstudio lectura={{ nodos: [], aristas: [], areas: [] }} />);
		assert.ok(html.includes("Aún no hay conocimiento en tu base"));
		assert.ok(!html.includes("<canvas"));
	});

	it("con nodos pinta el lienzo y los filtros", () => {
		const html = renderToStaticMarkup(<ConocimientoEstudio lectura={{ nodos: [nodo("a")], aristas: [], areas: [] }} />);
		assert.ok(html.includes("<canvas"));
		assert.ok(html.includes("Buscar"));
		assert.ok(html.includes("Evidencia"));
		assert.ok(!html.includes("Aún no hay conocimiento"));
	});

	it("la ruta es /conocimiento", () => {
		assert.equal(RUTA_CONOCIMIENTO, "/conocimiento");
	});
});
