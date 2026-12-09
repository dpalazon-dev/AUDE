import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { after, afterEach, before, describe, it } from "node:test";

// H11: límites de cuerpo en streaming y regex acotada. Un cuerpo `chunked` no declara longitud, así que comprobar
// content-length no basta: se lee el flujo con tope y se cancela al pasarse. Los flujos son sintéticos y MIDEN cuánto se
// leyó antes de cortar; la regex catastrófica es la real, ejecutada por la herramienta grep de verdad.
const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "lh-limites-")));
const home = path.join(root, "home");
const study = path.join(home, "Study");
const claves = ["HOME", "USERPROFILE", "LH_AUTH_FILE", "LH_DATA_DIR"];
const prior = Object.fromEntries(claves.map((key) => [key, process.env[key]]));
Object.assign(process.env, { HOME: home, USERPROFILE: home, LH_AUTH_FILE: path.join(root, "private", "keys.json"), LH_DATA_DIR: path.join(root, "data") });
await fs.mkdir(path.join(root, "private"), { recursive: true });
await fs.writeFile(path.join(root, "private", "keys.json"), "{}\n");
await fs.mkdir(study, { recursive: true });

const { CuerpoDemasiadoGrande, leerCuerpoAcotado } = await import("../src/core/cuerpo-acotado.ts");
const { createWebTools } = await import("../src/agent/tools/web.ts");
const { createPdfReadTools } = await import("../src/agent/tools/pdf-read.ts");
const { ProcedenciaDeUrl } = await import("../src/agent/tools/url-provenance.ts");
const { safeFetchOverride } = await import("../src/agent/tools/safe-fetch.ts");
const { handleTranscribe, STT_MAX_PCM_BYTES } = await import("../src/server/stt.ts");
const { grepTool } = await import("../src/agent/tools/grep.ts");
const { REGEX_TIMEOUT_MS } = await import("../src/agent/tools/regex-acotada.ts");
const { setFileAccessPolicy, setConversationGrants } = await import("../src/agent/tools/file-access.ts");

const MB = 1024 * 1024;

/** Un flujo sin longitud declarada que ofrece `trozos` trozos de `tamano` bytes y cuenta cuántos se pidieron y si se canceló. */
function flujoChunked(trozos: number, tamano: number) {
	const estado = { pedidos: 0, cancelado: false };
	const body = new ReadableStream<Uint8Array>({
		pull(controlador) {
			if (estado.pedidos >= trozos) { controlador.close(); return; }
			estado.pedidos++;
			controlador.enqueue(new Uint8Array(tamano).fill(0x41));
		},
		cancel() { estado.cancelado = true; },
	});
	return { body, estado };
}

before(() => {
	setFileAccessPolicy(() => ({ restricted: true, folders: [study] }));
	setConversationGrants(() => []);
});
afterEach(() => { safeFetchOverride.current = undefined; });
after(async () => {
	setFileAccessPolicy(() => ({ restricted: false, folders: [] }));
	for (const [key, value] of Object.entries(prior)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
	await fs.rm(root, { recursive: true, force: true });
});

describe("leerCuerpoAcotado", () => {
	it("un cuerpo chunked que pasa del tope se corta: se cancela el flujo y no se lee más de tope + un trozo", async () => {
		const { body, estado } = flujoChunked(1000, MB);
		await assert.rejects(leerCuerpoAcotado({ body }, 3 * MB), CuerpoDemasiadoGrande);
		assert.equal(estado.cancelado, true, "el flujo se cancela (cierra la conexión)");
		assert.ok(estado.pedidos <= 5, `se pidieron ${estado.pedidos} trozos de 1000`);
	});

	it("un cuerpo dentro del tope se devuelve entero, en orden", async () => {
		const trozos = [new Uint8Array([1, 2]), new Uint8Array([3]), new Uint8Array([4, 5, 6])];
		const body = new ReadableStream<Uint8Array>({ start(c) { for (const t of trozos) c.enqueue(t); c.close(); } });
		assert.deepEqual([...await leerCuerpoAcotado({ body }, 6)], [1, 2, 3, 4, 5, 6], "justo en el tope vale");
	});

	it("sin cuerpo, vacío; y un byte por encima del tope falla", async () => {
		assert.equal((await leerCuerpoAcotado({ body: null }, 10)).length, 0);
		const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(11)); c.close(); } });
		await assert.rejects(leerCuerpoAcotado({ body }, 10), CuerpoDemasiadoGrande);
	});
});

