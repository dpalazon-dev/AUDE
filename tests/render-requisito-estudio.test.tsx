/**
 * El Requisito en la página de la unidad (ticket 27, ADR 0011), pintado en estático: lo que conviene trabajar antes, con
 * el Origen de cada cosa, cómo se quita y se añade, y la propuesta del tutor con aceptar y descartar. Nada bloquea.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RequisitoUnidad } from "../components/estudio/requisito.tsx";

const nada = () => {};
const GRAFOS = { id: "u-grafos", titulo: "Grafos", estado: "activa" as const };
const ARBOLES = { id: "u-arboles", titulo: "Árboles", estado: "activa" as const };

const pintar = (props: Partial<React.ComponentProps<typeof RequisitoUnidad>> = {}) => renderToStaticMarkup(
	<RequisitoUnidad requiere={[]} candidatas={[]} propuesta={null} ocupado={false} guardar={nada} aceptar={nada} descartar={nada} abrir={nada} {...props} />,
);

describe("el Requisito de la unidad", () => {
	it("sin Requisito dice que es solo una nota y ofrece añadir unidades", () => {
		const html = pintar({ candidatas: [GRAFOS, ARBOLES] });
		assert.match(html, /Conviene trabajar antes/);
		assert.match(html, /data-origen="tuyo"/);
		assert.match(html, /Nada anotado\. Es solo una nota para ti: no impide trabajar esta unidad\./);
		assert.match(html, /<select[^>]*aria-label="Añadir una unidad que conviene trabajar antes"/);
		assert.match(html, /<option value="u-grafos">Grafos<\/option>/);
		assert.doesNotMatch(html, /data-testid="propuesta-requisito"/);
	});

	it("con Requisito lista cada unidad, con su botón para quitarla, y sin candidatas no hay selector", () => {
		const html = pintar({ requiere: [GRAFOS] });
		assert.match(html, />Grafos<\/button>/);
		assert.match(html, /aria-label="Quitar «Grafos» del requisito"/);
		assert.doesNotMatch(html, /<select/);
		assert.doesNotMatch(html, /Nada anotado/);
	});

	it("la propuesta del tutor sale como lectura del modelo, con su motivo, y se acepta o se descarta", () => {
		const html = pintar({ propuesta: { requiere: [GRAFOS, ARBOLES], motivo: "Comparten vocabulario" } });
		const bloque = html.slice(html.indexOf('data-testid="propuesta-requisito"'));
		assert.match(bloque, /convendría trabajar antes: «Grafos», «Árboles»\./);
		assert.match(bloque, /Comparten vocabulario/);
		assert.match(bloque, /data-origen="lectura-del-modelo"[^>]*>Lectura del modelo · del tutor</);
		assert.match(bloque, />Aceptar<\/button>/);
		assert.match(bloque, />Descartar<\/button>/);
	});

	it("ocupado, no se puede cambiar nada", () => {
		const html = pintar({ ocupado: true, requiere: [GRAFOS], candidatas: [ARBOLES], propuesta: { requiere: [ARBOLES], motivo: "" } });
		assert.match(html, /<select[^>]*disabled/);
		assert.match(html, /aria-label="Quitar «Grafos» del requisito"[^>]*disabled|disabled=""[^>]*aria-label="Quitar «Grafos» del requisito"/);
		assert.match(html, /<button[^>]*disabled=""[^>]*>Aceptar<\/button>/);
	});
});
