/** El KBOL que gestiona la app (electron/kbol-gestionado.cjs): descarga, verificación, descompresión y `uv sync`.
 * Solo se simulan los procesos y la red externos: `fetch` (GitHub) y `uv`; el zip se descomprime con bsdtar de verdad
 * y la carpeta es temporal. El SHA-256 fijado se sustituye por el del zip de prueba durante cada caso. */
import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it, mock } from "node:test";

const require = createRequire(import.meta.url);
type Estado = { estado: string; fase?: string; mensaje?: string; version: string };
const kbol = require("../electron/kbol-gestionado.cjs") as {
	KBOL: { version: string; url: string; sha256: string; raiz: string };
	MARCA: string;
	carpetaBase(o: { env: Record<string, string | undefined>; home: string }): string;
	carpetaDe(base: string): string;
	archivoEstado(base: string): string;
	estaListo(dir: string): boolean;
	leerEstado(base: string): Estado | null;
	prepararKbol(o: { base: string; uv: string; log(l: string): void }): Promise<{ ok: boolean; dir: string }>;
};
const realSpawn = childProcess.spawn;
/** uv por ruta absoluta (H10): la carcasa ya no lo lanza por nombre. El proceso es el que se simula; el archivo no hace falta. */
const UV = path.join(tmpdir(), process.platform === "win32" ? "uv.exe" : "uv");
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

let raiz: string, base: string, zip: Buffer, hashFijado: string;
let redCaida: boolean, descargas: string[], llamadasUv: { args: string[]; cwd: string }[], uvCodigo: number, log: string[];

/** Un zip como el que GitHub genera para la etiqueta: una carpeta raíz con pyproject.toml. */
function crearZip(dir: string): Buffer {
	const origen = path.join(dir, "zip-origen", kbol.KBOL.raiz);
	mkdirSync(path.join(origen, "tools", "di"), { recursive: true });
	writeFileSync(path.join(origen, "pyproject.toml"), '[project]\nname = "kbol"\nversion = "0.13.0"\n');
	const salida = path.join(dir, "kbol-prueba.zip");
	const tar = process.platform === "win32" ? path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
	childProcess.execFileSync(tar, ["-a", "-cf", salida, "-C", path.join(dir, "zip-origen"), kbol.KBOL.raiz]);
	return readFileSync(salida);
}

beforeEach(() => {
	raiz = mkdtempSync(path.join(tmpdir(), "kbol-gestionado-"));
	base = path.join(raiz, "kbol");
	zip = crearZip(raiz);
	hashFijado = kbol.KBOL.sha256;
	kbol.KBOL.sha256 = sha(zip);
	redCaida = false; descargas = []; llamadasUv = []; log = []; uvCodigo = 0;
	mock.method(globalThis, "fetch", async (url: string) => {
		descargas.push(String(url));
		if (redCaida) throw new TypeError("fetch failed");
		return new Response(new Uint8Array(zip));
	});
	// uv falso: un script de Node que hace de `uv sync` (crea .venv) o falla según `uvCodigo`.
	const script = path.join(raiz, "uv-falso.mjs");
	writeFileSync(script, "import fs from 'node:fs'; if (Number(process.env.UV_FALSO_CODIGO) === 0) fs.mkdirSync('.venv'); else process.stderr.write('error: sin red'); process.exit(Number(process.env.UV_FALSO_CODIGO));");
	mock.method(childProcess, "spawn", ((command: string, args: string[], options: childProcess.SpawnOptions) => {
		if (command !== UV) return realSpawn(command, args, options);
		llamadasUv.push({ args, cwd: options.cwd as string });
		return realSpawn(process.execPath, [script], { ...options, env: { ...options.env, UV_FALSO_CODIGO: String(uvCodigo) } as NodeJS.ProcessEnv });
	}) as never);
});
afterEach(() => {
	kbol.KBOL.sha256 = hashFijado;
	mock.restoreAll();
	rmSync(raiz, { recursive: true, force: true });
});

const preparar = () => kbol.prepararKbol({ base, uv: UV, log: (l) => log.push(l) });

