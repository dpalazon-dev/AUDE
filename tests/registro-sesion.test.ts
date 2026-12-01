/** Registro local de sesión: carcasa (electron/registro.cjs) y servidor
 * (src/server/registro.ts). Carpetas temporales reales; nunca los datos de David. */
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import {
	_canalDePrueba,
	crearObservadorServidor,
	envolverConsola,
	registrar,
	registrarErrorPeticion,
	PREFIJO_CANAL,
} from "../src/server/registro.ts";
import type { ServerEvent } from "../src/core/events.ts";
import type { JobRecord } from "../src/core/contracts.ts";

const require = createRequire(import.meta.url);
const R = require("../electron/registro.cjs");

let raiz: string;
before(() => { raiz = mkdtempSync(path.join(tmpdir(), "registro-")); });
after(() => rmSync(raiz, { recursive: true, force: true }));

const leer = (archivo: string) => readFileSync(archivo, "utf8").trim().split("\n").map((l) => JSON.parse(l));

describe("interruptor", () => {
	it("desarrollo: activo por defecto; HA_REGISTRO=0 o rutas.json registro:false lo apagan", () => {
		const archivo = path.join(raiz, "rutas-interruptor.json");
		assert.ok(R.registroActivo({ env: {}, archivoRutas: archivo }) === true, "sin configuración, en desarrollo, activo");
		assert.ok(R.registroActivo({ env: { HA_REGISTRO: "0" }, archivoRutas: archivo }) === false, "HA_REGISTRO=0 lo apaga");
		writeFileSync(archivo, JSON.stringify({ registro: false }));
		assert.ok(R.registroActivo({ env: {}, archivoRutas: archivo }) === false, "rutas.json registro:false lo apaga");
		assert.ok(R.registroActivo({ env: { HA_REGISTRO: "1" }, archivoRutas: archivo }) === true, "la variable manda sobre rutas.json");
	});

	it("app instalada: apagado por defecto; HA_REGISTRO=1 o rutas.json registro:true lo encienden", () => {
		const archivo = path.join(raiz, "rutas-instalada.json");
		const instalada = (env: Record<string, string>) => R.registroActivo({ env, archivoRutas: archivo, empaquetada: true });
		assert.ok(instalada({}) === false, "sin rutas.json, instalada, apagado");
		writeFileSync(archivo, JSON.stringify({ otra: 1 }));
		assert.ok(instalada({}) === false, "rutas.json sin la clave, apagado");
		assert.ok(instalada({ HA_REGISTRO: "1" }) === true, "HA_REGISTRO=1 lo enciende");
		writeFileSync(archivo, JSON.stringify({ registro: true }));
		assert.ok(instalada({}) === true, "rutas.json registro:true lo enciende");
		assert.ok(instalada({ HA_REGISTRO: "0" }) === false, "HA_REGISTRO=0 manda sobre rutas.json");
		writeFileSync(archivo, "{ no es json");
		assert.ok(instalada({}) === false, "rutas.json ilegible, apagado");
	});
});

describe("redacción", () => {
	const r = R.crearRedactor({
		rutas: { "~": "C:\\Users\\david", "<datos>": "C:\\Users\\david\\OneDrive\\Estudio\\datos" },
		secretos: ["David Palazón"],
	});
	it("sustituye rutas personales en todas sus formas, la más larga primero", () => {
		assert.equal(r.texto("abre C:\\Users\\david\\OneDrive\\Estudio\\datos\\chats\\x.json"), "abre <datos>\\chats\\x.json");
		assert.equal(r.texto("at c:/users/david/proyecto/a.js:3"), "at ~/proyecto/a.js:3");
		assert.equal(r.texto('{"p":"C:\\\\Users\\\\david\\\\x"}'), '{"p":"~\\\\x"}');
	});
	it("oculta claves, tokens y el nombre configurado", () => {
		const t = r.texto("key sk-ant-api03-abcdefghijklmnop Bearer abc.def.ghi12345 api_key=supersecreto1 de David Palazón");
		assert.doesNotMatch(t, /abcdefghijklmnop|abc\.def|supersecreto1|David Palazón/);
	});
	it("recorre objetos y recorta textos largos", () => {
		const v = r.valor({ a: { b: "C:\\Users\\david\\z" }, largo: "x".repeat(5000) });
		assert.equal(v.a.b, "~\\z");
		assert.ok(v.largo.length < 2100);
	});
});

