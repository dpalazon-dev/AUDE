import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { proxy } from "../proxy.ts";

const origin = "http://127.0.0.1:12345";
const secret = "b".repeat(64);
const CORS = "access-control-allow-origin";

function conEntorno<T>(env: Record<string, string | undefined>, run: () => T): T {
	const previo = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
	for (const [key, value] of Object.entries(env)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
	try { return run(); }
	finally { for (const [key, value] of Object.entries(previo)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } }
}

const escritorio = { LH_DESKTOP_SERVER: "1", LH_DESKTOP_API_SECRET: secret };
const navegador = { LH_DESKTOP_SERVER: undefined, LH_DESKTOP_API_SECRET: undefined };

test("/vendor/: GET y HEAD de una ruta literal reciben CORS, sin cabecera de escritorio", () => {
	conEntorno(escritorio, () => {
		for (const method of ["GET", "HEAD"]) {
			const response = proxy(new NextRequest(`${origin}/vendor/katex/fonts/KaTeX_Main-Regular.woff2`, { method }));
			assert.equal(response.headers.get(CORS), "*", method);
			assert.equal(response.headers.get("x-middleware-next"), "1", method);
		}
	});
});

test("/vendor/: escrituras y OPTIONS no reciben CORS y se juzgan como cualquier peticion (403 en escritorio)", () => {
	conEntorno(escritorio, () => {
		for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) {
			const response = proxy(new NextRequest(`${origin}/vendor/katex/katex.min.js`, { method }));
			assert.equal(response.headers.get(CORS), null, method);
			assert.equal(response.status, 403, method);
		}
	});
	conEntorno(navegador, () => {
		const response = proxy(new NextRequest(`${origin}/vendor/katex/katex.min.js`, { method: "POST" }));
		assert.equal(response.headers.get(CORS), null);
	});
});

test("/vendor/: rutas con % o con escapes no reciben CORS", () => {
	conEntorno(escritorio, () => {
		for (const pathname of ["/vendor/katex/a%2Fb.css", "/vendor/katex/%252e"]) {
			const response = proxy(new NextRequest(`${origin}${pathname}`, { method: "GET" }));
			assert.equal(response.headers.get(CORS), null, pathname);
			assert.equal(response.status, 403, pathname);
		}
	});
});

test("/api no recibe CORS nunca, ni con la cabecera de escritorio", () => {
	conEntorno(escritorio, () => {
		const response = proxy(new NextRequest(`${origin}/api/settings`, { method: "GET", headers: { "x-learnharness-desktop": secret } }));
		assert.equal(response.headers.get(CORS), null);
		assert.equal(response.headers.get("x-middleware-next"), "1");
	});
});
