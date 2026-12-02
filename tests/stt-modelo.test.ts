import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { DICTADO_MODELO, DICTADO_TEMA, type ModeloDictado } from "../src/core/dictado-modelo.ts";
import { carpetaDictado, createDictadoService, handleModelo, modeloGestionado } from "../src/server/stt-modelo.ts";

/**
 * La descarga del modelo de dictado. Se simula solo la red externa (Hugging Face): `fetch` sirve un fichero pequeño con la misma
 * forma que el real (200 o 206 con Range, longitud y SHA-256), y el servicio hace el resto de verdad sobre una carpeta temporal.
 */
const contenido = randomBytes(200_000);
const modelo: ModeloDictado = {
	version: "prueba", file: "modelo.bin", url: "https://huggingface.test/modelo.bin",
	sha256: createHash("sha256").update(contenido).digest("hex"), size: contenido.length,
};

interface Servidor {
	/** Cuerpo que se sirve; por defecto, el modelo. */
	cuerpo?: Buffer;
	/** El servidor ignora Range y responde 200 con el fichero entero. */
	ignorarRango?: boolean;
	/** Tras estos bytes el cuerpo se queda esperando hasta `soltar()` o hasta que se aborte. */
	parar?: number;
	/** Responde con este estado HTTP en vez de servir nada. */
	estado?: number;
	/** `fetch` falla con este error de red. */
	fallo?: Error;
}

function preparar(t: TestContext, servidor: Servidor = {}) {
	const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "stt-modelo-"));
	t.after(() => fs.rmSync(raiz, { recursive: true, force: true }));
	const carpeta = path.join(raiz, "dictado", modelo.version);
	const llamadas: { url: string; range: string | null }[] = [];
	let soltar!: () => void;
	const puerta = new Promise<void>((r) => { soltar = r; });
	t.mock.method(globalThis, "fetch", (async (url: string, init?: RequestInit) => {
		const range = new Headers(init?.headers).get("range");
		llamadas.push({ url: String(url), range });
		if (servidor.fallo) throw servidor.fallo;
		if (servidor.estado) return new Response("no", { status: servidor.estado });
		const total = servidor.cuerpo ?? contenido;
		const desde = !servidor.ignorarRango && range ? Number(/bytes=(\d+)-/.exec(range)![1]) : 0;
		const resto = total.subarray(desde);
		const signal = init?.signal;
		let enviados = 0;
		const body = new ReadableStream<Uint8Array>({
			async pull(c) {
				if (servidor.parar !== undefined && desde + enviados >= servidor.parar) {
					await Promise.race([puerta, new Promise<void>((r) => signal?.addEventListener("abort", () => r(), { once: true }))]);
					if (signal?.aborted) return c.error(new DOMException("aborted", "AbortError"));
				}
				if (enviados >= resto.length) return c.close();
				const trozo = resto.subarray(enviados, enviados + 20_000);
				enviados += trozo.length;
				c.enqueue(trozo);
			},
		});
		const cabeceras: Record<string, string> = { "content-length": String(resto.length) };
		if (desde > 0) cabeceras["content-range"] = `bytes ${desde}-${total.length - 1}/${total.length}`;
		return new Response(body, { status: desde > 0 ? 206 : 200, headers: cabeceras });
	}) as typeof fetch);
	const avisos: string[] = [];
	const servicio = createDictadoService({ carpeta, modelo }, { avisar: (tema) => avisos.push(tema) });
	return {
		carpeta, llamadas, avisos, servicio,
		destino: path.join(carpeta, modelo.file), parcial: path.join(carpeta, `${modelo.file}.part`),
		soltar: () => soltar(),
	};
}

const esperar = async (condicion: () => boolean, ms = 8000) => {
	const fin = Date.now() + ms;
	while (!condicion()) {
		if (Date.now() > fin) throw new Error("la condición no llegó");
		await new Promise((r) => setTimeout(r, 15));
	}
};

