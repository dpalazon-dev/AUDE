/**
 * «Pendiente» (`/recomendaciones`): lo que espera confirmación y, debajo, una superficie por recomendación vigente en el orden
 * recibido; sin nada de ninguna clase, el estado vacío. Es una pieza pura: render estático.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RecomendacionesEstudio } from "../components/estudio/recomendaciones-pagina.tsx";
import type { RecomendacionVigente } from "../components/estudio/recomendacion-vigente.ts";
import type { LecturaPorDecidir } from "../components/estudio/tipos.ts";

const vigente = (id: string, tipo = "planificar-tarea", mostradaEn: string | null = null): RecomendacionVigente =>
	({ id, tipo, ancla: { tipo: "plan", id: "p1" }, elementoId: "t1", mostradaEn, titulo: `Tarea ${id}`, objeto: "Dominar álgebra" });

const nada = () => {};
const VACIA: LecturaPorDecidir = { planes: [], cambios: [], sugerencias: [], borradores: [] };
const UNA: LecturaPorDecidir = { ...VACIA, borradores: [{ id: "b1", tipo: "hecho", resumen: "El agua hierve a 100 grados", origen: "tutor", registros: 1 }] };
const decisiones = (lectura: LecturaPorDecidir | null, errorLectura = false) => ({ lectura, errorLectura, reintentar: nada, acciones: { abrirPlan: nada, abrirUnidad: nada } });

const html = (recomendaciones: RecomendacionVigente[] | null, porDecidir?: ReturnType<typeof decisiones>) =>
	renderToStaticMarkup(<RecomendacionesEstudio recomendaciones={recomendaciones} navegar={nada} porDecidir={porDecidir} />);

describe("RecomendacionesEstudio", () => {
	it("cabecera «Pendiente» y una superficie por vigente, en el orden recibido dentro de su bloque", () => {
		const h = html([vigente("r1", "plan-en-riesgo"), vigente("r2", "plan-en-riesgo")]);
		assert.match(h, /<h1[^>]*>Pendiente<\/h1>/);
		assert.match(h, /Lo que el tutor te propone y lo que te aconseja ahora\./);
		assert.ok(h.indexOf('data-recomendacion="r1"') >= 0, "r1");
		assert.ok(h.indexOf('data-recomendacion="r1"') < h.indexOf('data-recomendacion="r2"'), "r1 antes que r2");
		assert.doesNotMatch(h, /No tienes nada pendiente/);
	});

	it("dos bloques: «Tu plan» (plan-en-riesgo, priorizar-area, tema-abandonado) y «Detalles» (cambiar-enfoque, preparar-hito, planificar-tarea)", () => {
		const h = html([
			vigente("d1", "planificar-tarea"), vigente("p1", "tema-abandonado"), vigente("d2", "cambiar-enfoque"),
			vigente("p2", "plan-en-riesgo"), vigente("d3", "preparar-hito"), vigente("p3", "priorizar-area"),
		]);
		const plan = h.indexOf(">Tu plan<"), detalles = h.indexOf(">Detalles<");
		assert.ok(plan >= 0 && detalles > plan, "«Tu plan» y luego «Detalles»");
		for (const id of ["p1", "p2", "p3"]) assert.ok(h.indexOf(`data-recomendacion="${id}"`) > plan && h.indexOf(`data-recomendacion="${id}"`) < detalles, `${id} en «Tu plan»`);
		for (const id of ["d1", "d2", "d3"]) assert.ok(h.indexOf(`data-recomendacion="${id}"`) > detalles, `${id} en «Detalles»`);
		assert.ok(h.indexOf('data-recomendacion="p1"') < h.indexOf('data-recomendacion="p2"') && h.indexOf('data-recomendacion="p2"') < h.indexOf('data-recomendacion="p3"'), "orden recibido en «Tu plan»");
	});

	it("un bloque vacío no se muestra", () => {
		const soloDetalles = html([vigente("d1", "preparar-hito")]);
		assert.doesNotMatch(soloDetalles, />Tu plan</);
		assert.match(soloDetalles, />Detalles</);
		const soloPlan = html([vigente("p1", "plan-en-riesgo")]);
		assert.match(soloPlan, />Tu plan</);
		assert.doesNotMatch(soloPlan, />Detalles</);
	});

	it("sin nada de ninguna clase: «No tienes nada pendiente de confirmar.» y ningún bloque", () => {
		const h = html([], decisiones(VACIA));
		assert.match(h, /No tienes nada pendiente de confirmar\./);
		assert.doesNotMatch(h, /Para confirmar/);
		assert.doesNotMatch(h, />Tu plan</);
		assert.doesNotMatch(h, />Detalles</);
		assert.doesNotMatch(h, /El tutor no tiene recomendaciones ahora\./);
	});

	it("con algo por confirmar muestra «Para confirmar» y no el vacío, aunque no haya recomendaciones", () => {
		const h = html([], decisiones(UNA));
		assert.match(h, /data-testid="para-confirmar"/);
		assert.match(h, /Nada cambia en tu plan ni en tu base de conocimiento sin que lo confirmes\./);
		assert.doesNotMatch(h, /No tienes nada pendiente/);
	});

	it("«Para confirmar» va antes que las recomendaciones", () => {
		const h = html([vigente("r1", "plan-en-riesgo")], decisiones(UNA));
		assert.ok(h.indexOf('data-testid="para-confirmar"') < h.indexOf('data-recomendacion="r1"'));
	});

	it("no declara el vacío mientras falta una de las dos lecturas", () => {
		assert.doesNotMatch(html([], decisiones(null)), /No tienes nada pendiente/);
		assert.doesNotMatch(html(null, decisiones(VACIA)), /No tienes nada pendiente/);
	});

	it("mientras se lee no dice que no haya ninguna", () => {
		const h = html(null);
		assert.match(h, /<h1[^>]*>Pendiente<\/h1>/);
		assert.doesNotMatch(h, /No tienes nada pendiente/);
	});
});
