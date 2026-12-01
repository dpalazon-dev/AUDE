import React from "react";
(globalThis as { React?: typeof React }).React = React;
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { hasReasoningToShow, ReasoningPart } from "../components/ai-elements/reasoning.tsx";
import { AppearanceProvider } from "../components/settings/appearance.tsx";
import { BUILTIN_THEMES } from "../src/core/index.ts";

// Fork divergence (docs/sistema-comun/divergencias.md): a thinking block that
// settled without text draws no toggle.
describe("reasoning part — empty thinking", () => {
	it("draws nothing once settled with empty or blank text", () => {
		for (const text of [undefined, "", "   \n\t "]) {
			assert.equal(hasReasoningToShow(text, false), false);
			assert.equal(renderToStaticMarkup(<ReasoningPart text={text} />), "");
		}
	});
	it("keeps the row while streaming, even before any text arrives", () => {
		assert.equal(hasReasoningToShow("", true), true);
		assert.match(renderToStaticMarkup(<ReasoningPart text="" isStreaming />), /Razonando/);
	});
	it("keeps a settled block that has text, with its label", () => {
		assert.match(renderToStaticMarkup(<ReasoningPart text="Comparo las dos hipótesis." />), /RAZONAMIENTO DEL AGENTE/);
	});
});

describe("reasoning part — «Mostrar el razonamiento» off", () => {
	const off = (node: React.ReactNode) => renderToStaticMarkup(
		<AppearanceProvider initialAppearance={{ showReasoning: false }} initialTheme={BUILTIN_THEMES[0]!}>{node}</AppearanceProvider>,
	);
	it("hides a settled block even when it has text", () => {
		assert.equal(off(<ReasoningPart text="Comparo las dos hipótesis." />), "");
	});
	it("keeps the working spinner while streaming, without the toggle", () => {
		const html = off(<ReasoningPart text="Comparo" isStreaming />);
		assert.match(html, /reasoning-working/);
		assert.match(html, /Razonando/);
		assert.doesNotMatch(html, /Comparo/);
		assert.doesNotMatch(html, /<button/);
	});
});
