import React from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { sugerenciasDeConversacionVacia, PREGUNTA_VACIA } from "../components/estudio/sugerencias-vacia.ts";
import { ConversacionVacia } from "../components/conversacion-vacia.tsx";
import type { LecturaInicio, LecturaPlanes, PlanLeido, ElementoPlan } from "../components/estudio/tipos.ts";

const ciclo = { orientar: "vacio", exponer: "vacio", reconstruir: "vacio", mantener: "vacio" } as const;
const tema = (id: string, titulo: string, hecho = false): ElementoPlan => ({ id, tipo: "tema", titulo, hecho, fecha: null, unidad: null });
const plan = (over: Partial<PlanLeido> = {}): PlanLeido => ({ id: "p1", revision: 1, objetivo: "Aprobar Cálculo", estado: "activo", origen: "manual", hechos: 0, total: 2, elementos: [tema("t1", "Límites"), tema("t2", "Derivadas")], cambios: [], ...over });
const planes = (...ps: PlanLeido[]): LecturaPlanes => ({ planes: ps, sinPlan: [] });
const inicio = (over: Partial<LecturaInicio> = {}): LecturaInicio => ({ paso: null, pasos: [], repasos: [], proximos: [], abierto: null, ...over });
const repaso = { unitId: "u9", titulo: "Series", tarea: "guiada", intentoId: null, fecha: "2026-12-16" } as LecturaInicio["repasos"][number];

describe("sugerencias de la conversación vacía", () => {
	it("la pregunta es la de Inicio, sin segunda línea", () => {
		assert.equal(PREGUNTA_VACIA, "¿Qué quieres aprender hoy?");
	});

	it("con plan y un tema pendiente, la primera es «Empezar: <tema>» y enlaza al tema resaltado en el plan", () => {
		const [primera] = sugerenciasDeConversacionVacia(planes(plan()), inicio());
		assert.deepEqual(primera, { id: "empezar", texto: "Empezar: Límites", ruta: "/plan/p1?tema=t1" });
	});

	it("salta los temas hechos y las tareas e hitos; ignora planes sin activar y archivados", () => {
		const p = plan({ elementos: [tema("t1", "Límites", true), { id: "h1", tipo: "hito", titulo: "Parcial", hecho: false, fecha: "2027-01-10", unidad: null }, tema("t2", "Derivadas")] });
		assert.equal(sugerenciasDeConversacionVacia(planes(p), inicio())[0]!.texto, "Empezar: Derivadas");
		const sinActivo = planes(plan({ estado: "propuesto" }), plan({ id: "p2", estado: "archivado" }));
		assert.ok(!sugerenciasDeConversacionVacia(sinActivo, inicio()).some((s) => s.id === "empezar"));
		const todoHecho = planes(plan({ elementos: [tema("t1", "Límites", true)] }));
		assert.ok(!sugerenciasDeConversacionVacia(todoHecho, inicio()).some((s) => s.id === "empezar"));
	});

	it("el tema se codifica en la URL", () => {
		const p = plan({ elementos: [tema("t 1/a", "Límites")] });
		assert.equal(sugerenciasDeConversacionVacia(planes(p), inicio())[0]!.ruta, "/plan/p1?tema=t%201%2Fa");
	});

	it("«Repasar lo que vence hoy» solo si hay repasos, y lleva a practicar el primero", () => {
		const con = sugerenciasDeConversacionVacia(null, inicio({ repasos: [repaso] }));
		assert.equal(con[0]!.id, "repasar");
		assert.equal(con[0]!.texto, "Repasar lo que vence hoy");
		assert.match(con[0]!.ruta!, /^\/practicar\/u9|\/practicar|\/intento/);
		assert.ok(!sugerenciasDeConversacionVacia(null, inicio()).some((s) => s.id === "repasar"));
	});

	it("el paso principal de repasar también cuenta como lo que vence hoy", () => {
		const paso = { tipo: "repasar", accion: "Repasa", motivo: "vence", boton: "Repasar", unitId: "u5", titulo: "Límites" } as LecturaInicio["paso"];
		const s = sugerenciasDeConversacionVacia(null, inicio({ paso }));
		assert.equal(s[0]!.id, "repasar");
		assert.match(s[0]!.ruta!, /u5/);
	});

	it("la duda siempre está, va la última y no lleva ruta; como mucho tres", () => {
		const todas = sugerenciasDeConversacionVacia(planes(plan()), inicio({ repasos: [repaso] }));
		assert.deepEqual(todas.map((s) => s.id), ["empezar", "repasar", "duda"]);
		assert.equal(todas.at(-1)!.texto, "Preguntar una duda");
		assert.equal(todas.at(-1)!.ruta, undefined);
		assert.deepEqual(sugerenciasDeConversacionVacia(null, null).map((s) => s.id), ["duda"], "sin datos, solo la duda");
		assert.ok(todas.length <= 3);
	});
});

describe("ConversacionVacia", () => {
	const sugerencias = sugerenciasDeConversacionVacia(planes(plan()), inicio({ repasos: [repaso] }));
	it("una pregunta centrada, el compositor y las sugerencias en filas (no fichas)", () => {
		const html = renderToStaticMarkup(<ConversacionVacia sugerencias={sugerencias} onDuda={() => {}}><div data-testid="composer-hueco" /></ConversacionVacia>);
		assert.match(html, /<h1[^>]*>¿Qué quieres aprender hoy\?<\/h1>/);
		assert.ok(html.indexOf("<h1") < html.indexOf("composer-hueco") && html.indexOf("composer-hueco") < html.indexOf("Empezar: Límites"), "pregunta, compositor, sugerencias");
		assert.match(html, /<a[^>]*href="\/plan\/p1\?tema=t1"[^>]*>[\s\S]*Empezar: Límites/);
		assert.match(html, /<button[^>]*>[\s\S]*Preguntar una duda/);
		assert.doesNotMatch(html, /rounded-full border/, "filas de texto con icono, no fichas redondas");
		assert.doesNotMatch(html, /Diseñar plan|Bifurcar|New session|teacher|What do you want/);
		assert.match(html, /<svg/);
	});
	it("sin sugerencias no pinta la lista", () => {
		const html = renderToStaticMarkup(<ConversacionVacia sugerencias={[]} onDuda={() => {}}><span /></ConversacionVacia>);
		assert.doesNotMatch(html, /<ul/);
	});
});
