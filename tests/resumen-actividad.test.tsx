import React from "react";
(globalThis as { React?: typeof React }).React = React;
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { agruparActividad, resumenDeActividad, type ParteDeActividad } from "../components/actividad.ts";
import { ResumenDeActividad } from "../components/resumen-de-actividad.tsx";
import { AppearanceProvider } from "../components/settings/appearance.tsx";
import { ReasoningPart } from "../components/ai-elements/reasoning.tsx";
import { BUILTIN_THEMES } from "../src/core/index.ts";

const herramienta = (tool: string, extra: Record<string, unknown> = {}): ParteDeActividad =>
	({ type: `tool-${tool}`, state: "output-available", toolCallId: `t-${tool}`, input: {}, ...extra }) as ParteDeActividad;
const razonamiento = (text = "No sources are available, so I'll draft a plan"): ParteDeActividad => ({ type: "reasoning", text }) as ParteDeActividad;
const paso = { type: "step-start" } as ParteDeActividad;

describe("resumen de actividad — la línea legible", () => {
	it("une las herramientas en pasado y con el recuento de resultados", () => {
		const partes = [
			herramienta("estudio_estado", { input: { chatId: "chat_1" }, output: { ok: true } }),
			herramienta("estudio_buscar", { input: { consulta: "x", k: 10 }, output: { ok: true, hits: 1 } }),
		];
		assert.equal(resumenDeActividad(partes), "Consultó tu plan · Buscó en tu estudio (1 resultado)");
	});
	it("recuentos en plural y cero", () => {
		assert.equal(resumenDeActividad([herramienta("estudio_buscar", { output: { ok: true, hits: 4 } })]), "Buscó en tu estudio (4 resultados)");
		assert.equal(resumenDeActividad([herramienta("estudio_buscar", { output: { ok: true, hits: 0 } })]), "Buscó en tu estudio (sin resultados)");
	});
	it("una herramienta que falló lo dice en llano", () => {
		assert.equal(resumenDeActividad([herramienta("estudio_estado", { state: "output-error", errorText: "boom" })]), "No pudo consultar tu plan");
		assert.equal(resumenDeActividad([herramienta("estudio_buscar", { output: { ok: false, code: "x" } })]), "No pudo buscar en tu estudio");
	});
	it("una herramienta sin etiqueta usa un nombre genérico, nunca el identificador", () => {
		const linea = resumenDeActividad([herramienta("mi_plugin__hacer_cosa", { output: "ok" })]);
		assert.equal(linea, "Usó una herramienta");
		assert.doesNotMatch(linea, /plugin|hacer_cosa/);
		assert.equal(resumenDeActividad([herramienta("mi_plugin__hacer_cosa", { state: "output-error", errorText: "x" })]), "No pudo usar una herramienta");
	});
	it("las repeticiones no ensucian la línea", () => {
		assert.equal(resumenDeActividad([herramienta("read"), herramienta("read"), herramienta("read")]), "Leyó un archivo (3 veces)");
		assert.equal(
			resumenDeActividad([herramienta("estudio_buscar", { output: { hits: 2 } }), herramienta("estudio_buscar", { output: { hits: 3 } })]),
			"Buscó en tu estudio (5 resultados)",
		);
	});
	it("en marcha dice el paso en gerundio", () => {
		assert.equal(resumenDeActividad([herramienta("estudio_estado", { state: "input-available", output: undefined })]), "Consultando tu plan…");
	});
	it("el razonamiento y los pasos no entran en la línea", () => {
		assert.equal(resumenDeActividad([razonamiento(), paso]), "");
	});
});

