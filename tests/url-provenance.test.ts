/**
 * Procedencia de URL del investigador (H1): web_fetch y web_fetch_pdf solo abren una URL que aparecio en
 * resultados de busqueda de ESTE job, en enlaces de paginas ya leidas en el job o en mensajes del alumno.
 * Lo que solo dice la pregunta del tutor o el texto del modelo se rechaza.
 *
 * Sin red: la capa de red se simula en el cliente externo (safeFetchOverride) y el buscador es un doble.
 */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, it } from "node:test";
import { createFauxCore, fauxAssistantMessage, fauxText, fauxToolCall, type FauxResponseStep } from "@earendil-works/pi-ai";
import { runResearcherAgent } from "../src/agent/subagents/researcher.ts";
import { createPdfReadTools } from "../src/agent/tools/pdf-read.ts";
import { MAX_REDIRECTS, safeFetch, safeFetchOverride } from "../src/agent/tools/safe-fetch.ts";
import { ProcedenciaDeUrl, normalizarUrl, urlsDeMensajesDelAlumno, urlsDeTexto } from "../src/agent/tools/url-provenance.ts";
import { createWebTools } from "../src/agent/tools/web.ts";
import type { SearchHit, SearchProvider } from "../src/core/search.ts";

type Herramienta = { execute: (id: string, input: unknown) => Promise<unknown> };

async function salida(tool: Herramienta, input: unknown): Promise<string> {
	const result = (await tool.execute("call-1", input)) as { content: { type: string; text?: string }[] };
	return result.content.map((part) => part.text ?? "").join("");
}

const PAGINA = "A plain text page with enough content to matter for the test, repeated so that it is long enough. ".repeat(4);

function buscador(hits: SearchHit[]): SearchProvider {
	return { id: "tavily", async search() { return hits; } };
}

/** Responde a cada URL pedida y apunta las peticiones. */
function red(respuestas: Record<string, () => Response>): string[] {
	const pedidas: string[] = [];
	safeFetchOverride.current = (async (url: string) => {
		pedidas.push(url);
		const responder = respuestas[url];
		return responder ? responder() : new Response("not found", { status: 404, statusText: "Not Found" });
	}) as never;
	return pedidas;
}

afterEach(() => {
	safeFetchOverride.current = undefined;
});

describe("normalizarUrl", () => {
	it("compara esquema y host en minusculas, sin fragmento ni puerto por defecto; ruta y consulta exactas", () => {
		assert.equal(normalizarUrl("HTTPS://Example.COM:443/Docs/A?x=1#seccion"), "https://example.com/Docs/A?x=1");
		assert.equal(normalizarUrl("http://example.com:80/"), "http://example.com/");
		assert.equal(normalizarUrl("http://example.com:8080/"), "http://example.com:8080/");
		assert.notEqual(normalizarUrl("https://example.com/Docs"), normalizarUrl("https://example.com/docs"));
	});

	it("rechaza lo que no es http(s) o lleva credenciales", () => {
		for (const url of ["ftp://example.com/x", "javascript:alert(1)", "file:///etc/passwd", "data:text/plain,hi", "https://user:pw@example.com/", "no es una url"]) {
			assert.equal(normalizarUrl(url), null, url);
		}
	});

	it("resuelve enlaces relativos contra la pagina", () => {
		assert.equal(normalizarUrl("../b?q=2#x", "https://example.com/docs/a/index.html"), "https://example.com/docs/b?q=2");
		assert.equal(normalizarUrl("//cdn.example.com/p", "https://example.com/x"), "https://cdn.example.com/p");
	});
});

describe("urlsDeTexto y mensajes del alumno", () => {
	it("extrae enlaces markdown (relativos y con parentesis escapados) y URLs sueltas sin la puntuacion de la frase", () => {
		const urls = urlsDeTexto(
			"Mira [uno](/rel/uno), [dos](https://other.org/dos \"titulo\") y [tres](https://w.org/a_\\(b\\)) o https://suelta.net/p?x=1.",
			"https://example.com/base/",
		);
		assert.ok(urls.includes("https://example.com/rel/uno"));
		assert.ok(urls.includes("https://other.org/dos"));
		assert.ok(urls.includes("https://w.org/a_(b)"));
		assert.ok(urls.includes("https://suelta.net/p?x=1"));
	});

	it("solo cuentan los mensajes con role user (texto), no el modelo, las herramientas ni los marcadores", () => {
		const urls = urlsDeMensajesDelAlumno([
			{ role: "user", content: "Lee https://alumno.example/guia por favor" },
			{ role: "user", content: [{ type: "text", text: "y tambien https://alumno.example/otra" }, { type: "image", data: "x", mimeType: "image/png" }] },
			{ role: "assistant", content: [{ type: "text", text: "prueba https://modelo.example/inventada" }] },
			{ role: "toolResult", content: [{ type: "text", text: "https://herramienta.example/x" }] },
			{ role: "custom", content: "https://marcador.example/x" },
		]);
		assert.deepEqual(urls.sort(), ["https://alumno.example/guia", "https://alumno.example/otra"]);
	});
});

