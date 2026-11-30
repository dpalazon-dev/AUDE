/**
 * Recomendaciones en su página (`/recomendaciones`): una superficie por vigente, en el orden recibido, bajo la cabecera de la página;
 * sin vigentes, el estado vacío. Es una pieza pura: render estático.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RecomendacionesEstudio } from "../components/estudio/recomendaciones-pagina.tsx";
import type { RecomendacionVigente } from "../components/estudio/recomendacion-vigente.ts";

const vigente = (id: string, mostradaEn: string | null = null): RecomendacionVigente =>
	({ id, tipo: "tarea-sin-conversacion", ancla: { tipo: "plan", id: "p1" }, elementoId: "t1", mostradaEn, titulo: `Tarea ${id}`, objeto: "Dominar álgebra" });

const html = (recomendaciones: RecomendacionVigente[] | null) =>
	renderToStaticMarkup(<RecomendacionesEstudio recomendaciones={recomendaciones} navegar={() => {}} />);

describe("RecomendacionesEstudio", () => {
	it("una superficie por vigente, en el orden recibido, con cabecera «Recomendaciones»", () => {
		const h = html([vigente("r1"), vigente("r2")]);
		assert.match(h, /<h1[^>]*>Recomendaciones<\/h1>/);
		assert.match(h, /Lo que el tutor te sugiere ahora para tu plan y tu estudio\./);
		assert.ok(h.indexOf('data-recomendacion="r1"') >= 0, "r1");
		assert.ok(h.indexOf('data-recomendacion="r1"') < h.indexOf('data-recomendacion="r2"'), "r1 antes que r2");
		assert.doesNotMatch(h, /El tutor no tiene recomendaciones ahora\./);
	});

	it("sin vigentes: «El tutor no tiene recomendaciones ahora.»", () => {
		assert.match(html([]), /El tutor no tiene recomendaciones ahora\./);
	});

	it("mientras se lee no dice que no haya ninguna", () => {
		const h = html(null);
		assert.match(h, /<h1[^>]*>Recomendaciones<\/h1>/);
		assert.doesNotMatch(h, /El tutor no tiene recomendaciones ahora\./);
	});
});
