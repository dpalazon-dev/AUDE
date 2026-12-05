/** Demos sin red: CSP delante de todo, reescritura de CDN y prompt del constructor (H1/H7). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildDemoSrcDoc } from "../components/artifacts/demo-card.tsx";
import { cspMeta, hardenDemoHtml, sandboxCsp } from "../src/core/sandbox-html.ts";
import { DEMO_BUILDER_INSTRUCTIONS } from "../src/agent/subagents/demo-builder.ts";

const ORIGIN = "http://127.0.0.1:4310";
const META = cspMeta(ORIGIN);
const FULL = '<!doctype html><html lang="es"><head><title>d</title></head><body><canvas></canvas></body></html>';

describe("buildDemoSrcDoc: CSP", () => {
	it("el srcdoc lleva la CSP local, la primera cosa del head, y conserva el puente", () => {
		const doc = buildDemoSrcDoc(FULL, ORIGIN);
		assert.ok(doc.startsWith(`<!doctype html><html><head>${META}`), doc.slice(0, 200));
		assert.ok(doc.includes(sandboxCsp(ORIGIN)));
		assert.match(doc, /demo-resize/);
		assert.ok(doc.indexOf("demo-resize") < doc.lastIndexOf("</body>"));
		assert.ok(doc.includes("<canvas>"));
	});
	it("se crea el head aunque el documento no lo tenga (fragmento, sin html, sin doctype)", () => {
		for (const html of ["<div>fragmento</div>", "<body><p>x</p></body>", "<html><body>x</body></html>", "<!DOCTYPE HTML PUBLIC \"-//W3C//DTD HTML 4.01//EN\"><p>x</p>"]) {
			const doc = buildDemoSrcDoc(html, ORIGIN);
			assert.ok(doc.startsWith(`<!doctype html><html><head>${META}</head>`), html);
			assert.equal(doc.match(/<!doctype/gi)?.length, 1, "un solo doctype");
		}
	});
	it("un BOM o espacios delante del doctype no lo dejan duplicado", () => {
		const doc = hardenDemoHtml(`﻿  \n${FULL}`, ORIGIN);
		assert.equal(doc.match(/<!doctype/gi)?.length, 1);
	});
	it("una CSP, un <base> o un <head> con comentarios del modelo no pasan delante de la nuestra", () => {
		const hostil =
			'<!-- <head> --><!doctype html><html><head profile="x"><base href="https://evil.example/"><meta http-equiv="Content-Security-Policy" content="default-src *"><script>1</script></head><body></body></html>';
		const doc = buildDemoSrcDoc(hostil, ORIGIN);
		const ours = doc.indexOf(sandboxCsp(ORIGIN));
		assert.ok(ours > 0, "nuestra CSP esta");
		assert.ok(ours < doc.indexOf("default-src *"), "la CSP del modelo va despues (se intersectan; solo puede apretar)");
		assert.ok(ours < doc.indexOf("https://evil.example/"), "el <base> del modelo va despues de nuestro head");
		assert.ok(doc.indexOf("</head>") < doc.indexOf("<!-- <head> -->"), "nuestro head se cierra antes de cualquier contenido del modelo");
	});
});

describe("buildDemoSrcDoc: CDN", () => {
	it("reescribe KaTeX y Chart.js de cdnjs a las copias locales y deja el resto", () => {
		const html =
			'<html><head><link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.css">' +
			'<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.js"></script>' +
			'<script src="https://cdn.jsdelivr.net/npm/d3@7"></script></head><body></body></html>';
		const doc = buildDemoSrcDoc(html, ORIGIN);
		assert.ok(doc.includes('href="/vendor/katex/katex.min.css"'));
		assert.ok(doc.includes('src="/vendor/chartjs/chart.umd.min.js"'));
		assert.ok(doc.includes('src="https://cdn.jsdelivr.net/npm/d3@7"'), "otro CDN se queda; lo bloquean la CSP y Electron");
		assert.ok(!doc.includes("cdnjs"));
	});
});

describe("instrucciones del constructor de demos", () => {
	const text = DEMO_BUILDER_INSTRUCTIONS;
	it("solo bibliotecas locales y sin red", () => {
		assert.ok(!/cdnjs|jsdelivr|unpkg/i.test(text), "ningun CDN");
		assert.match(text, /NO network/);
		for (const url of ["/vendor/katex/katex.min.js", "/vendor/chartjs/chart.umd.min.js"]) assert.ok(text.includes(url), url);
		assert.match(text, /CDN import/);
		assert.match(text, /Vanilla JS/);
	});
});
