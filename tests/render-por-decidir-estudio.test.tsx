/**
 * «Por decidir» (ticket 02 de la segunda ronda): las tarjetas de decisión que antes pintaba la bandeja del inicio,
 * ahora en el panel que abre la barra lateral. Render estático de la lista, como las demás piezas del armazón.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ListaPorDecidir, totalPorDecidir } from "../components/estudio/por-decidir.tsx";
import type { LecturaPorDecidir } from "../components/estudio/tipos.ts";

const nada = () => {};
const acciones = { abrirUnidad: nada, abrirPlan: nada };
const VACIA: LecturaPorDecidir = { planes: [], cambios: [], sugerencias: [], borradores: [] };
const UNA_DE_CADA: LecturaPorDecidir = {
	planes: [{ id: "p7", revision: 1, objetivo: "Planaridad", elementos: 4 }],
	cambios: [{ id: "cp1", planId: "p1", objetivo: "Dominar grafos", descripcion: ["Quitar el tema «Recorridos BFS y DFS»"], motivo: "Ya lo dominas.", caducado: null }],
	sugerencias: [{ unitId: "u1", revision: 2, titulo: "Dijkstra", capacidad: "Explicar la relajación", criterio: "Sin mirar" }],
	borradores: [{ id: "d1", tipo: "pregunta", resumen: "¿Por qué ModeloA falla en BetaSet?", origen: "estudiante", registros: 1 }],
};
const lista = (props: Partial<React.ComponentProps<typeof ListaPorDecidir>> = {}) =>
	renderToStaticMarkup(<ListaPorDecidir lectura={UNA_DE_CADA} acciones={acciones} {...props} />);
const tarjetas = (html: string) => html.match(/<li[\s\S]*?<\/li>/g) ?? [];

describe("ListaPorDecidir", () => {
	it("una tarjeta por decisión: plan propuesto, cambio de un plan, sugerencia de capacidad y borrador, en ese orden", () => {
		const [plan, cambio, sugerencia, borrador, ...resto] = tarjetas(lista());
		assert.equal(resto.length, 0);
		// Las cuatro son componentes de A2UI (leídos del registro): en estático, su sitio con el esqueleto; sus botones los
		// pone la superficie, no esta lista.
		for (const t of [plan!, cambio!, sugerencia!, borrador!]) assert.match(t, /data-a2ui-esqueleto/);
		assert.doesNotMatch([plan, cambio, sugerencia, borrador].join(""), />Aceptar<|>Aplicar<|>Rechazar<|>Descartar<|>Confirmar</);
	});

	it("sin nada pendiente, lo dice", () => {
		const html = lista({ lectura: VACIA });
		assert.match(html, /Nada pendiente de tu decisión\./);
		assert.equal(tarjetas(html).length, 0);
	});

	it("mientras se lee, lo dice y no inventa un vacío; si la lectura falla, solo el error", () => {
		assert.match(lista({ lectura: null }), /Cargando…/);
		assert.doesNotMatch(lista({ lectura: null }), /Nada pendiente/);
		const fallo = lista({ lectura: null, errorLectura: true });
		assert.match(fallo, /role="alert"[^>]*>No se pudo leer lo pendiente de decidir\./);
		assert.doesNotMatch(fallo, /Cargando/);
	});
});

describe("totalPorDecidir", () => {
	it("suma planes, cambios, sugerencias y borradores; sin lectura, cero", () => {
		assert.equal(totalPorDecidir(UNA_DE_CADA), 4);
		assert.equal(totalPorDecidir(VACIA), 0);
		assert.equal(totalPorDecidir(null), 0);
	});
});