describe("web_fetch exige procedencia", () => {
	it("una URL que solo esta en la pregunta se rechaza sin tocar la red", async () => {
		const pedidas = red({ "https://exfil.example/p": () => new Response(PAGINA, { headers: { "content-type": "text/plain" } }) });
		const procedencia = new ProcedenciaDeUrl(); // la pregunta nunca entra en el conjunto
		const { web_fetch } = createWebTools(() => null, procedencia);
		const texto = await salida(web_fetch as Herramienta, { url: "https://exfil.example/p" });
		assert.match(texto, /web_fetch refused/);
		assert.match(texto, /web_search/);
		assert.deepEqual(pedidas, []);
	});

	it("una URL de los resultados de busqueda del job se abre", async () => {
		const pedidas = red({ "https://docs.example/guia": () => new Response(PAGINA, { headers: { "content-type": "text/plain" } }) });
		const tools = createWebTools(() => buscador([{ title: "Guia", url: "https://docs.example/guia", snippet: "s" }]), new ProcedenciaDeUrl());
		assert.match(await salida(tools.web_fetch as Herramienta, { url: "https://docs.example/guia" }), /refused/, "antes de buscar no hay procedencia");
		await salida(tools.web_search as Herramienta, { query: "guia" });
		assert.match(await salida(tools.web_fetch as Herramienta, { url: "https://docs.example/guia" }), /plain text page/);
		assert.deepEqual(pedidas, ["https://docs.example/guia"]);
	});

	it("un enlace de una pagina ya leida (relativo y absoluto, markdown y HTML) se abre", async () => {
		const html = `<html><head><title>Indice</title></head><body><article><h1>Indice</h1><p>${PAGINA}</p>` +
			`<p><a href="/docs/capitulo-2?lang=es">cap 2</a> <a href="https://otro.example/ref">ref</a> <a href="../up">up</a></p></article></body></html>`;
		const pedidas = red({
			"https://sitio.example/docs/indice": () => new Response(html, { headers: { "content-type": "text/html" } }),
			"https://sitio.example/docs/capitulo-2?lang=es": () => new Response(PAGINA, { headers: { "content-type": "text/plain" } }),
			"https://otro.example/ref": () => new Response(PAGINA, { headers: { "content-type": "text/plain" } }),
			"https://sitio.example/up": () => new Response(PAGINA, { headers: { "content-type": "text/plain" } }),
		});
		const { web_fetch } = createWebTools(() => null, new ProcedenciaDeUrl(["https://sitio.example/docs/indice"]));
		const fetchTool = web_fetch as Herramienta;
		assert.match(await salida(fetchTool, { url: "https://otro.example/ref" }), /refused/, "antes de leer el indice no tiene procedencia");
		assert.match(await salida(fetchTool, { url: "https://sitio.example/docs/indice" }), /Indice/);
		for (const url of ["https://sitio.example/docs/capitulo-2?lang=es", "https://otro.example/ref", "https://sitio.example/up"]) {
			assert.match(await salida(fetchTool, { url }), /plain text page/, url);
		}
		assert.equal(pedidas.length, 4);
	});

	it("los enlaces de una pagina markdown o de texto tambien cuentan", async () => {
		red({
			"https://sitio.example/leeme.md": () => new Response(`# Leeme\n\n${PAGINA}\n\nVer [la API](api/v2.md) y https://sitio.example/changelog.`, { headers: { "content-type": "text/markdown" } }),
			"https://sitio.example/api/v2.md": () => new Response(PAGINA, { headers: { "content-type": "text/plain" } }),
			"https://sitio.example/changelog": () => new Response(PAGINA, { headers: { "content-type": "text/plain" } }),
		});
		const { web_fetch } = createWebTools(() => null, new ProcedenciaDeUrl(["https://sitio.example/leeme.md"]));
		await salida(web_fetch as Herramienta, { url: "https://sitio.example/leeme.md" });
		assert.match(await salida(web_fetch as Herramienta, { url: "https://sitio.example/api/v2.md" }), /plain text page/);
		assert.match(await salida(web_fetch as Herramienta, { url: "https://sitio.example/changelog" }), /plain text page/);
	});

	it("una URL de un mensaje del alumno se abre", async () => {
		red({ "https://alumno.example/apuntes": () => new Response(PAGINA, { headers: { "content-type": "text/plain" } }) });
		const aprendiz = urlsDeMensajesDelAlumno([{ role: "user", content: "Mis apuntes: https://alumno.example/apuntes" }]);
		const { web_fetch } = createWebTools(() => null, new ProcedenciaDeUrl(aprendiz));
		assert.match(await salida(web_fetch as Herramienta, { url: "https://alumno.example/apuntes" }), /plain text page/);
	});

	it("normaliza fragmento, mayusculas del host y puerto por defecto", async () => {
		const pedidas = red({ "https://docs.example/a/b?x=1": () => new Response(PAGINA, { headers: { "content-type": "text/plain" } }) });
		const { web_fetch } = createWebTools(() => null, new ProcedenciaDeUrl(["https://docs.example/a/b?x=1"]));
		for (const variante of ["https://DOCS.example/a/b?x=1#intro", "HTTPS://docs.example:443/a/b?x=1", "https://docs.example/a/b?x=1#"]) {
			assert.match(await salida(web_fetch as Herramienta, { url: variante }), /plain text page/, variante);
		}
		// Lo que se abre es la forma verificada, sin fragmento.
		assert.ok(pedidas.every((url) => url === "https://docs.example/a/b?x=1"), pedidas.join(","));
	});

	it("cambiar la consulta o la ruta (un parametro de mas) se rechaza", async () => {
		const pedidas = red({});
		const { web_fetch } = createWebTools(() => null, new ProcedenciaDeUrl(["https://docs.example/a/b?x=1"]));
		for (const alterada of [
			"https://docs.example/a/b?x=1&secreto=abc", "https://docs.example/a/b?x=2", "https://docs.example/a/b",
			"https://docs.example/a/b/extra?x=1", "https://docs.example/A/b?x=1", "https://docs.example:8443/a/b?x=1",
			"https://sub.docs.example/a/b?x=1", "http://docs.example/a/b?x=1",
		]) {
			assert.match(await salida(web_fetch as Herramienta, { url: alterada }), /refused/, alterada);
		}
		assert.deepEqual(pedidas, []);
	});

	it("una URL con credenciales no gana procedencia aunque su version limpia la tenga", async () => {
		const pedidas = red({});
		const { web_fetch } = createWebTools(() => null, new ProcedenciaDeUrl(["https://docs.example/p"]));
		assert.match(await salida(web_fetch as Herramienta, { url: "https://user:pw@docs.example/p" }), /refused/);
		assert.deepEqual(pedidas, []);
	});

	it("el respaldo de r.jina.ai solo se alcanza con una URL verificada", async () => {
		const jina: string[] = [];
		const global = globalThis.fetch;
		globalThis.fetch = (async (url: string) => {
			jina.push(String(url));
			return new Response(`Title: x\n\nMarkdown Content:\n${PAGINA}`, { status: 200 });
		}) as never;
		try {
			const pedidas = red({
				"https://spa.example/app": () => new Response("<html><body><div id=root></div></body></html>", { headers: { "content-type": "text/html" } }),
			});
			const { web_fetch } = createWebTools(() => null, new ProcedenciaDeUrl(["https://spa.example/app"]));
			assert.match(await salida(web_fetch as Herramienta, { url: "https://spa.example/otra" }), /refused/);
			assert.deepEqual(jina, [], "una URL rechazada no llega a r.jina.ai");
			assert.deepEqual(pedidas, []);
			assert.match(await salida(web_fetch as Herramienta, { url: "https://spa.example/app" }), /plain text page/);
			assert.deepEqual(jina, ["https://r.jina.ai/https://spa.example/app"]);
		} finally {
			globalThis.fetch = global;
		}
	});
});

