/** main.log (H12): el `log()` real de electron/main.cjs, ejecutado contra un Electron falso, redacta cada línea antes de
 * escribirla, también con el registro de sesión apagado (lo normal en la app instalada); y el redactor de registro.cjs
 * ya no devuelve crudos los objetos más hondos que su límite. Lo simulado es Electron y el sistema de ficheros. */
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import { describe, it } from "node:test";

const mainFile = fileURLToPath(new URL("../electron/main.cjs", import.meta.url));
const mainSource = readFileSync(mainFile, "utf8");
const mainRequire = createRequire(mainFile);
const HOME = "C:\\Users\\ana";
const USER_DATA = `${HOME}\\AppData\\Roaming\\Aude`;

function mainReal(env: Record<string, string> = {}) {
	const escritos: { archivo: string; linea: string }[] = [];
	const consola: string[] = [];
	const app = Object.assign(new EventEmitter(), {
		isPackaged: true, name: "Aude", setName() {}, setPath() {},
		getPath: (nombre: string) => (nombre === "home" ? HOME : nombre === "userData" ? USER_DATA : `${USER_DATA}\\${nombre}`),
		requestSingleInstanceLock: () => false, quit() {}, whenReady: async () => {},
	});
	const electron = {
		app, BrowserWindow: class extends EventEmitter { static getAllWindows() { return []; } },
		Menu: { buildFromTemplate: (valor: unknown) => valor, setApplicationMenu() {} },
		ipcMain: { on() {}, handle() {} },
		session: { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } },
		shell: { openExternal: async () => {} },
	};
	const context = createContext({
		require: (id: string) => {
			if (id === "electron") return electron;
			if (id === "node:fs") return { readFileSync: () => "{}", mkdirSync() {}, statSync: () => ({ size: 0 }), renameSync() {}, appendFileSync: (archivo: string, linea: string) => escritos.push({ archivo, linea }) };
			return mainRequire(id);
		},
		console: { log: (linea: string) => consola.push(String(linea)) },
		process: { argv: [], env, platform: "win32", on() {}, stdout: { write() {} } },
		__dirname: path.dirname(mainFile), URL,
		setInterval() {}, setTimeout() {},
	});
	runInContext(mainSource, context, { filename: mainFile });
	return {
		log: (linea: string) => { (context as { __linea?: string }).__linea = linea; runInContext("log(__linea)", context); },
		escritos, consola,
		/** El registro de sesión: null si está apagado. */
		sesion: () => runInContext("registro", context) as unknown,
	};
}

const SECRETOS = "sk-ant-api03-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";
const BEARER = "Bearer abcDEF123456.7890-xyz_TOKEN";
const ASIGNADA = "api_key=ClaveSuperSecreta99";
const LINEA = `server: error con ${SECRETOS}; ${BEARER}; ${ASIGNADA}; leyendo ${HOME}\\Documents\\tesis\\notas.md`;

describe("log() de la carcasa", () => {
	it("escribe redactadas las claves y la ruta del HOME, en main.log y en la consola", () => {
		const m = mainReal();
		m.log(LINEA);
		const escrito = m.escritos.find((e) => e.archivo.endsWith("main.log"));
		assert.ok(escrito, "se escribió en main.log");
		for (const texto of [escrito.linea, m.consola.join("\n")]) {
			assert.doesNotMatch(texto, /AbCdEfGhIjKlMnOpQrStUvWxYz|abcDEF123456|ClaveSuperSecreta99/);
			assert.match(texto, /sk-\[oculto\]/);
			assert.match(texto, /Bearer \[oculto\]/);
			assert.match(texto, /api_key=\[oculto\]/);
			assert.match(texto, /~\\Documents\\tesis\\notas\.md/);
			assert.doesNotMatch(texto, /Users[\\/]+ana/i);
		}
		assert.match(escrito.linea, /\n$/, "una línea por entrada");
	});

	it("con el registro de sesión apagado (la app instalada por defecto) también redacta", () => {
		const m = mainReal();
		assert.equal(m.sesion(), null, "sin sesión: ni siquiera existe el registro");
		m.log(`server: ${SECRETOS}`);
		const escrito = m.escritos.find((e) => e.archivo.endsWith("main.log"))!;
		assert.doesNotMatch(escrito.linea, /AbCdEfGhIjKl/);
	});

	it("una línea sin nada sensible llega intacta", () => {
		const m = mainReal();
		m.log("server: listo en el puerto 3123");
		assert.match(m.escritos.find((e) => e.archivo.endsWith("main.log"))!.linea, /server: listo en el puerto 3123\n$/);
	});
});

describe("redactor de registro.cjs: objetos más hondos que el límite", () => {
	const require = createRequire(import.meta.url);
	const { crearRedactor } = require("../electron/registro.cjs") as { crearRedactor(o?: { rutas?: Record<string, string> }): { valor(v: unknown): unknown } };
	const r = crearRedactor({ rutas: { "~": HOME } });
	const anidar = (veces: number, hoja: unknown): unknown => Array.from({ length: veces }).reduce<unknown>((dentro) => ({ n: dentro }), hoja);

	it("un objeto hondo con secretos y rutas no pasa crudo", () => {
		const salida = JSON.stringify(r.valor(anidar(8, { cabecera: BEARER, ruta: `${HOME}\\x`, ok: 1 })));
		assert.doesNotMatch(salida, /abcDEF123456/);
		assert.doesNotMatch(salida, /Users/i);
		assert.match(salida, /recortado/);
	});

	it("lo poco profundo se redacta con detalle; números y booleanos no cambian", () => {
		const salida = r.valor({ a: { b: { c: `${SECRETOS} en ${HOME}\\z` }, n: 3, f: false }, lista: [ASIGNADA] }) as { a: { b: { c: string }; n: number; f: boolean }; lista: string[] };
		assert.match(salida.a.b.c, /sk-\[oculto\] en ~/);
		assert.equal(salida.a.n, 3);
		assert.equal(salida.a.f, false);
		assert.match(salida.lista[0]!, /api_key=\[oculto\]/);
	});

	it("una cadena a cualquier profundidad se redacta, y las claves del objeto también", () => {
		assert.doesNotMatch(JSON.stringify(r.valor(anidar(12, SECRETOS))), /AbCdEfGhIjKl/);
		assert.doesNotMatch(JSON.stringify(r.valor({ [`${HOME}\\Documents`]: 1 })), /Users/i);
	});

	it("un valor cíclico no cuelga", () => {
		const ciclo: Record<string, unknown> = { nombre: "x" };
		ciclo.yo = ciclo;
		assert.doesNotThrow(() => r.valor(ciclo));
	});
});
