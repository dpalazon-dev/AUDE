/** Las partes de herramienta del chat: las tarjetas propias mandan; todo lo demás, incluidas las herramientas de
 *  conversaciones guardadas con sistemas retirados, conserva la traza genérica con el texto nativo del resultado. */
import React from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ToolPartRenderer } from "../components/tool-part-renderer.tsx";
import type { LhViewPart } from "../src/core/index.ts";

const parte = (overrides: Partial<LhViewPart> = {}): LhViewPart =>
	({ type: "tool-plugin_task", toolCallId: "call-1", state: "output-available", input: { subject: "fixture" }, ...overrides });

describe("ToolPartRenderer", () => {
	it("una herramienta desconocida (p. ej. de un plugin retirado) se pinta como tarjeta genérica con el texto nativo y sin volcar imágenes", () => {
		const html = renderToStaticMarkup(<ToolPartRenderer part={parte({ result: { content: [
			{ type: "text", text: "respuesta nativa sin detalles" }, { type: "image", data: "NEVER_RENDER_IMAGE_BYTES", mimeType: "image/png" },
		], details: undefined, isError: false } })} />);
		assert.ok(html.includes('data-testid="tool-call-card"'));
		assert.ok(html.includes("plugin_task"));
		assert.ok(html.includes("respuesta nativa sin detalles"));
		assert.ok(html.includes("Image attached to the model: image/png"));
		assert.ok(!html.includes("NEVER_RENDER_IMAGE_BYTES"));
	});

	it("si hay detalles, se leen en la tarjeta", () => {
		const html = renderToStaticMarkup(<ToolPartRenderer part={parte({ output: { structured: "los detalles siguen legibles" } })} />);
		assert.ok(html.includes("los detalles siguen legibles"));
	});

	it("la llamada de plan ya resuelta y las preguntas no se pintan aquí (las pinta su dock o su bloque)", () => {
		assert.equal(renderToStaticMarkup(<ToolPartRenderer part={parte({ type: "tool-plan_init", output: { ok: true } })} />), "");
		assert.equal(renderToStaticMarkup(<ToolPartRenderer part={parte({ type: "tool-quiz" })} />), "");
	});

	it("una herramienta con tarjeta propia mantiene esa tarjeta y no la genérica", () => {
		const html = renderToStaticMarkup(<ToolPartRenderer part={{ type: "tool-show_image", toolCallId: "img-1", state: "output-available", input: {}, output: { path: "fixture.png" } }} />);
		assert.ok(!html.includes('data-testid="tool-call-card"'), html.slice(0, 200));
	});
});
