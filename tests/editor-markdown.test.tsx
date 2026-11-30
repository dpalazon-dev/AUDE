/**
 * El editor de Markdown de estudio (`components/estudio/editor-markdown.tsx`). Sin DOM real no se puede montar
 * ProseMirror, así que aquí va lo que no lo necesita: el filtro del menú «/», la ida y vuelta Markdown → documento →
 * Markdown con las mismas extensiones que usa el editor (`MarkdownManager` no requiere vista) y el pintado en servidor.
 * El teclado (input rules, menú, barra) se comprueba en el navegador.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MarkdownManager } from "@tiptap/markdown";
import { EditorMarkdown, filtrarComandos, type ComandoBarra } from "../components/estudio/editor-markdown.tsx";
import { COMANDOS_BASE, extensionesDeContenido } from "../components/estudio/editor-markdown-nucleo.ts";

const gestor = new MarkdownManager({ extensions: extensionesDeContenido() });
const ida = (md: string) => gestor.serialize(gestor.parse(md));
const tipos = (md: string) => (gestor.parse(md).content ?? []).map(n => n.type);
const hijos = (md: string) => ((gestor.parse(md).content ?? [])[0]?.content ?? []).map(n => n.type);

describe("filtrarComandos", () => {
	const ids = (q: string) => filtrarComandos(COMANDOS_BASE, q).map(c => c.id);

	it("sin consulta devuelve el catálogo entero, en orden", () => {
		assert.deepEqual(ids(""), COMANDOS_BASE.map(c => c.id));
		assert.deepEqual(ids("   "), COMANDOS_BASE.map(c => c.id));
	});

	it("el catálogo trae los bloques pedidos, en español", () => {
		assert.deepEqual(COMANDOS_BASE.map(c => c.titulo), [
			"Texto", "Título 1", "Título 2", "Título 3", "Lista con viñetas", "Lista numerada", "Cita", "Código", "Fórmula (bloque $$)", "Fórmula en línea", "Separador",
		]);
		for (const c of COMANDOS_BASE) { assert.ok(c.descripcion.length > 0, c.id); assert.equal(typeof c.icono, "object", c.id); }
	});

	it("filtra sin distinguir mayúsculas ni tildes, por título o alias", () => {
		assert.deepEqual(ids("TITULO"), ["titulo-1", "titulo-2", "titulo-3"]);
		assert.deepEqual(ids("título 2"), ["titulo-2"]);
		assert.deepEqual(ids("h3"), ["titulo-3"]);
		assert.deepEqual(ids("formula"), ["formula", "formula-linea"]);
		assert.deepEqual(ids("latex"), ["formula", "formula-linea"]);
		assert.deepEqual(ids("zzz"), []);
	});

	it("primero los que empiezan por lo escrito, luego los que lo contienen", () => {
		assert.deepEqual(ids("lista"), ["lista", "lista-numerada"]);
		assert.deepEqual(ids("co"), ["lista", "codigo"], "«con» y «Código» empiezan por «co»");
		assert.ok(ids("ita").includes("cita"), "«ita» solo está dentro de «Cita»");
	});

	it("también filtra los comandos propios que se añaden", () => {
		const extra: ComandoBarra = { id: "nota", titulo: "Nota al margen", descripcion: "Anota", icono: COMANDOS_BASE[0]!.icono, ejecutar: () => {} };
		assert.deepEqual(filtrarComandos([...COMANDOS_BASE, extra], "margen").map(c => c.id), ["nota"]);
	});
});

describe("ida y vuelta del Markdown", () => {
	it("títulos, listas, cita, código y separador no pierden nada", () => {
		for (const md of [
			"# Uno\n\n## Dos\n\n### Tres",
			"- a\n- b\n  - c",
			"1. uno\n2. dos",
			"> cita",
			"```js\nlet a = 1;\n```",
			"texto\n\n---\n\nmás",
			"Sé que…\n\nCreo que…\n\nNo sé…\n\nMe pregunto…",
		]) assert.equal(ida(md), md);
	});

	it("negrita, cursiva, tachado, código en línea y enlace", () => {
		const md = "Esto es **negrita**, *cursiva*, ~~tachado~~, `código` y [un enlace](https://example.com).";
		assert.equal(ida(md), md);
	});

	it("el subrayado se guarda como <u>…</u>", () => {
		const md = "Algo <u>subrayado</u> aquí";
		assert.equal(ida(md), md);
		assert.deepEqual(hijos(md), ["text", "text", "text"]);
		const marcas = (gestor.parse(md).content?.[0]?.content ?? []).map(n => (n.marks ?? []).map(m => m.type));
		assert.deepEqual(marcas, [[], ["underline"], []]);
	});

	it("la fórmula en línea $x^2$ es un nodo y vuelve a $x^2$", () => {
		const md = "Sea $x^2$ y $\\frac{a}{b}$ dos fórmulas.";
		assert.deepEqual(hijos(md), ["text", "inlineMath", "text", "inlineMath", "text"]);
		assert.equal(ida(md), md);
	});

	it("la fórmula en bloque $$…$$ es un nodo y vuelve a $$ en su propia línea", () => {
		const md = "Antes\n\n$$\n\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}\n$$\n\nDespués";
		assert.deepEqual(tipos(md), ["paragraph", "blockMath", "paragraph"]);
		assert.equal(ida(md), md);
		// Escrita en una línea se normaliza a tres, sin perder la fórmula.
		assert.equal(ida("$$x^2$$"), "$$\nx^2\n$$");
	});

	it("los dólares de dinero no se confunden con fórmulas", () => {
		for (const md of ["Cuesta $5 y $6 hoy", "dos $ sueltos $ aquí", "$ x$ no", "a $x$1"]) {
			assert.deepEqual(hijos(md), ["text"], md);
			assert.equal(ida(md), md);
		}
	});

	it("un texto vacío da un documento vacío", () => {
		assert.equal(ida(""), "");
	});
});

describe("EditorMarkdown en servidor", () => {
	const pintar = (props: Partial<React.ComponentProps<typeof EditorMarkdown>> = {}) =>
		renderToStaticMarkup(<EditorMarkdown valor="" alCambiar={() => {}} etiqueta="Volcado inicial" id="volcado" {...props} />);

	it("pinta el id, el nombre accesible y el placeholder en varias líneas hasta que el editor monta", () => {
		const html = pintar({ placeholder: "Sé que…\n\nCreo que…" });
		assert.match(html, /<div id="volcado" role="textbox" aria-multiline="true" aria-label="Volcado inicial"/);
		assert.match(html, /Sé que…\n\nCreo que…/);
		assert.match(html, /whitespace-pre-wrap/);
	});

	it("con valor pinta el texto; deshabilitado lo marca; sin placeholder ofrece el menú «/»", () => {
		assert.match(pintar({ valor: "Hola" }), /<p>Hola<\/p>/);
		assert.match(pintar({ deshabilitado: true }), /aria-disabled="true"/);
		assert.match(pintar(), /Escribe «\/» para ver los bloques/);
	});

	it("aplica las clases del contenedor y del contenido", () => {
		const html = pintar({ className: "contenedor-x", claseContenido: "contenido-y" });
		assert.match(html, /class="[^"]*contenedor-x/);
		assert.match(html, /class="[^"]*editor-md[^"]*contenido-y/);
	});
});
