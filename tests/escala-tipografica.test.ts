/**
 * La escala tipográfica es una sola (app/globals.css, --text-*). Los componentes no inventan tamaños de letra en
 * píxeles: el 27-nov-2026 había 17 tamaños sueltos (de 10 a 44 px) copiados de capturas y la app se veía grande e
 * incoherente. Este test lo impide de forma independiente de la pantalla y de la escala del sistema.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(import.meta.dirname, "..");

function ficheros(dir: string): string[] {
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
		const p = path.join(dir, f.name);
		if (f.isDirectory()) return ["node_modules", ".next"].includes(f.name) ? [] : ficheros(p);
		return p.endsWith(".tsx") ? [p] : [];
	});
}

describe("escala tipográfica", () => {
	it("ningún componente usa un tamaño de letra en píxeles fuera de la escala", () => {
		const sueltos = [path.join(RAIZ, "components"), path.join(RAIZ, "app")]
			.flatMap(ficheros)
			.flatMap((f) => [...fs.readFileSync(f, "utf8").matchAll(/text-\[[0-9.]+px\]/g)].map((m) => `${path.relative(RAIZ, f)}: ${m[0]}`));
		assert.deepEqual(sueltos, [], "usa text-xs, text-sm, text-base, text-lg, text-xl, text-2xl o text-3xl");
	});

	it("la escala es la C: 12 · 13 · 14 · 16 · 20 · 24 · 30", () => {
		const css = fs.readFileSync(path.join(RAIZ, "app/globals.css"), "utf8");
		const valor = (t: string) => css.match(new RegExp(`--text-${t}:\\s*([0-9.]+)px`))?.[1];
		assert.deepEqual(["xs", "sm", "base", "lg", "xl", "2xl", "3xl"].map(valor), ["12", "13", "14", "16", "20", "24", "30"]);
	});

	it("titulo-pagina es 32 px y la prosa 14 px con interlineado 1,7 (guía de diseño)", () => {
		const css = fs.readFileSync(path.join(RAIZ, "app/globals.css"), "utf8");
		assert.match(css, /@utility titulo-pagina \{\s*font-size: 32px;/);
		assert.match(css, /--lh-prose-size: 14px;/);
		assert.match(css, /--lh-prose-leading: 1\.7;/);
	});
});

describe("roles tipográficos (docs/sistema-de-diseno.md)", () => {
	const css = fs.readFileSync(path.join(RAIZ, "app/globals.css"), "utf8");
	const cuerpo = (rol: string) => css.match(new RegExp(`@utility ${rol} \\{([^}]*)\\}`))?.[1]?.replace(/\s+/g, " ").trim();

	it("cada rol fija los valores de la tabla", () => {
		assert.deepEqual(
			["titulo-bloque", "titulo-seccion", "cuerpo-ui", "cuerpo-ui-fuerte", "etiqueta", "rotulo", "tutor-nota", "codigo"].map(cuerpo),
			[
				"@apply text-2xl font-semibold;",
				"@apply text-xl font-semibold;",
				"@apply text-base font-normal;",
				"@apply text-base font-semibold;",
				"@apply text-sm font-normal;",
				"@apply text-xs font-semibold uppercase; letter-spacing: 0.06em;",
				"font-size: 15px; font-weight: 400;",
				"@apply font-mono text-sm font-normal; line-height: 1.6;",
			],
		);
	});

	it("los títulos (.font-title) pesan 600, no 700", () => {
		assert.match(css, /\.font-title \{\s*font-weight: 600;/);
	});
});