test("la URL del modelo fija una revisión de Hugging Face, no `main`, y la huella es la del fichero", () => {
	assert.match(DICTADO_MODELO.url, /^https:\/\/huggingface\.co\/ggml-org\/parakeet-GGUF\/resolve\/[0-9a-f]{40}\//);
	assert.doesNotMatch(DICTADO_MODELO.url, /\/resolve\/main\//);
	assert.match(DICTADO_MODELO.sha256, /^[0-9a-f]{64}$/);
});

test("el modelo vive en %LOCALAPPDATA%\\Aude\\dictado\\<versión>, fuera de los datos del usuario", () => {
	const esperado = process.platform === "win32"
		? path.join("C:\\Datos\\Local", "Aude", "dictado", DICTADO_MODELO.version)
		: path.join("/home/ana", ".local", "share", "Aude", "dictado", DICTADO_MODELO.version);
	assert.equal(carpetaDictado({ LOCALAPPDATA: "C:\\Datos\\Local" }, "/home/ana"), esperado);
});

test("si solo existe la carpeta del nombre anterior se sigue usando; con la nueva, manda la nueva", (t) => {
	const local = fs.mkdtempSync(path.join(os.tmpdir(), "aude-dictado-"));
	t.after(() => fs.rmSync(local, { recursive: true, force: true }));
	const env = process.platform === "win32" ? { LOCALAPPDATA: local } : {};
	const home = local;
	const raiz = (nombre: string) => process.platform === "win32" ? path.join(local, nombre) : path.join(local, ".local", "share", nombre);
	const resolver = () => carpetaDictado(env, home);
	assert.equal(resolver(), path.join(raiz("Aude"), "dictado", DICTADO_MODELO.version), "sin nada, la nueva");
	fs.mkdirSync(path.join(raiz("HarnessAcademico"), "dictado"), { recursive: true });
	assert.equal(resolver(), path.join(raiz("HarnessAcademico"), "dictado", DICTADO_MODELO.version), "solo la antigua");
	fs.mkdirSync(path.join(raiz("Aude"), "dictado"), { recursive: true });
	assert.equal(resolver(), path.join(raiz("Aude"), "dictado", DICTADO_MODELO.version), "con la nueva, la nueva");
});

test("sin descargar está «falta»; preparar descarga, comprueba el SHA-256 y termina en «listo» sin dejar parcial", async (t) => {
	const f = preparar(t);
	assert.deepEqual(
		{ ...f.servicio.estado() },
		{ estado: "falta", fase: null, descargado: 0, total: modelo.size, porcentaje: null, mensaje: null },
	);
	const inicial = f.servicio.preparar();
	assert.equal(inicial.estado, "preparando");
	await esperar(() => f.servicio.estado().estado === "listo");
	assert.deepEqual(fs.readFileSync(f.destino), contenido);
	assert.equal(fs.existsSync(f.parcial), false);
	assert.equal(modeloGestionado(f.carpeta, modelo), f.destino);
	assert.ok(f.avisos.length >= 2 && f.avisos.every((a) => a === DICTADO_TEMA));
	assert.deepEqual(f.llamadas.map((l) => [l.url, l.range]), [[modelo.url, null]]);
});

test("mientras descarga informa de bytes y porcentaje, y una segunda petición no lanza otra descarga", async (t) => {
	const f = preparar(t, { parar: 100_000 });
	f.servicio.preparar();
	await esperar(() => f.servicio.estado().descargado >= 100_000);
	const e = f.servicio.estado();
	assert.equal(e.estado, "preparando");
	assert.equal(e.fase, "Descargando el modelo de voz");
	assert.equal(e.porcentaje, Math.floor((e.descargado / modelo.size) * 100));
	assert.ok(e.porcentaje! >= 50 && e.porcentaje! < 100);
	assert.equal(f.servicio.preparar().estado, "preparando");
	assert.equal(f.llamadas.length, 1, "idempotente: una sola descarga");
	f.soltar();
	await esperar(() => f.servicio.estado().estado === "listo");
	f.servicio.preparar();
	assert.equal(f.llamadas.length, 1, "con el modelo listo no se vuelve a pedir nada");
});

test("cancelar deja «falta» (no error) con lo descargado, y al reintentar se retoma con Range, sin empezar de cero", async (t) => {
	const f = preparar(t, { parar: 100_000 });
	f.servicio.preparar();
	await esperar(() => f.servicio.estado().descargado >= 100_000);
	f.servicio.cancelar();
	await esperar(() => f.servicio.estado().estado !== "preparando");
	const tras = f.servicio.estado();
	assert.equal(tras.estado, "falta");
	assert.equal(tras.mensaje, null);
	const parcial = fs.statSync(f.parcial).size;
	assert.ok(parcial >= 100_000 && parcial < modelo.size, "el parcial se conserva");
	assert.equal(tras.descargado, parcial);

	f.soltar(); // la red ya no se corta
	f.servicio.preparar();
	await esperar(() => f.servicio.estado().estado === "listo");
	assert.equal(f.llamadas[1]!.range, `bytes=${parcial}-`);
	assert.deepEqual(fs.readFileSync(f.destino), contenido, "el fichero retomado es idéntico");
});

test("un servidor que ignora Range y devuelve el fichero entero no corrompe el resultado", async (t) => {
	const f = preparar(t, { ignorarRango: true });
	fs.mkdirSync(f.carpeta, { recursive: true });
	fs.writeFileSync(f.parcial, contenido.subarray(0, 50_000));
	f.servicio.preparar();
	await esperar(() => f.servicio.estado().estado === "listo");
	assert.equal(f.llamadas[0]!.range, "bytes=50000-");
	assert.deepEqual(fs.readFileSync(f.destino), contenido);
});

test("un fichero con otra huella se descarta: error claro, sin parcial ni modelo, y se puede reintentar", async (t) => {
	const equivocado = randomBytes(contenido.length);
	const f = preparar(t, { cuerpo: equivocado });
	f.servicio.preparar();
	await esperar(() => f.servicio.estado().estado === "error");
	assert.match(f.servicio.estado().mensaje!, /no es el modelo esperado y se ha descartado/);
	assert.equal(fs.existsSync(f.parcial), false);
	assert.equal(fs.existsSync(f.destino), false);
	assert.equal(f.servicio.estado().estado, "error");
	// Reintentar sin error de red: vuelve a pedirlo.
	f.servicio.preparar();
	assert.equal(f.servicio.estado().estado, "preparando");
	await esperar(() => f.servicio.estado().estado === "error");
	assert.equal(f.llamadas.length, 2);
});

test("si el servidor anuncia otro tamaño, se corta antes de escribir nada", async (t) => {
	const f = preparar(t, { cuerpo: Buffer.concat([contenido, Buffer.from("extra")]) });
	f.servicio.preparar();
	await esperar(() => f.servicio.estado().estado === "error");
	assert.match(f.servicio.estado().mensaje!, /tamaño del modelo en el servidor no es el esperado/);
	assert.equal(fs.existsSync(f.parcial), false);
});

test("sin red el error lo dice en cristiano, y al volver la red el reintento funciona", async (t) => {
	const servidor: Servidor = { fallo: Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } }) };
	const f = preparar(t, servidor);
	f.servicio.preparar();
	await esperar(() => f.servicio.estado().estado === "error");
	assert.match(f.servicio.estado().mensaje!, /sin conexión con Hugging Face/);
	servidor.fallo = undefined;
	f.servicio.preparar();
	await esperar(() => f.servicio.estado().estado === "listo");
	assert.deepEqual(fs.readFileSync(f.destino), contenido);
	assert.equal(f.servicio.estado().mensaje, null);
});