describe("dónde vive la copia", () => {
	it("en Windows, %LOCALAPPDATA%\\Aude\\kbol\\<versión>, fuera de los datos del usuario", () => {
		if (process.platform !== "win32") return;
		const dir = kbol.carpetaBase({ env: { LOCALAPPDATA: "C:\\Users\\Lucía\\AppData\\Local" }, home: "C:\\Users\\Lucía" });
		assert.equal(dir, path.join("C:\\Users\\Lucía\\AppData\\Local", "Aude", "kbol"));
		assert.equal(kbol.carpetaDe(dir), path.join(dir, kbol.KBOL.version));
		assert.equal(kbol.archivoEstado(dir), path.join(dir, "estado.json"));
	});
	it("si solo hay una copia lista bajo el nombre anterior se sigue usando esa; con una nueva lista, manda la nueva", () => {
		if (process.platform !== "win32") return;
		const datos = path.join(raiz, "local");
		const resolver = () => kbol.carpetaBase({ env: { LOCALAPPDATA: datos }, home: raiz });
		const listo = (nombre: string) => {
			const dir = kbol.carpetaDe(path.join(datos, nombre, "kbol"));
			mkdirSync(dir, { recursive: true });
			writeFileSync(path.join(dir, kbol.MARCA), "");
		};
		assert.equal(resolver(), path.join(datos, "Aude", "kbol"), "sin nada, la nueva");
		listo("HarnessAcademico");
		assert.equal(resolver(), path.join(datos, "HarnessAcademico", "kbol"), "solo la antigua, lista");
		listo("Aude");
		assert.equal(resolver(), path.join(datos, "Aude", "kbol"), "con la nueva lista, la nueva");
	});
	it("la versión y la URL fijadas son las de la etiqueta v0.13.0", () => {
		assert.equal(kbol.KBOL.version, "0.13.0");
		assert.equal(kbol.KBOL.url, "https://github.com/dpalazon-dev/harness-academico/releases/download/kbol-v0.13.0/KBOL-0.13.0.zip");
		assert.match(hashFijado, /^[0-9a-f]{64}$/);
	});
});

describe("prepararKbol", () => {
	it("descarga de GitHub, verifica el SHA-256, descomprime y ejecuta `uv sync --locked --no-dev` en la raíz; deja estado y marca", async () => {
		const r = await preparar();
		assert.equal(r.ok, true);
		assert.equal(r.dir, kbol.carpetaDe(base));
		assert.deepEqual(descargas, [kbol.KBOL.url]);
		assert.ok(existsSync(path.join(r.dir, "pyproject.toml")), "la carpeta raíz del zip es la copia");
		assert.deepEqual(llamadasUv.map((l) => [l.args, l.cwd]), [[["sync", "--locked", "--no-dev"], r.dir]]);
		assert.equal(kbol.estaListo(r.dir), true);
		assert.equal(kbol.leerEstado(base)?.estado, "listo");
		assert.deepEqual(readdirSync(base).filter((n) => n.startsWith("tmp-")), [], "no deja temporales");
		assert.ok(log.some((l) => /lista en/.test(l)));
	});

	it("es idempotente: con la copia lista no vuelve a descargar ni a sincronizar", async () => {
		await preparar();
		descargas.length = 0; llamadasUv.length = 0;
		assert.equal((await preparar()).ok, true);
		assert.deepEqual([descargas.length, llamadasUv.length], [0, 0]);
	});

	it("sin red no lanza: lo registra, deja el estado en error y no deja nada a medias; al volver la red lo completa", async () => {
		redCaida = true;
		const r = await preparar();
		assert.equal(r.ok, false);
		const estado = kbol.leerEstado(base)!;
		assert.equal(estado.estado, "error");
		assert.match(estado.mensaje!, /fetch failed/);
		assert.ok(log.some((l) => /se reintentará al abrir la app/.test(l)));
		assert.equal(existsSync(r.dir), false);
		assert.deepEqual(readdirSync(base).filter((n) => n.startsWith("tmp-")), []);
		redCaida = false;
		assert.equal((await preparar()).ok, true, "el siguiente arranque lo reintenta");
	});

	it("un zip cuyo SHA-256 no es el fijado se rechaza y no se instala", async () => {
		kbol.KBOL.sha256 = "0".repeat(64);
		const r = await preparar();
		assert.equal(r.ok, false);
		assert.match(kbol.leerEstado(base)!.mensaje!, /no es el esperado/);
		assert.equal(existsSync(r.dir), false);
		assert.equal(llamadasUv.length, 0);
	});

	it("si `uv sync` falla, queda en error sin marca; el reintento no vuelve a descargar y lo completa", async () => {
		uvCodigo = 1;
		const r = await preparar();
		assert.equal(r.ok, false);
		assert.match(kbol.leerEstado(base)!.mensaje!, /uv(\.exe)? terminó con código 1.*sin red/);
		assert.equal(kbol.estaListo(r.dir), false);
		assert.equal(descargas.length, 1);
		rmSync(path.join(r.dir, ".venv"), { recursive: true, force: true });
		uvCodigo = 0;
		assert.equal((await preparar()).ok, true);
		assert.equal(descargas.length, 1, "la copia ya descargada se reutiliza");
		assert.equal(llamadasUv.length, 2);
		assert.equal(kbol.estaListo(r.dir), true);
	});

	it("una carpeta de un intento anterior sin pyproject se descarta y se vuelve a bajar", async () => {
		mkdirSync(path.join(kbol.carpetaDe(base), "basura"), { recursive: true });
		const r = await preparar();
		assert.equal(r.ok, true);
		assert.equal(existsSync(path.join(r.dir, "basura")), false);
	});
});
