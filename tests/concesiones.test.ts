import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
import * as path from "node:path";
import { ErrorConcesion, concesionesDisponibles, verificarConcesion } from "../src/server/concesiones.ts";

const require = createRequire(import.meta.url);
const { emitirConcesion, VIGENCIA_MS, VIGENCIAS_MS } = require("../electron/concesiones.cjs") as {
	emitirConcesion(secreto: string, datos: Record<string, unknown>): string;
	VIGENCIA_MS: number;
	VIGENCIAS_MS: Record<string, number>;
};

const secreto = "c".repeat(64);
const otroSecreto = "d".repeat(64);
const ruta = path.resolve("fixtures-concesion", "notas.md");
const previo = process.env.LH_DESKTOP_API_SECRET;

beforeEach(() => { process.env.LH_DESKTOP_API_SECRET = secreto; });
afterEach(() => {
	mock.restoreAll();
	if (previo === undefined) delete process.env.LH_DESKTOP_API_SECRET; else process.env.LH_DESKTOP_API_SECRET = previo;
});

const codigo = (fn: () => unknown) => {
	try { fn(); } catch (error) { assert.ok(error instanceof ErrorConcesion, `error inesperado: ${String(error)}`); return (error as ErrorConcesion).codigo; }
	return "no lanzo";
};
/** Firma un payload arbitrario con la misma clave: solo para fabricar fichas mal formadas pero bien firmadas. */
function firmar(payload: unknown, con = secreto): string {
	const cuerpo = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
	const clave = createHmac("sha256", con).update("lh-grant-v1").digest();
	return `${cuerpo}.${createHmac("sha256", clave).update(cuerpo).digest("base64url")}`;
}
const base = { v: 1, kind: "unrestrict", exp: Date.now() + 60_000, nonce: "n".repeat(22) };