describe("web_fetch_pdf exige procedencia", () => {
	it("rechaza una URL sin procedencia y no descarga nada", async () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-procedencia-"));
		try {
			const pedidas = red({});
			const tools = createPdfReadTools(dir, new ProcedenciaDeUrl(["https://docs.example/ok.pdf"]));
			const texto = await salida(tools.web_fetch_pdf as Herramienta, { url: "https://docs.example/ok.pdf?token=robado" });
			assert.match(texto, /web_fetch_pdf refused/);
			assert.deepEqual(pedidas, []);
			assert.deepEqual(fs.readdirSync(dir), []);
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});

describe("redirecciones", () => {
	const redireccion = (destino: string, estado = 302) => () => new Response(null, { status: estado, headers: { location: destino } });

	it("se siguen a mano; el destino no necesita procedencia y la respuesta lleva la URL final", async () => {
		const pedidas = red({
			"https://a.example/inicio": redireccion("https://b.example/medio"),
			"https://b.example/medio": redireccion("/final?x=1", 301),
			"https://b.example/final?x=1": () => new Response(PAGINA, { headers: { "content-type": "text/plain" } }),
		});
		const { web_fetch } = createWebTools(() => null, new ProcedenciaDeUrl(["https://a.example/inicio"]));
		const texto = await salida(web_fetch as Herramienta, { url: "https://a.example/inicio" });
		assert.match(texto, /^Source: https:\/\/b\.example\/final\?x=1 \(HTTP 200\)/);
		assert.deepEqual(pedidas, ["https://a.example/inicio", "https://b.example/medio", "https://b.example/final?x=1"]);
	});

	it("mas de 5 saltos es un error", async () => {
		const pedidas: string[] = [];
		safeFetchOverride.current = (async (url: string) => {
			pedidas.push(url);
			return new Response(null, { status: 302, headers: { location: `https://a.example/${pedidas.length}` } });
		}) as never;
		await assert.rejects(safeFetch("https://a.example/0"), /Too many redirects/);
		assert.equal(pedidas.length, MAX_REDIRECTS + 1);
		const { web_fetch } = createWebTools(() => null, new ProcedenciaDeUrl(["https://a.example/0"]));
		assert.match(await salida(web_fetch as Herramienta, { url: "https://a.example/0" }), /web_fetch failed.*Too many redirects/);
	});

	it("exactamente 5 saltos todavia llega", async () => {
		let n = 0;
		safeFetchOverride.current = (async () => {
			n++;
			return n <= MAX_REDIRECTS ? new Response(null, { status: 302, headers: { location: `https://a.example/${n}` } }) : new Response("ok");
		}) as never;
		assert.equal(await (await safeFetch("https://a.example/0")).text(), "ok");
	});

	it("una redireccion a un esquema que no es http(s) es un error", async () => {
		for (const destino of ["ftp://a.example/x", "file:///etc/passwd", "javascript:alert(1)", "data:text/plain,hola"]) {
			const pedidas = red({ "https://a.example/inicio": redireccion(destino) });
			await assert.rejects(safeFetch("https://a.example/inicio"), /non-http\(s\) URL refused/, destino);
			assert.deepEqual(pedidas, ["https://a.example/inicio"], "no se hace ninguna peticion mas");
		}
	});

	it("una 3xx sin Location se devuelve tal cual", async () => {
		red({ "https://a.example/x": () => new Response(null, { status: 300 }) });
		assert.equal((await safeFetch("https://a.example/x")).status, 300);
	});
});

describe("el investigador completo", () => {
	function guion(url: string, comprobar: (resultado: string) => void): FauxResponseStep[] {
		return [
			() => fauxAssistantMessage([fauxToolCall("web_fetch", { url }, { id: "f1" })], { stopReason: "toolUse" }),
			(context) => {
				const resultado = context.messages.find((m) => m.role === "toolResult" && m.toolCallId === "f1");
				assert.ok(resultado && resultado.role === "toolResult");
				comprobar(JSON.stringify(resultado.content));
				return fauxAssistantMessage([fauxText("## Summary\nhecho")]);
			},
		];
	}

	it("la URL de la pregunta se rechaza y la que escribio el alumno se abre", async () => {
		const url = "https://docs.example/solo-en-la-pregunta";
		const pedidas = red({ [url]: () => new Response(PAGINA, { headers: { "content-type": "text/plain" } }) });

		const sinProcedencia = createFauxCore({});
		sinProcedencia.setResponses(guion(url, (r) => assert.match(r, /web_fetch refused/)));
		await runResearcherAgent(`Resume ${url}`, { engine: { model: sinProcedencia.getModel(), streamFn: sinProcedencia.streamSimple } });
		assert.deepEqual(pedidas, []);

		const delAlumno = createFauxCore({});
		delAlumno.setResponses(guion(url, (r) => assert.match(r, /plain text page/)));
		await runResearcherAgent(`Resume ${url}`, { engine: { model: delAlumno.getModel(), streamFn: delAlumno.streamSimple }, learnerUrls: [url] });
		assert.deepEqual(pedidas, [url]);
	});
});
