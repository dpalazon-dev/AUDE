import React from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderWithInteractionLayers as renderToStaticMarkup } from "./interaction-layer-render.tsx";
import { ModelControl, etiquetaDeModelo } from "../components/model-picker.tsx";

// Una sola etiqueta discreta en el compositor: «modelo · nivel», que abre el selector (rediseño del chat, 16-dic-2026).
describe("la etiqueta del modelo y el nivel", () => {
	it("junta modelo y nivel con su nombre en español", () => {
		assert.equal(etiquetaDeModelo("openrouter/z-ai/glm-5.3-flash", "medium"), "glm-5.3-flash · medio");
		assert.equal(etiquetaDeModelo("claude-opus-5", "xhigh"), "claude-opus-5 · muy alto");
		assert.equal(etiquetaDeModelo("claude-opus-5", "off"), "claude-opus-5 · desactivado");
	});
	it("sin nivel, solo el modelo; sin modelo, «—»; nunca inglés suelto", () => {
		assert.equal(etiquetaDeModelo("claude-opus-5", undefined), "claude-opus-5");
		assert.equal(etiquetaDeModelo(undefined, "medium"), "—");
		assert.doesNotMatch(etiquetaDeModelo("m", "medium"), /medium/);
	});
});

describe("ModelControl", () => {
	it("pinta un solo botón con nombre accesible, sin las dos fichas de antes", () => {
		const html = renderToStaticMarkup(<ModelControl />);
		assert.match(html, /data-testid="model-selector"/);
		assert.match(html, /aria-label="Modelo y nivel de razonamiento: —"/);
		assert.match(html, /aria-haspopup="menu"/);
		assert.ok(!html.includes('data-testid="stats-thinking"'));
		assert.equal(html.split("<button").length - 1, 1);
	});
});