describe("web_fetch: el cuerpo chunked se acota (5 MB) en vez de leerse entero", () => {
	const url = "https://paginas.example/enorme";
	const web = () => createWebTools(() => null, new ProcedenciaDeUrl([url]));
	const texto = (r: unknown) => String((r as { details?: unknown }).details ?? JSON.stringify(r));

	it("oversize sin content-length: se aborta y la herramienta dice que es demasiado grande", async () => {
		const { body, estado } = flujoChunked(10_000, MB);
		safeFetchOverride.current = async () => new Response(body, { headers: { "content-type": "text/html" } });
		const salida = texto(await web().web_fetch!.execute!("c", { url }));
		assert.match(salida, /Response too large/);
		assert.equal(estado.cancelado, true);
		assert.ok(estado.pedidos <= 7, `se leyeron ${estado.pedidos} MB antes de cortar`);
	});

	it("una página normal chunked, por debajo del tope, se lee igual que antes", async () => {
		const cuerpo = new TextEncoder().encode(`Una pagina de texto plano con contenido suficiente. ${"x".repeat(300)}`);
		const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(cuerpo.slice(0, 40)); c.enqueue(cuerpo.slice(40)); c.close(); } });
		safeFetchOverride.current = async () => new Response(body, { headers: { "content-type": "text/plain" } });
		assert.match(texto(await web().web_fetch!.execute!("c", { url })), /Una pagina de texto plano/);
	});
});

describe("web_fetch_pdf: el tope de 25 MB se aplica durante la descarga", () => {
	it("un PDF chunked enorme se corta sin llegar a pasar por arrayBuffer", async () => {
		const url = "https://paginas.example/enorme.pdf";
		const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lh-limites-pdf-"));
		try {
			const tools = createPdfReadTools(dir, new ProcedenciaDeUrl([url]));
			const { body, estado } = flujoChunked(100_000, MB);
			safeFetchOverride.current = async () => new Response(body, { headers: { "content-type": "application/pdf" } });
			const salida = String(((await tools.web_fetch_pdf!.execute!("c", { url })) as { details?: unknown }).details);
			assert.match(salida, /PDF too large \(over 25 MB\)/);
			assert.equal(estado.cancelado, true);
			assert.ok(estado.pedidos <= 27, `se leyeron ${estado.pedidos} MB antes de cortar`);
			assert.deepEqual(await fs.readdir(dir), [], "no se escribió nada");
		} finally {
			await fs.rm(dir, { recursive: true, force: true });
		}
	});
});

describe("dictado: la petición se lee con tope", () => {
	const peticion = (body: ReadableStream<Uint8Array>, cabeceras: Record<string, string> = {}) =>
		new Request("http://127.0.0.1/api/stt/transcribe", { method: "POST", body, headers: cabeceras, duplex: "half" } as RequestInit);
	const nunca = async () => { throw new Error("no debe transcribir"); };

	it("un cuerpo chunked de más de 10 minutos de audio da 400 y deja de leerse", async () => {
		const { body, estado } = flujoChunked(1000, MB);
		const respuesta = await handleTranscribe(peticion(body), nunca);
		assert.equal(respuesta.status, 400);
		assert.equal(estado.cancelado, true);
		assert.ok(estado.pedidos * MB <= STT_MAX_PCM_BYTES + 2 * MB, `se leyeron ${estado.pedidos} MB`);
	});

	it("una longitud declarada por encima del tope se rechaza sin leer el cuerpo", async () => {
		const { body, estado } = flujoChunked(10, MB);
		const respuesta = await handleTranscribe(peticion(body, { "content-length": String(STT_MAX_PCM_BYTES + 2) }), nunca);
		assert.equal(respuesta.status, 400);
		assert.ok(estado.pedidos <= 1, "solo el trozo que el propio flujo precarga al crearse, ninguno más");
	});

	it("un cuerpo válido chunked se transcribe", async () => {
		const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array([1, 0])); c.enqueue(new Uint8Array([2, 0])); c.close(); } });
		let recibido = 0;
		const respuesta = await handleTranscribe(peticion(body), async (pcm) => { recibido = pcm.length; return "hola"; });
		assert.equal(respuesta.status, 200);
		assert.equal(recibido, 4);
	});
});