test("una respuesta HTTP de error se cuenta con su código", async (t) => {
	const f = preparar(t, { estado: 503 });
	f.servicio.preparar();
	await esperar(() => f.servicio.estado().estado === "error");
	assert.match(f.servicio.estado().mensaje!, /respondió 503/);
});

test("un fichero ajeno con el nombre del modelo (otro tamaño) no cuenta como listo y se sustituye", async (t) => {
	const f = preparar(t);
	fs.mkdirSync(f.carpeta, { recursive: true });
	fs.writeFileSync(f.destino, "basura");
	assert.equal(f.servicio.estado().estado, "falta");
	f.servicio.preparar();
	await esperar(() => f.servicio.estado().estado === "listo");
	assert.deepEqual(fs.readFileSync(f.destino), contenido);
});

test("la ruta rechaza operaciones desconocidas y cuerpos que no son JSON", async () => {
	const post = (body: string) => new Request("http://127.0.0.1/api/stt/model", { method: "POST", body });
	assert.equal((await handleModelo(post("{}"))).status, 400);
	assert.equal((await handleModelo(post("no es json"))).status, 400);
	const res = await handleModelo(new Request("http://127.0.0.1/api/stt/model"));
	assert.equal(res.status, 200);
	assert.equal(typeof ((await res.json()) as { estado: unknown }).estado, "string");
});