describe("resumen de actividad — agrupación", () => {
	const partes = [paso, razonamiento(), herramienta("estudio_estado"), paso, razonamiento(), herramienta("estudio_buscar"), { type: "text", text: "Hola" } as ParteDeActividad];
	it("agrupa razonamiento y trazas contiguas, también a través de los pasos", () => {
		const g = agruparActividad(partes, false);
		assert.deepEqual([...g.inicio.entries()], [[1, [1, 2, 4, 5]]]);
		assert.deepEqual([...g.omitidas].sort(), [2, 4, 5]);
		assert.deepEqual([...g.pasoInterior], [3]);
	});
	it("con los detalles técnicos activados no agrupa nada", () => {
		const g = agruparActividad(partes, true);
		assert.equal(g.inicio.size, 0);
		assert.equal(g.omitidas.size, 0);
	});
	it("preguntas, propuestas y tarjetas interactivas quedan fuera", () => {
		for (const tool of ["quiz", "ask_user_question", "explain", "estudio_proponer_plan", "estudio_proponer_unidad", "estudio_cambiar_plan", "show_image", "problem", "research", "widget"]) {
			const g = agruparActividad([herramienta(tool)], false);
			assert.equal(g.inicio.size, 0, tool);
		}
		const g = agruparActividad([herramienta("estudio_estado"), herramienta("quiz"), herramienta("estudio_buscar")], false);
		assert.deepEqual([...g.inicio.keys()], [0, 2]);
	});
});

describe("resumen de actividad — lo que se pinta", () => {
	const partes = [
		razonamiento(),
		herramienta("estudio_estado", { input: { chatId: "chat_abc" }, output: { ok: true } }),
		herramienta("estudio_buscar", { input: { consulta: "plan", k: 10 }, output: { ok: true, hits: 1 } }),
	];
	it("una sola línea, sin JSON, sin Entrada/Salida y sin el razonamiento del modelo", () => {
		const html = renderToStaticMarkup(<ResumenDeActividad partes={partes} transmitiendo={false} />);
		assert.match(html, /Consultó tu plan · Buscó en tu estudio \(1 resultado\)/);
		for (const prohibido of [/Entrada/, /Salida/, /chatId/, /chat_abc/, /consulta/, /&quot;/, /hits/, /No sources/, /RAZONAMIENTO/, /estudio_buscar/]) {
			assert.doesNotMatch(html, prohibido);
		}
		assert.doesNotMatch(html, /<details|<button/);
	});
	it("sin nada que decir y ya asentado, no pinta nada", () => {
		assert.equal(renderToStaticMarkup(<ResumenDeActividad partes={[razonamiento()]} transmitiendo={false} />), "");
	});
	it("mientras razona sin herramientas, mantiene la señal de trabajo", () => {
		assert.match(renderToStaticMarkup(<ResumenDeActividad partes={[razonamiento("")]} transmitiendo />), /Razonando/);
	});
	it("avisa del fallo con el icono de aviso", () => {
		const html = renderToStaticMarkup(<ResumenDeActividad partes={[herramienta("estudio_estado", { state: "output-error", errorText: "x" })]} transmitiendo={false} />);
		assert.match(html, /No pudo consultar tu plan/);
		assert.match(html, /data-estado-herramienta="fallida"/);
	});
	it("con el ajuste activado se ve el detalle de siempre: razonamiento y tarjeta con Entrada/Salida", async () => {
		const { ToolCallCard } = await import("../components/artifacts/tool-call-card.tsx");
		const on = renderToStaticMarkup(
			<AppearanceProvider initialAppearance={{ showTechnicalDetails: true }} initialTheme={BUILTIN_THEMES[0]!}>
				<ReasoningPart text="No sources are available" />
				<ToolCallCard part={partes[2] as never} />
			</AppearanceProvider>,
		);
		assert.match(on, /RAZONAMIENTO DEL AGENTE/);
		assert.match(on, /Entrada/);
		assert.match(on, /Salida/);
		assert.match(on, /consulta/);
	});
});

describe("start_probe", () => {
	it("no dice «Usó una herramienta»: el separador de fase ya cuenta que empieza el sondeo", () => {
		assert.equal(resumenDeActividad([{ type: "tool-start_probe", state: "output-available", output: {} }]), "");
		assert.equal(resumenDeActividad([{ type: "tool-start_probe", state: "input-available" }]), "");
		assert.equal(resumenDeActividad([{ type: "tool-estudio_estado", state: "output-available" }, { type: "tool-start_probe", state: "output-available" }]), "Consultó tu plan");
	});
	it("si falla, sí se dice", () => {
		assert.equal(resumenDeActividad([{ type: "tool-start_probe", state: "output-error", errorText: "x" }]), "No pudo empezar el sondeo");
	});
});