describe("grep: la regex del modelo no puede bloquear el servidor", () => {
	const ejecutar = (input: Record<string, unknown>) => grepTool.execute!("c", input as never);
	const texto = (r: unknown) => ((r as { content: { text: string }[] }).content[0]!.text);

	it("(a+)+$ sobre una línea larga de aes termina por tiempo, con un error claro, y el hilo principal sigue vivo", async () => {
		await fs.writeFile(path.join(study, "trampa.txt"), `${"a".repeat(45)}b\n`);
		let tickMaximo = 0;
		let ultimo = Date.now();
		const reloj = setInterval(() => { const ahora = Date.now(); tickMaximo = Math.max(tickMaximo, ahora - ultimo); ultimo = ahora; }, 25);
		const inicio = Date.now();
		try {
			await assert.rejects(ejecutar({ pattern: "(a+)+$", path: study }), /took longer than .*stopped/);
		} finally { clearInterval(reloj); }
		const transcurrido = Date.now() - inicio;
		assert.ok(transcurrido < REGEX_TIMEOUT_MS + 3000, `tardó ${transcurrido} ms: debió cortar a los ${REGEX_TIMEOUT_MS} ms`);
		assert.ok(tickMaximo < 750, `el hilo principal estuvo parado ${tickMaximo} ms`);
	});

	it("con literal: true el mismo texto no es regex y busca normal", async () => {
		await fs.writeFile(path.join(study, "literal.txt"), "uno (a+)+$ dos\nsin nada\n");
		assert.match(texto(await ejecutar({ pattern: "(a+)+$", path: path.join(study, "literal.txt"), literal: true })), /literal\.txt:1: uno \(a\+\)\+\$ dos/);
	});

	it("una regex normal da el mismo resultado de siempre: líneas, contexto, ignoreCase y límite", async () => {
		await fs.writeFile(path.join(study, "notas.md"), "alfa 12\nbeta\nGAMMA 345\ndelta\nalfa 9\n");
		const salida = texto(await ejecutar({ pattern: "alfa \\d+", path: path.join(study, "notas.md") }));
		assert.equal(salida, "notas.md:1: alfa 12\nnotas.md:5: alfa 9");
		assert.equal(texto(await ejecutar({ pattern: "gamma \\d+", path: path.join(study, "notas.md"), ignoreCase: true, context: 1 })), "notas.md-2- beta\nnotas.md:3: GAMMA 345\nnotas.md-4- delta");
		assert.match(texto(await ejecutar({ pattern: "alfa", path: path.join(study, "notas.md"), limit: 1 })), /1 matches limit reached/);
		assert.equal(texto(await ejecutar({ pattern: "no-existe-\\d", path: path.join(study, "notas.md") })), "No matches found");
	});

	it("una regex mal formada sigue fallando al instante, sin abrir hilo", async () => {
		await assert.rejects(ejecutar({ pattern: "(sin cerrar", path: study }), /Invalid regular expression/);
	});

	it("tras un tiempo agotado, la siguiente búsqueda funciona (no queda hilo colgado)", async () => {
		await fs.rm(path.join(study, "trampa.txt"), { force: true });
		assert.match(texto(await ejecutar({ pattern: "notas|alfa", path: path.join(study, "notas.md") })), /alfa/);
	});
});