describe("emision (electron/concesiones.cjs) y verificacion (servidor): compatibilidad", () => {
	it("una ficha emitida por el .cjs la verifica el .ts, con los campos de su tipo", () => {
		const chat = verificarConcesion(emitirConcesion(secreto, { kind: "chat-path", path: ruta }), "chat-path");
		assert.equal(chat.kind, "chat-path");
		assert.equal(chat.path, ruta);
		assert.equal(chat.chatId, undefined, "chat-path no lleva chatId: la conversacion se fija al canjear");
		assert.equal(chat.v, 1);
		assert.match(chat.nonce, /^[A-Za-z0-9_-]{22}$/, "16 bytes aleatorios en base64url");
		const ahora = Date.now();
		assert.ok(chat.exp > ahora + VIGENCIA_MS && chat.exp <= ahora + VIGENCIAS_MS["chat-path"]!, "chat-path caduca en 30 minutos");
		assert.equal(VIGENCIA_MS, 5 * 60 * 1000);
		assert.equal(VIGENCIAS_MS["chat-path"], 30 * 60 * 1000);

		assert.equal(verificarConcesion(emitirConcesion(secreto, { kind: "settings-folder", path: ruta }), "settings-folder").path, ruta);
		assert.equal(verificarConcesion(emitirConcesion(secreto, { kind: "unrestrict" }), "unrestrict").path, undefined);
		const hash = "a".repeat(64);
		const investigar = verificarConcesion(emitirConcesion(secreto, { kind: "research-disclosure", chatId: "chat_abc-1", textHash: hash }), "research-disclosure");
		assert.equal(investigar.chatId, "chat_abc-1");
		assert.equal(investigar.textHash, hash);
	});

	it("la clave se deriva como HMAC(secreto, 'lh-grant-v1') y la firma cubre el payload en base64url", () => {
		const ficha = emitirConcesion(secreto, { kind: "unrestrict" });
		const [cuerpo, firma] = ficha.split(".") as [string, string];
		const clave = createHmac("sha256", secreto).update("lh-grant-v1").digest();
		assert.equal(firma, createHmac("sha256", clave).update(cuerpo).digest("base64url"));
		assert.equal(JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8")).kind, "unrestrict");
	});

	it("cada emision lleva un nonce distinto", () => {
		const a = JSON.parse(Buffer.from(emitirConcesion(secreto, { kind: "unrestrict" }).split(".")[0]!, "base64url").toString());
		const b = JSON.parse(Buffer.from(emitirConcesion(secreto, { kind: "unrestrict" }).split(".")[0]!, "base64url").toString());
		assert.notEqual(a.nonce, b.nonce);
	});
});

describe("verificacion: todo lo que debe fallar", () => {
	it("payload o firma manipulados", () => {
		const ficha = emitirConcesion(secreto, { kind: "chat-path", path: ruta });
		const [cuerpo, firma] = ficha.split(".") as [string, string];
		const otro = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(cuerpo, "base64url").toString()), path: path.resolve("otra", "ruta") }), "utf8").toString("base64url");
		assert.equal(codigo(() => verificarConcesion(`${otro}.${firma}`, "chat-path")), "invalida");
		const rota = firma.slice(0, -2) + (firma.endsWith("AA") ? "BB" : "AA");
		assert.equal(codigo(() => verificarConcesion(`${cuerpo}.${rota}`, "chat-path")), "invalida");
		assert.equal(codigo(() => verificarConcesion(`${cuerpo}.${firma.slice(0, 10)}`, "chat-path")), "invalida", "firma corta");
		// La ficha intacta sigue valiendo: ninguno de los intentos anteriores quemo el nonce.
		assert.equal(verificarConcesion(ficha, "chat-path").path, ruta);
	});

	it("las demas fichas siguen caducando a los 5 minutos; chat-path sobrevive 5 y caduca a los 30", () => {
		const ahora = Date.now();
		const otras = emitirConcesion(secreto, { kind: "settings-folder", path: ruta });
		const chat = emitirConcesion(secreto, { kind: "chat-path", path: ruta });
		const sinCanjear = emitirConcesion(secreto, { kind: "chat-path", path: ruta });
		const exp = (ficha: string) => JSON.parse(Buffer.from(ficha.split(".")[0]!, "base64url").toString("utf8")).exp as number;
		assert.ok(exp(otras) <= ahora + VIGENCIA_MS + 1000);
		assert.ok(exp(chat) > ahora + 29 * 60 * 1000);
		mock.method(Date, "now", () => ahora + VIGENCIA_MS + 2000);
		assert.equal(codigo(() => verificarConcesion(otras, "settings-folder")), "caducada");
		assert.equal(verificarConcesion(chat, "chat-path").path, ruta, "a los 5 minutos la ficha de chat sigue valiendo");
		mock.method(Date, "now", () => ahora + VIGENCIAS_MS["chat-path"]! + 2000);
		assert.equal(codigo(() => verificarConcesion(sinCanjear, "chat-path")), "caducada");
		(globalThis as Record<symbol, Map<string, number>>)[Symbol.for("learnharness.concesiones.nonces")]?.clear();
	});

	it("caducada", () => {
		const ficha = emitirConcesion(secreto, { kind: "unrestrict" });
		const ahora = Date.now();
		mock.method(Date, "now", () => ahora + VIGENCIA_MS + 1);
		assert.equal(codigo(() => verificarConcesion(ficha, "unrestrict")), "caducada");
	});

	it("tipo equivocado, y no se quema por ello", () => {
		const ficha = emitirConcesion(secreto, { kind: "settings-folder", path: ruta });
		assert.equal(codigo(() => verificarConcesion(ficha, "chat-path")), "tipo");
		assert.equal(codigo(() => verificarConcesion(ficha, "unrestrict")), "tipo");
		assert.equal(verificarConcesion(ficha, "settings-folder").path, ruta);
	});

	it("nonce reutilizado", () => {
		const ficha = emitirConcesion(secreto, { kind: "unrestrict" });
		verificarConcesion(ficha, "unrestrict");
		assert.equal(codigo(() => verificarConcesion(ficha, "unrestrict")), "reutilizada");
	});

	it("secreto equivocado: emitida con otro, o el servidor cambia de secreto", () => {
		assert.equal(codigo(() => verificarConcesion(emitirConcesion(otroSecreto, { kind: "unrestrict" }), "unrestrict")), "invalida");
		const ficha = emitirConcesion(secreto, { kind: "unrestrict" });
		process.env.LH_DESKTOP_API_SECRET = otroSecreto;
		assert.equal(codigo(() => verificarConcesion(ficha, "unrestrict")), "invalida");
	});

	it("formas mal hechas y tamano excesivo", () => {
		for (const mala of ["", "sin-punto", "a.b.c", ".", "a.", ".b", 42, null, undefined, {}, ["x"]]) {
			assert.equal(codigo(() => verificarConcesion(mala, "unrestrict")), "invalida", JSON.stringify(mala));
		}
		const grande = firmar({ ...base, kind: "chat-path", path: path.resolve("x".repeat(5000)) });
		assert.ok(Buffer.byteLength(grande) > 4096);
		assert.equal(codigo(() => verificarConcesion(grande, "chat-path")), "invalida");
	});

	it("bien firmada pero con contenido invalido: version, tipo desconocido, campos que no corresponden", () => {
		const malas: unknown[] = [
			{ ...base, v: 2 },
			{ ...base, v: undefined },
			{ ...base, kind: "admin" },
			{ ...base, exp: "manana" },
			{ ...base, nonce: "corto" },
			{ ...base, kind: "chat-path" }, // falta la ruta
			{ ...base, kind: "chat-path", path: "relativa/ruta" },
			{ ...base, kind: "chat-path", path: `${ruta}\0x` },
			{ ...base, kind: "chat-path", path: ruta, chatId: "chat_1" }, // chat-path no lleva chatId
			{ ...base, kind: "unrestrict", path: ruta },
			{ ...base, kind: "research-disclosure" }, // falta chatId
			{ ...base, kind: "research-disclosure", chatId: "../x" },
			{ ...base, kind: "unrestrict", textHash: "a".repeat(64) },
			[1, 2, 3],
			"texto",
		];
		for (const payload of malas) {
			const esperado = (payload as { kind?: string })?.kind ?? "unrestrict";
			assert.equal(codigo(() => verificarConcesion(firmar(payload), esperado as never)), "invalida", JSON.stringify(payload));
		}
	});

	it("poda los nonces caducados del registro", () => {
		const registro = () => (globalThis as Record<symbol, Map<string, number>>)[Symbol.for("learnharness.concesiones.nonces")]!;
		verificarConcesion(emitirConcesion(secreto, { kind: "unrestrict" }), "unrestrict");
		const antes = registro().size;
		assert.ok(antes >= 1);
		const ahora = Date.now();
		mock.method(Date, "now", () => ahora + VIGENCIAS_MS["chat-path"]! + 10_000);
		verificarConcesion(emitirConcesion(secreto, { kind: "unrestrict" }), "unrestrict");
		assert.equal(registro().size, 1, "solo queda el nonce recien canjeado");
	});
});

