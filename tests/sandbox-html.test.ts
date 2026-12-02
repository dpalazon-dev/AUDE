/** Aislamiento de widgets y demos: CSP sin red y reescritura de las URLs antiguas de CDN (H1/H7). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { documento } from "../components/a2ui/widget-vista.tsx";
import { proxy } from "../proxy.ts";
import { rewriteCdnToLocal, sandboxCsp } from "../src/core/sandbox-html.ts";

const ORIGIN = "http://127.0.0.1:4310";
const tema = { vars: { "--radius": "8px" }, oscuro: false };

describe("sandboxCsp", () => {
	const csp = sandboxCsp(ORIGIN);
	const directive = (name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";
	it("no deja salir ni cargar nada de fuera del origen de la app", () => {
		assert.match(csp, /default-src 'none'/);
		assert.match(csp, /connect-src 'none'/);
		assert.match(csp, /form-action 'none'/);
		assert.match(csp, /img-src data: blob:(;|$)/);
		assert.ok(!/cdnjs|https:\/\/(?!127)/.test(csp), "ningun host externo");
		const hosts = csp.match(/https?:\/\/[^\s;]+/g) ?? [];
		assert.ok(hosts.length > 0 && hosts.every((h) => h.startsWith(`${ORIGIN}/vendor/`)), `solo /vendor/ del origen: ${hosts.join(",")}`);
	});
	it("scripts, estilos y fuentes salen solo de las carpetas de bibliotecas", () => {
		assert.equal(directive("script-src"), `script-src 'unsafe-inline' ${ORIGIN}/vendor/katex/ ${ORIGIN}/vendor/chartjs/`);
		assert.equal(directive("style-src"), `style-src 'unsafe-inline' ${ORIGIN}/vendor/katex/`);
		assert.equal(directive("font-src"), `font-src data: ${ORIGIN}/vendor/katex/`);
	});
});

describe("rewriteCdnToLocal", () => {
	it("reescribe KaTeX de cdnjs, cualquier version, a la copia local", () => {
		const html = [
			'<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.css">',
			'<script src="https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.15.2/katex.min.js"></script>',
			"<script src='//cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/contrib/auto-render.min.js'></script>",
		].join("\n");
		const out = rewriteCdnToLocal(html);
		assert.ok(out.includes('href="/vendor/katex/katex.min.css"'));
		assert.ok(out.includes('src="/vendor/katex/katex.min.js"'));
		assert.ok(out.includes("src='/vendor/katex/contrib/auto-render.min.js'"));
		assert.ok(!out.includes("cdnjs"));
	});
	it("reescribe Chart.js (umd con y sin .min) y quita integrity y crossorigin de esas etiquetas", () => {
		const out = rewriteCdnToLocal(
			'<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.js" integrity="sha512-abc" crossorigin="anonymous"></script>' +
				'<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/3.9.1/chart.min.js"></script>',
		);
		assert.equal(out, '<script src="/vendor/chartjs/chart.umd.min.js"></script><script src="/vendor/chartjs/chart.umd.min.js"></script>');
	});
	it("deja intacto cualquier otro CDN o fichero y no toca etiquetas ajenas", () => {
		for (const html of [
			'<script src="https://cdnjs.cloudflare.com/ajax/libs/jquery/3.7.1/jquery.min.js" integrity="sha512-x"></script>',
			'<script src="https://cdn.jsdelivr.net/npm/chart.js"></script>',
			'<script src="https://evil.example/ajax/libs/KaTeX/0.16.9/katex.min.js"></script>',
			'<script src="https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.js.evil"></script>',
			'<script src="https://cdnjs.cloudflare.com.evil.example/ajax/libs/KaTeX/0.16.9/katex.min.js"></script>',
		]) assert.equal(rewriteCdnToLocal(html), html, html);
	});
});

describe("documento del widget", () => {
	const doc = documento('<script src="https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.js"></script><p>x</p>', tema, ORIGIN);
	it("lleva la CSP local y el codigo ya reescrito", () => {
		assert.ok(doc.includes(`content="${sandboxCsp(ORIGIN)}"`));
		assert.ok(doc.includes('<script src="/vendor/katex/katex.min.js"></script><p>x</p>'));
		assert.ok(!doc.includes("cdnjs"));
	});
	it("la CSP va antes que el codigo del tutor", () => {
		assert.ok(doc.indexOf("Content-Security-Policy") < doc.indexOf("/vendor/katex/katex.min.js"));
	});
});

describe("cabecera CORS de /vendor/", () => {
	it("las fuentes de KaTeX se cargan desde un iframe de origen opaco", () => {
		const res = proxy(new NextRequest(`${ORIGIN}/vendor/katex/fonts/KaTeX_Main-Regular.woff2`));
		assert.equal(res.headers.get("access-control-allow-origin"), "*");
		assert.equal(res.headers.get("x-middleware-next"), "1");
	});
});

describe("descripcion de la herramienta widget", () => {
	it("indica solo las rutas locales y ningun CDN", async () => {
		const { createWidgetTool } = await import("../src/agent/tools/widget.ts");
		const text = createWidgetTool().description;
		assert.ok(!/cdnjs|https?:\/\//i.test(text), "sin CDN ni URLs absolutas");
		for (const url of ["/vendor/katex/katex.min.js", "/vendor/katex/katex.min.css", "/vendor/chartjs/chart.umd.min.js"]) assert.ok(text.includes(url), url);
	});
});
