/**
 * Lo que la barra lateral decide con los datos que lee (poda de Inicio y barra, 16-dic-2026): qué conversaciones
 * son «Recientes», qué pendiente espera a quien estudia y qué entradas de «Más» tienen contenido. Funciones puras.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { conProgreso, MAXIMO_RECIENTES, pendiente, recientes, repasosDeHoy } from "../components/estudio/avisos-barra.ts";
import { SIN_META, type MetaConversacion } from "../components/estudio/estado-conversaciones.ts";
import type { ConversacionLista } from "../components/estudio/conversaciones.ts";
import type { LecturaInicio, LecturaPlanes } from "../components/estudio/tipos.ts";

const conv = (id: string, title: string, updatedAt: string): ConversacionLista =>
	({ id, title, updatedAt, origen: "libre", unidad: null, plan: null });
const meta = (por: Record<string, Partial<MetaConversacion>>) => (id: string): MetaConversacion => ({ ...SIN_META, ...por[id] });

describe("recientes", () => {
	const lista = [conv("a", "Vieja", "2026-12-01T10:00:00Z"), conv("b", "Nueva", "2026-12-15T10:00:00Z"), conv("c", "Media", "2026-12-10T10:00:00Z")];

	it("las últimas primero, por su última actividad", () => {
		assert.deepEqual(recientes(lista, meta({})).filas.map(f => f.id), ["b", "c", "a"]);
	});

	it("deja fuera las archivadas y no inventa título: sin él, «Sin título»", () => {
		const { filas } = recientes([...lista, conv("d", "  ", "2026-12-16T10:00:00Z")], meta({ a: { archivada: true } }));
		assert.deepEqual(filas.map(f => f.id), ["d", "b", "c"]);
		assert.equal(filas[0]!.titulo, "Sin título");
	});

	it("marca la que espera respuesta", () => {
		const { filas } = recientes(lista, meta({ c: { estado: "te-espera" } }));
		assert.deepEqual(filas.map(f => f.espera), [false, true, false]);
	});

	it("con tope: enseña las primeras y dice que hay más; sin pasar el tope, no hay más", () => {
		const muchas = Array.from({ length: MAXIMO_RECIENTES + 3 }, (_, i) => conv(`c${i}`, `Conversación ${i}`, new Date(2026, 11, 1, 10, i).toISOString()));
		const r = recientes(muchas, meta({}));
		assert.equal(r.filas.length, MAXIMO_RECIENTES);
		assert.equal(r.hayMas, true);
		assert.equal(r.filas[0]!.id, `c${MAXIMO_RECIENTES + 2}`);
		assert.equal(recientes(lista, meta({})).hayMas, false);
	});

	it("sin lectura, nada", () => {
		assert.deepEqual(recientes(null, meta({})), { filas: [], hayMas: false });
	});
});

describe("pendiente", () => {
	it("no se enseña sin nada por decidir ni recomendaciones vigentes", () => {
		assert.deepEqual(pendiente({ porDecidir: 0, recomendaciones: [] }), { visible: false, avisos: 0 });
		assert.deepEqual(pendiente({ porDecidir: 0, recomendaciones: null }), { visible: false, avisos: 0 });
	});

	it("con decisiones por tomar o recomendaciones vigentes se enseña; el aviso cuenta decisiones y recomendaciones sin ver", () => {
		assert.deepEqual(pendiente({ porDecidir: 2, recomendaciones: [{ mostradaEn: null }, { mostradaEn: "2026-12-15T10:00:00Z" }] }), { visible: true, avisos: 3 });
	});

	it("con recomendaciones ya vistas sigue ahí, pero sin número", () => {
		assert.deepEqual(pendiente({ porDecidir: 0, recomendaciones: [{ mostradaEn: "2026-12-15T10:00:00Z" }] }), { visible: true, avisos: 0 });
	});
});

describe("repasosDeHoy", () => {
	const inicio = (repasos: LecturaInicio["repasos"]): LecturaInicio => ({ paso: null, pasos: [], repasos, proximos: [], abierto: null });
	it("cuenta los repasos fijados por fecha, no los intentos a medias", () => {
		assert.equal(repasosDeHoy(inicio([
			{ unitId: "u1", titulo: "A", tarea: "libre", intentoId: null, fecha: "2026-12-16" },
			{ unitId: "u2", titulo: "B", tarea: "libre", intentoId: "i1", fecha: null },
		])), 1);
		assert.equal(repasosDeHoy(null), 0);
	});
});

describe("conProgreso", () => {
	const plan = (elementos: number): LecturaPlanes => ({ planes: [{ id: "p", revision: 1, objetivo: "X", estado: "activo", origen: "manual", hechos: 0, total: elementos, cambios: [], elementos: [] }], sinPlan: [] });
	it("Progreso tiene contenido cuando algún plan tiene elementos", () => {
		assert.equal(conProgreso(null), false);
		assert.equal(conProgreso({ planes: [], sinPlan: [] }), false);
		assert.equal(conProgreso(plan(0)), false);
		assert.equal(conProgreso(plan(3)), true);
	});
});