describe("sin secreto de escritorio (modo navegador)", () => {
	it("verificar lanza 'no disponible' y las concesiones no estan disponibles", () => {
		const ficha = emitirConcesion(secreto, { kind: "unrestrict" });
		delete process.env.LH_DESKTOP_API_SECRET;
		assert.equal(concesionesDisponibles(), false);
		assert.equal(codigo(() => verificarConcesion(ficha, "unrestrict")), "no-disponible");
		process.env.LH_DESKTOP_API_SECRET = "corto";
		assert.equal(concesionesDisponibles(), false, "un secreto menor de 64 caracteres tampoco vale");
		assert.equal(codigo(() => verificarConcesion(ficha, "unrestrict")), "no-disponible");
	});

	it("la verificacion no borra el secreto del entorno", () => {
		verificarConcesion(emitirConcesion(secreto, { kind: "unrestrict" }), "unrestrict");
		assert.equal(process.env.LH_DESKTOP_API_SECRET, secreto);
		assert.equal(concesionesDisponibles(), true);
	});
});

describe("emision: validacion de entradas", () => {
	it("rechaza secretos cortos, tipos desconocidos y campos que sobran o faltan", () => {
		assert.throws(() => emitirConcesion("corto", { kind: "unrestrict" }), /Secreto/);
		assert.throws(() => emitirConcesion(secreto, { kind: "root" }), /desconocido/);
		assert.throws(() => emitirConcesion(secreto, { kind: "__proto__" }), /desconocido/);
		assert.throws(() => emitirConcesion(secreto, { kind: "chat-path" }), /ruta absoluta/);
		assert.throws(() => emitirConcesion(secreto, { kind: "chat-path", path: "relativa" }), /ruta absoluta/);
		assert.throws(() => emitirConcesion(secreto, { kind: "chat-path", path: `${ruta}\0` }), /ruta absoluta/);
		assert.throws(() => emitirConcesion(secreto, { kind: "settings-folder", path: 42 }), /ruta absoluta/);
		assert.throws(() => emitirConcesion(secreto, { kind: "chat-path", path: ruta, chatId: "chat_1" }), /no lleva chatId/);
		assert.throws(() => emitirConcesion(secreto, { kind: "unrestrict", path: ruta }), /no lleva ruta/);
		assert.throws(() => emitirConcesion(secreto, { kind: "research-disclosure" }), /chatId/);
		assert.throws(() => emitirConcesion(secreto, { kind: "research-disclosure", chatId: "../x" }), /chatId/);
		assert.throws(() => emitirConcesion(secreto, { kind: "research-disclosure", chatId: "chat_1", textHash: "zz" }), /SHA-256/);
		assert.throws(() => emitirConcesion(secreto, null as never), /sin datos/);
	});
});