describe("sesión en disco", () => {
	it("crea la carpeta, escribe JSONL, acepta el canal del servidor y resume al cerrar", () => {
		const base = path.join(raiz, "s1");
		let t = Date.parse("2026-11-23T09:00:00Z");
		const ahora = () => new Date(t);
		const reg = R.crearRegistro({ raiz: base, ahora, redactor: R.crearRedactor({ rutas: { "~": "C:\\Users\\david" } }) });
		reg.evento("carcasa", "sesion-iniciada", { formato: 1, version: "0.1.0", modo: "instalado" });
		reg.evento("carcasa", "actividad", { estado: "activo" });
		reg.evento("carcasa", "vista", { ruta: "/practicar" });
		t += 60_000;
		assert.equal(reg.desdeServidor(`${PREFIJO_CANAL}${JSON.stringify({ evento: "turno", nivel: "info", chatId: "c1", titulo: "Tema 3", ms: 4000, modelo: "anthropic:claude", coste: 0.01, fin: "stop" })}`), true);
		assert.equal(reg.desdeServidor("ruido normal del servidor"), false);
		reg.desdeServidor(`${PREFIJO_CANAL}${JSON.stringify({ evento: "error", nivel: "error", mensaje: "falló C:\\Users\\david\\a.ts\n    at f (C:\\Users\\david\\a.ts:1:1)" })}`);
		t += 60_000;
		reg.evento("carcasa", "actividad", { estado: "segundo-plano" });
		t += 60_000;
		const resumen = reg.cerrar();
		assert.equal(reg.cerrar(), null, "idempotente");

		const eventos = leer(reg.archivo);
		assert.equal(eventos[0].evento, "sesion-iniciada");
		assert.ok(eventos.every((e: { ts: string; nivel: string; origen: string }) => e.ts && e.nivel && e.origen));
		assert.doesNotMatch(readFileSync(reg.archivo, "utf8"), /Users\\\\david|Users\\david/);
		assert.ok(existsSync(path.join(reg.carpeta, "resumen.json")));
		assert.match(readFileSync(path.join(reg.carpeta, "resumen.md"), "utf8"), /Qué falló y dónde/);

		assert.equal(resumen.cierreLimpio, true);
		assert.equal(resumen.duracionMs, 180_000);
		assert.equal(resumen.tiempo.activoMs, 120_000);
		assert.equal(resumen.tiempo.abiertaMs, 180_000);
		assert.equal(resumen.turnos.total, 1);
		assert.equal(resumen.sesionesEstudio[0].titulo, "Tema 3");
		assert.equal(resumen.errores.total, 1);
		assert.equal(resumen.errores.grupos[0].origen, "servidor");
		assert.match(resumen.errores.grupos[0].donde[0], /at f \(~\\a\.ts/);
	});

	it("resume como cierre no limpio las sesiones sin resumen y poda a maxSesiones", () => {
		const base = path.join(raiz, "s2");
		mkdirSync(base, { recursive: true });
		for (let i = 1; i <= 4; i++) {
			const carpeta = path.join(base, `2026-11-0${i}_100000`);
			mkdirSync(carpeta);
			writeFileSync(path.join(carpeta, "eventos.jsonl"), `${JSON.stringify({ ts: `2026-11-0${i}T10:00:00Z`, nivel: "info", origen: "carcasa", evento: "sesion-iniciada" })}\n{"cortada":`);
		}
		const reg = R.crearRegistro({ raiz: base, maxSesiones: 3, ahora: () => new Date("2026-11-23T10:00:00Z") });
		const quedan = R.listarSesiones(base);
		assert.equal(quedan.length, 3);
		assert.ok(!quedan.includes("2026-11-01_100000") && !quedan.includes("2026-11-02_100000"));
		const previo = JSON.parse(readFileSync(path.join(base, "2026-11-04_100000", "resumen.json"), "utf8"));
		assert.equal(previo.cierreLimpio, false);
		reg.cerrar();
	});

	it("al superar el límite solo escribe errores y lo anota una vez", () => {
		const reg = R.crearRegistro({ raiz: path.join(raiz, "s3"), limiteBytes: 600 });
		for (let i = 0; i < 20; i++) reg.evento("carcasa", "vista", { ruta: `/v${i}` });
		reg.evento("carcasa", "error", { mensaje: "importante" }, "error");
		const eventos = leer(reg.archivo);
		assert.equal(eventos.filter((e: { evento: string }) => e.evento === "registro-limitado").length, 1);
		assert.equal(eventos[eventos.length - 1].mensaje, "importante");
		assert.ok(eventos.length < 20);
	});

	it("deja de registrar un error que se repite sin fin", () => {
		const reg = R.crearRegistro({ raiz: path.join(raiz, "s4") });
		for (let i = 0; i < 300; i++) reg.evento("renderizador", "error", { mensaje: `bucle ${i}` }, "error");
		assert.equal(leer(reg.archivo).length, 200);
	});
});

describe("resumen", () => {
	it("agrupa errores por origen y mensaje normalizado, con dónde", () => {
		const ev = (s: number, extra: Record<string, unknown>) => ({ ts: new Date(Date.UTC(2026, 10, 23, 9, 0, s)).toISOString(), nivel: "info", origen: "servidor", ...extra });
		const r = R.resumir([
			ev(0, { origen: "carcasa", evento: "sesion-iniciada", version: "0.1.0", modo: "desarrollo" }),
			ev(1, { origen: "carcasa", evento: "vista", ruta: "/biblioteca" }),
			ev(2, { evento: "estudio-op", operacion: "agenda", ms: 30, ok: true }),
			ev(3, { evento: "estudio-op", operacion: "agenda", ms: 90, ok: false, estado: 500, mensaje: "La unidad 123 no existe", nivel: "error" }),
			ev(4, { evento: "estudio-op", operacion: "agenda", ms: 70, ok: false, estado: 500, mensaje: "La unidad 456 no existe", nivel: "error" }),
			ev(5, { origen: "renderizador", evento: "error", nivel: "error", mensaje: "TypeError: x is undefined", fuente: "/_next/a.js:10" }),
			ev(6, { evento: "error-peticion", nivel: "error", mensaje: "boom", metodo: "GET", ruta: "/api/graph" }),
			ev(7, { evento: "turno", chatId: "c", ms: 1000, fin: "error", error: "429 rate limit", nivel: "error", modelo: "openai:gpt" }),
			ev(8, { evento: "turno", chatId: "c", ms: 3000, fin: "aborted" }),
			ev(9, { evento: "trabajo", tipo: "research", estado: "error", error: "sin clave", ms: 10, nivel: "error" }),
		]);
		assert.equal(r.cierreLimpio, false);
		const grupo = r.errores.grupos.find((g: { origen: string }) => g.origen === "estudio");
		assert.equal(grupo.veces, 2);
		assert.deepEqual(grupo.donde, ["agenda"]);
		assert.deepEqual(r.errores.grupos.find((g: { origen: string }) => g.origen === "renderizador").donde, ["/biblioteca · /_next/a.js:10"]);
		assert.deepEqual(r.errores.grupos.find((g: { mensaje: string }) => g.mensaje === "boom").donde, ["GET /api/graph"]);
		assert.equal(r.errores.total, 6);
		assert.equal(r.turnos.conError, 1);
		assert.equal(r.turnos.interrumpidos, 1);
		assert.equal(r.estudio.operaciones[0].fallos, 2);
		assert.equal(r.estudio.operaciones[0].msMediana, 70);
		assert.match(R.resumenMarkdown(r), /cierre no limpio/);
	});

	it("normaliza rutas con ids", () => {
		assert.equal(R.normalizarRuta("/chat/2026abc123x"), "/chat/:id");
		assert.equal(R.normalizarRuta("/practicar"), "/practicar");
	});
});

describe("observador de ventanas", () => {
	class Ventana extends EventEmitter {
		enfocada = true;
		destruida = false;
		webContents = new EventEmitter();
		isFocused() { return this.enfocada; }
		isDestroyed() { return this.destruida; }
	}
	it("registra actividad, vistas del propio origen y errores de consola", () => {
		const eventos: { evento: string; datos: Record<string, unknown>; nivel?: string }[] = [];
		const registro = { evento: (_o: string, evento: string, datos: Record<string, unknown>, nivel?: string) => eventos.push({ evento, datos, nivel }) };
		let idle = 0;
		const obs = R.crearObservador({ registro, inactividad: () => idle, intervaloMs: 1_000_000 });
		const w = new Ventana();
		obs.observar(w, "http://127.0.0.1:5000");
		w.webContents.emit("did-navigate", {}, "http://127.0.0.1:5000/practicar?x=1");
		w.webContents.emit("did-navigate-in-page", {}, "http://127.0.0.1:5000/practicar", true);
		w.webContents.emit("did-navigate", {}, "https://externo.example/");
		w.webContents.emit("console-message", { level: "error", message: "fallo", lineNumber: 3, sourceId: "http://127.0.0.1:5000/_next/x.js" });
		w.webContents.emit("console-message", { level: "info", message: "ok" });
		idle = 400;
		obs.actualizar();
		w.enfocada = false;
		w.emit("blur");
		w.destruida = true;
		w.emit("closed");
		assert.deepEqual(eventos.filter((e) => e.evento === "actividad").map((e) => e.datos.estado), ["activo", "inactivo", "segundo-plano", "cerrada"]);
		assert.deepEqual(eventos.filter((e) => e.evento === "vista").map((e) => e.datos.ruta), ["/practicar"]);
		const errores = eventos.filter((e) => e.nivel === "error");
		assert.equal(errores.length, 1);
		assert.equal(errores[0]!.datos.fuente, "/_next/x.js:3");
	});
});

describe("servidor", () => {
	const lineas: string[] = [];
	before(() => {
		process.env.HA_REGISTRO_CANAL = "1";
		_canalDePrueba((l) => lineas.push(l));
	});
	after(() => { delete process.env.HA_REGISTRO_CANAL; });
	const ultimos = (n: number) => lineas.slice(-n).map((l) => JSON.parse(l.slice(PREFIJO_CANAL.length)));

	it("registrar escribe una línea del canal y no hace nada con el canal apagado", () => {
		registrar("prueba", { a: 1 });
		assert.deepEqual(ultimos(1)[0], { evento: "prueba", nivel: "info", a: 1 });
		delete process.env.HA_REGISTRO_CANAL;
		const antes = lineas.length;
		registrar("prueba");
		assert.equal(lineas.length, antes);
		process.env.HA_REGISTRO_CANAL = "1";
	});

	it("un fallo de ChatGPT registra su texto crudo como aviso, además del mensaje traducido", async () => {
		const { chatGPTStreamError } = await import("../src/agent/chatgpt-stream.ts");
		const escritas: string[] = [];
		const original = process.stdout.write.bind(process.stdout);
		process.stdout.write = ((l: string) => { escritas.push(String(l)); return true; }) as typeof process.stdout.write;
		let traducido: string;
		try { traducido = chatGPTStreamError("fetch failed: ECONNRESET"); } finally { process.stdout.write = original; }
		assert.match(traducido, /Falló la petición a ChatGPT/);
		const lineas = escritas.filter((l) => l.startsWith(PREFIJO_CANAL)).map((l) => JSON.parse(l.slice(PREFIJO_CANAL.length)));
		assert.deepEqual(lineas, [{ evento: "proveedor-error", nivel: "aviso", proveedor: "chatgpt", crudo: "fetch failed: ECONNRESET" }]);
	});

	it("envuelve console.error sin cambiar su salida", () => {
		const salida: unknown[][] = [];
		const consola = { error: (...a: unknown[]) => salida.push(a), warn: (...a: unknown[]) => salida.push(a) };
		envolverConsola(consola as unknown as Console);
		consola.error("[chat x] falló:", new Error("roto"));
		assert.equal(salida.length, 1);
		const e = ultimos(1)[0];
		assert.equal(e.evento, "error");
		assert.equal(e.nivel, "error");
		assert.match(e.mensaje, /\[chat x\] falló: Error: roto/);
	});

	it("onRequestError guarda ruta sin consulta", () => {
		registrarErrorPeticion(new Error("x"), { path: "/api/chats/1?token=a", method: "POST" }, { routePath: "/api/chats/[id]", routeType: "route" });
		const e = ultimos(1)[0];
		assert.equal(e.ruta, "/api/chats/1");
		assert.equal(e.plantilla, "/api/chats/[id]");
	});

	it("traduce turnos, trabajos y compactaciones del bus", async () => {
		let listener: (e: ServerEvent) => void = () => {};
		let t = 1000;
		let chat = { title: "Derecho civil T3", kind: "teach" as const, messages: [{ role: "user" }] as unknown[], turns: [] as unknown[] };
		let jobs: Partial<JobRecord>[] = [];
		crearObservadorServidor({
			subscribe: (l) => { listener = l; return () => {}; },
			getChat: () => chat as never,
			listJobs: () => jobs as JobRecord[],
			costeTurno: () => 0.02,
			costeTrabajo: () => 0.5,
			extracciones: () => [],
			ahora: () => t,
		});

		listener({ type: "turn-started", chatId: "c1" });
		t += 2500;
		chat = { ...chat, messages: [...chat.messages,
			{ role: "assistant", stopReason: "toolUse", content: [{ type: "toolCall" }, { type: "text", text: "SECRETO" }] },
			{ role: "toolResult", isError: true },
			{ role: "assistant", stopReason: "stop", content: [{ type: "text", text: "SECRETO" }] },
		], turns: [{ id: "u", messageId: "m", at: "", model: "anthropic:claude-x", steps: [{ inputTokens: 100, outputTokens: 20, cacheReadTokens: 5, cacheWriteTokens: 0, reasoningTokens: 0 }, { inputTokens: 50, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 }] }] };
		listener({ type: "turn-settled", chatId: "c1" });
		const turno = ultimos(1)[0];
		assert.equal(lineas[lineas.length - 1]!.includes("SECRETO"), false);
		assert.deepEqual(
			{ titulo: turno.titulo, ms: turno.ms, modelo: turno.modelo, llamadas: turno.llamadas, tokensEntrada: turno.tokensEntrada, tokensSalida: turno.tokensSalida, coste: turno.coste, herramientas: turno.herramientas, herramientasFallidas: turno.herramientasFallidas, fin: turno.fin, nivel: turno.nivel },
			{ titulo: "Derecho civil T3", ms: 2500, modelo: "anthropic:claude-x", llamadas: 2, tokensEntrada: 150, tokensSalida: 30, coste: 0.02, herramientas: 1, herramientasFallidas: 1, fin: "stop", nivel: "info" },
		);

		jobs = [{ id: "j1", kind: "research" as never, status: "done", createdAt: "2026-11-23T09:00:00Z", updatedAt: "2026-11-23T09:00:00Z" }];
		const antes = lineas.length;
		listener({ type: "jobs-changed", chatId: "c1" });
		assert.equal(lineas.length, antes, "un trabajo ya terminado al verlo es histórico");
		jobs = [{ id: "j2", kind: "research" as never, status: "running", createdAt: "2026-11-23T09:00:00Z", updatedAt: "2026-11-23T09:00:00Z" }];
		listener({ type: "jobs-changed", chatId: "c1" });
		jobs = [{ ...jobs[0], status: "error", error: "sin clave", updatedAt: "2026-11-23T09:00:04Z" }];
		listener({ type: "jobs-changed", chatId: "c1" });
		const trabajo = ultimos(1)[0];
		assert.deepEqual({ tipo: trabajo.tipo, estado: trabajo.estado, ms: trabajo.ms, nivel: trabajo.nivel, coste: trabajo.coste }, { tipo: "research", estado: "error", ms: 4000, nivel: "error", coste: 0.5 });

		listener({ type: "compaction-changed", chatId: "c1", running: true });
		t += 700;
		listener({ type: "compaction-changed", chatId: "c1", running: false });
		assert.deepEqual([ultimos(1)[0].evento, ultimos(1)[0].ms], ["compactacion", 700]);
	});
});
