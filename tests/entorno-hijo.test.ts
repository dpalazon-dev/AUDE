/** Entorno de los subprocesos (H4): lista blanca por tipo de proceso, nunca `process.env` entero.
 *
 * La primera parte prueba el constructor; la segunda lanza cada flujo real (git y el gancho, kbol validate, uv sync de
 * Docling y de KBOL, `di add`, el dictado, taskkill) con `child_process.spawn` espiado, que es la frontera externa: se
 * mira el entorno con el que se habría lanzado el hijo. Un `FOO_API_KEY` en el entorno del servidor no debe llegar a ninguno. */
import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it, type TestContext } from "node:test";
import { entornoDeHijo, type TipoDeHijo } from "../src/core/entorno-hijo.ts";
import { killTree } from "../src/estudio/arbol-de-procesos.ts";
import { createDoclingService } from "../src/estudio/docling.ts";
import { runIncorporar } from "../src/estudio/documents/incorporar.ts";
import { openKbRepo } from "../src/estudio/kb/repo.ts";
import { renderRecord } from "../src/estudio/kb/records.ts";
import { parakeetTranscriber } from "../src/server/stt.ts";
import { UV_FALSO, fakeKbol } from "./estudio-kb-fixtures.ts";

const require = createRequire(import.meta.url);
const cjs = require("../electron/entorno-hijo.cjs") as { entornoDeHijo: typeof entornoDeHijo };
const kbolGestionado = require("../electron/kbol-gestionado.cjs") as {
	KBOL: { version: string };
	carpetaBase(o: { env: Record<string, string | undefined>; home: string }): string;
	carpetaDe(base: string): string;
	prepararKbol(o: { base: string; uv: string; log(l: string): void }): Promise<{ ok: boolean; dir: string }>;
};

const TIPOS: TipoDeHijo[] = ["git", "kbol", "uv-sync", "python-di", "stt", "minimo", "ayudante-navegador"];

/** Lo que el servidor lleva de verdad en su entorno y no debe llegar a ningún hijo. */
const SECRETOS: Record<string, string> = {
	FOO_API_KEY: "canario-1",
	ANTHROPIC_API_KEY: "canario-2",
	OPENAI_API_KEY: "canario-3",
	GITHUB_TOKEN: "canario-4",
	HF_TOKEN: "canario-5",
	LH_DESKTOP_API_SECRET: "canario-6",
	LH_DESKTOP_SERVER: "1",
	LH_AUTH_FILE: "C:\\datos\\auth.json",
	GIT_ASKPASS: "C:\\askpass.exe",
	GIT_SSH_COMMAND: "ssh -i clave",
	GIT_DIR: "C:\\otro\\.git",
	PYTHONPATH: "C:\\codigo-ajeno",
	UV_INDEX_PRIVADO_PASSWORD: "canario-7",
	UV_PUBLISH_TOKEN: "canario-8",
	NODE_OPTIONS: "--require C:\\ajeno.js",
};

const valores = (env: NodeJS.ProcessEnv) => Object.values(env).map(String);
const claves = (env: NodeJS.ProcessEnv) => Object.keys(env);
const base = (env: NodeJS.ProcessEnv, nombre: string) => Object.keys(env).find((k) => k.toLowerCase() === nombre.toLowerCase());

/** Ningún secreto ni canario, y lo que cada hijo necesita para arrancar. */
function assertEntornoSeguro(env: NodeJS.ProcessEnv, donde: string) {
	for (const clave of claves(env)) {
		assert.doesNotMatch(clave, /_API_KEY$|_TOKEN$|_SECRET$|^LH_|^GIT_ASKPASS$|^GIT_SSH|^GIT_DIR$|^PYTHONPATH$|^NODE_OPTIONS$/i, `${donde}: ${clave} no debe llegar al hijo`);
	}
	for (const v of valores(env)) assert.doesNotMatch(v, /canario/, `${donde}: un valor secreto llegó al hijo`);
	assert.ok(base(env, "PATH"), `${donde}: sin PATH`);
	if (process.platform === "win32") assert.ok(base(env, "SystemRoot"), `${donde}: sin SystemRoot`);
}

let anterior: NodeJS.ProcessEnv;
beforeEach(() => {
	anterior = { ...process.env };
	Object.assign(process.env, SECRETOS, { HTTPS_PROXY: "http://proxy.local:3128", UV_CACHE_DIR: "C:\\cache-uv", ESTUDIO_UV: "C:\\herramientas\\uv.exe", ESTUDIO_KBOL_DIR: "C:\\kbol", KBOL_ALMACEN: "C:\\almacen" });
});
afterEach(() => {
	for (const k of Object.keys(process.env)) if (!(k in anterior)) delete process.env[k];
	Object.assign(process.env, anterior);
});

describe("constructor de entorno por tipo de proceso", () => {
	it("deja fuera cualquier secreto, en todos los tipos", () => {
		for (const tipo of TIPOS) assertEntornoSeguro(entornoDeHijo(tipo), tipo);
	});

	it("un canario FOO_API_KEY del entorno del servidor no llega a ningún tipo, ni siquiera por prefijo", () => {
		for (const tipo of TIPOS) {
			const env = entornoDeHijo(tipo, {}, { ...process.env, UV_FOO_API_KEY: "canario", LC_TOKEN: "canario" });
			assert.equal(base(env, "FOO_API_KEY"), undefined, tipo);
			assert.equal(base(env, "UV_FOO_API_KEY"), undefined, tipo);
			assert.equal(base(env, "LC_TOKEN"), undefined, tipo);
		}
	});

	it("incluso bajo un prefijo permitido no pasan credenciales (UV_INDEX_*_PASSWORD, UV_PUBLISH_TOKEN)", () => {
		for (const tipo of ["git", "kbol", "uv-sync", "python-di"] as const) {
			const env = entornoDeHijo(tipo);
			assert.equal(base(env, "UV_INDEX_PRIVADO_PASSWORD"), undefined, tipo);
			assert.equal(base(env, "UV_PUBLISH_TOKEN"), undefined, tipo);
			assert.equal(env.UV_CACHE_DIR, "C:\\cache-uv", `${tipo}: UV_CACHE_DIR sí pasa`);
		}
	});

	it("pasa lo que cada tipo necesita y solo eso", () => {
		const entorno = { PATH: "p", Path: "p2", SystemRoot: "C:\\Windows", TEMP: "t", HTTPS_PROXY: "x", NO_PROXY: "y", SSL_CERT_FILE: "c", REQUESTS_CA_BUNDLE: "r", UV_CACHE_DIR: "u", HF_HOME: "h", ESTUDIO_UV: "uv", ESTUDIO_KBOL_DIR: "k", KBOL_ALMACEN: "a", LC_ALL: "es", USERPROFILE: "C:\\u", PYTHONHOME: "no" };
		const de = (tipo: TipoDeHijo) => new Set(Object.keys(entornoDeHijo(tipo, {}, entorno)));
		// git: el gancho necesita uv, KBOL y el almacén; nada de red.
		assert.deepEqual([...de("git")].sort(), ["ESTUDIO_KBOL_DIR", "ESTUDIO_UV", "KBOL_ALMACEN", "LC_ALL", "PATH", "Path", "SystemRoot", "TEMP", "USERPROFILE", "UV_CACHE_DIR"]);
		// kbol validate: sin red ni rutas del gancho.
		assert.deepEqual([...de("kbol")].sort(), ["KBOL_ALMACEN", "LC_ALL", "PATH", "Path", "SystemRoot", "TEMP", "USERPROFILE", "UV_CACHE_DIR"]);
		// uv sync: red (proxy, certificados) y UV_*.
		assert.deepEqual([...de("uv-sync")].sort(), ["HTTPS_PROXY", "LC_ALL", "NO_PROXY", "PATH", "Path", "REQUESTS_CA_BUNDLE", "SSL_CERT_FILE", "SystemRoot", "TEMP", "USERPROFILE", "UV_CACHE_DIR"]);
		// di add: red, UV_*, caches de modelos y el almacén.
		assert.deepEqual([...de("python-di")].sort(), ["HF_HOME", "HTTPS_PROXY", "KBOL_ALMACEN", "LC_ALL", "NO_PROXY", "PATH", "Path", "REQUESTS_CA_BUNDLE", "SSL_CERT_FILE", "SystemRoot", "TEMP", "USERPROFILE", "UV_CACHE_DIR"]);
		// dictado y taskkill: lo mínimo.
		assert.deepEqual([...de("stt")].sort(), ["LC_ALL", "PATH", "Path", "SystemRoot", "TEMP", "USERPROFILE"]);
		assert.deepEqual([...de("minimo")].sort(), ["PATH", "Path", "SystemRoot", "TEMP", "USERPROFILE"]);
		// ayudante de navegador: base, pantalla y sesión de escritorio, XDG_* y ELECTRON_* salvo RUN_AS_NODE; sin red.
		const ayudante = { ...entorno, DISPLAY: ":0", XDG_RUNTIME_DIR: "/run/user/1", ELECTRON_ENABLE_LOGGING: "1", ELECTRON_RUN_AS_NODE: "1" };
		assert.deepEqual(Object.keys(entornoDeHijo("ayudante-navegador", {}, ayudante)).sort(), ["DISPLAY", "ELECTRON_ENABLE_LOGGING", "LC_ALL", "PATH", "Path", "SystemRoot", "TEMP", "USERPROFILE", "XDG_RUNTIME_DIR"]);
	});

	it("no distingue mayúsculas, conserva el nombre original y lo fijado a propósito manda", () => {
		const env = entornoDeHijo("uv-sync", { UV_NO_PROGRESS: "1", PATH: "forzado" }, { path: "heredado", https_proxy: "p", Systemroot: "C:\\W" });
		assert.deepEqual(env, { path: "heredado", https_proxy: "p", Systemroot: "C:\\W", UV_NO_PROGRESS: "1", PATH: "forzado" });
	});

	it("la tabla de la carcasa (CommonJS) da el mismo entorno que la del servidor, tipo a tipo", () => {
		const entorno: Record<string, string> = { ...SECRETOS, PATH: "p", Path: "p", SystemRoot: "C:\\W", ComSpec: "c", TEMP: "t", USERPROFILE: "u", APPDATA: "a", "ProgramFiles(x86)": "pf", LANG: "es", LC_ALL: "es", HTTPS_PROXY: "x", http_proxy: "y", NO_PROXY: "z", SSL_CERT_FILE: "c", UV_CACHE_DIR: "u", UV_PYTHON: "3.12", HF_HOME: "h", HF_HUB_OFFLINE: "1", TORCH_HOME: "t", ESTUDIO_UV: "uv", ESTUDIO_KBOL_DIR: "k", KBOL_ALMACEN: "a", KBOL_STORE: "s", XDG_CACHE_HOME: "x", HOME: "h" };
		for (const tipo of TIPOS) {
			assert.deepEqual(cjs.entornoDeHijo(tipo, { A: "1" }, entorno), entornoDeHijo(tipo, { A: "1" }, entorno), tipo);
		}
	});
});

/** Un proceso de verdad que termina enseguida: lo único que hace falta de un hijo cuyo entorno se mira. */
const realSpawn = childProcess.spawn;
const hijoInerte = () => realSpawn(process.execPath, ["-e", ""], { stdio: "ignore" });

interface Llamada { command: string; args: string[]; env: NodeJS.ProcessEnv }

/** Espía `spawn` y deja pasar a los que no son uv, para que git corra de verdad. */
function espiar(t: TestContext, alLlamar?: (c: Llamada) => childProcess.ChildProcess | undefined): Llamada[] {
	const llamadas: Llamada[] = [];
	const anteriorSpawn = childProcess.spawn;
	t.mock.method(childProcess, "spawn", ((command: string, args: string[], options: childProcess.SpawnOptions) => {
		const llamada = { command, args, env: options.env as NodeJS.ProcessEnv };
		llamadas.push(llamada);
		return alLlamar?.(llamada) ?? (anteriorSpawn as (...a: unknown[]) => childProcess.ChildProcess)(command, args, options);
	}) as never);
	return llamadas;
}

describe("los flujos reales lanzan sus hijos con la lista blanca", () => {
	it("git (también el gancho) y kbol validate al confirmar un lote en la base de conocimiento", async (t) => {
		fakeKbol(t);
		const llamadas = espiar(t);
		const kbDir = mkdtempSync(path.join(tmpdir(), "entorno-kb-"));
		t.after(() => rmSync(kbDir, { recursive: true, force: true }));
		const repo = openKbRepo({ kbDir, kbolDir: kbDir, uv: UV_FALSO }, () => "2026-11-11T10:00:00.000Z");
		await repo.ensureInitialized();
		const registro = { id: "ENT-1", type: "entity", class: "record", title: "A", description: "A.", scope: "estudio", author: "human:ana", events: [], sources: [], state: "proposed", name: "A", aliases: [], entity_class: "dataset" } as never;
		await repo.commit([{ path: "kb/entidades/ENT-1.md", text: renderRecord(registro, "# A") }], "Añade A");

		const git = llamadas.filter((l) => path.basename(l.command, ".exe") === "git");
		const uv = llamadas.filter((l) => l.command === UV_FALSO);
		assert.ok(git.length >= 3, "git init, add, commit…");
		assert.ok(uv.length >= 1, "kbol validate");
		for (const l of git) {
			assertEntornoSeguro(l.env, `git ${l.args[2]}`);
			assert.equal(l.env.GIT_COMMITTER_EMAIL, "estudio@learning.local");
			// El gancho encuentra uv y KBOL sin heredarlos del entorno del servidor.
			assert.equal(l.env.ESTUDIO_UV, UV_FALSO);
			assert.equal(l.env.ESTUDIO_KBOL_DIR, kbDir);
			assert.equal(l.env.GIT_ASKPASS, undefined);
			assert.equal(base(l.env, "HTTPS_PROXY"), undefined, "git local: sin proxies");
		}
		for (const l of uv) {
			assertEntornoSeguro(l.env, "uv run kbol");
			assert.equal(l.env.PYTHONIOENCODING, "utf-8");
			assert.equal(l.env.KBOL_ALMACEN, "C:\\almacen");
		}
	});

	it("uv sync de Docling lleva red (proxy) pero ningún secreto", (t) => {
		const kbol = mkdtempSync(path.join(tmpdir(), "entorno-docling-"));
		t.after(() => rmSync(kbol, { recursive: true, force: true }));
		mkdirSync(path.join(kbol, "tools", "di"), { recursive: true });
		const llamadas = espiar(t, () => hijoInerte());
		const servicio = createDoclingService({ kbolDir: kbol, uv: UV_FALSO }, { avisar: () => {}, signal: new AbortController().signal });
		servicio.preparar();
		assert.equal(llamadas.length, 1);
		const { env } = llamadas[0]!;
		assertEntornoSeguro(env, "uv sync (docling)");
		assert.equal(env.HTTPS_PROXY, "http://proxy.local:3128");
		assert.equal(env.UV_CACHE_DIR, "C:\\cache-uv");
		assert.equal(env.UV_NO_PROGRESS, "1");
		assert.equal(env.PYTHONIOENCODING, "utf-8");
		servicio.cancelar();
	});

	it("python -m di add: almacén y proxy sí, claves no", async (t) => {
		const kbol = mkdtempSync(path.join(tmpdir(), "entorno-di-"));
		t.after(() => rmSync(kbol, { recursive: true, force: true }));
		const di = path.join(kbol, "tools", "di");
		mkdirSync(path.join(di, ".venv"), { recursive: true });
		writeFileSync(path.join(di, ".venv", "pyvenv.cfg"), "home = x");
		const llamadas = espiar(t, () => hijoInerte());
		await runIncorporar("C:\\x.pdf", { kbolDir: kbol, almacen: "C:\\mi-almacen", uv: UV_FALSO, timeoutMs: 60000 }, new AbortController().signal).catch(() => {});
		assert.equal(llamadas.length, 1);
		const { env } = llamadas[0]!;
		assertEntornoSeguro(env, "di add");
		assert.equal(env.KBOL_STORE, "C:\\mi-almacen");
		assert.equal(env.HTTPS_PROXY, "http://proxy.local:3128");
	});

	it("parakeet-cli: solo el entorno base", async (t) => {
		const dir = mkdtempSync(path.join(tmpdir(), "entorno-stt-"));
		t.after(() => rmSync(dir, { recursive: true, force: true }));
		const llamadas = espiar(t, () => hijoInerte());
		await parakeetTranscriber({ cli: path.join(dir, "parakeet-cli.exe"), model: path.join(dir, "m.gguf") })(Buffer.alloc(4)).catch(() => {});
		assert.equal(llamadas.length, 1);
		const { env } = llamadas[0]!;
		assertEntornoSeguro(env, "parakeet");
		assert.equal(base(env, "HTTPS_PROXY"), undefined);
		assert.equal(base(env, "UV_CACHE_DIR"), undefined);
	});

	it("taskkill al cancelar un árbol de procesos: solo el entorno base", (t) => {
		const plataforma = Object.getOwnPropertyDescriptor(process, "platform")!;
		Object.defineProperty(process, "platform", { value: "win32" });
		t.after(() => Object.defineProperty(process, "platform", plataforma));
		// En un anfitrion que no es Windows (CI en Linux) no hay SystemRoot que heredar; afterEach restaura el entorno.
		process.env.SystemRoot ??= "C:\\Windows";
		const llamadas = espiar(t, () => hijoInerte());
		killTree({ pid: 4321, kill() {} } as unknown as childProcess.ChildProcess);
		assert.equal(llamadas.length, 1);
		assert.equal(llamadas[0]!.command, "taskkill");
		assertEntornoSeguro(llamadas[0]!.env, "taskkill");
		assert.equal(base(llamadas[0]!.env, "HTTPS_PROXY"), undefined);
	});

	it("uv sync de KBOL en la carcasa (CommonJS)", async (t) => {
		const raiz = mkdtempSync(path.join(tmpdir(), "entorno-kbol-"));
		t.after(() => rmSync(raiz, { recursive: true, force: true }));
		const baseKbol = path.join(raiz, "kbol");
		const dir = kbolGestionado.carpetaDe(baseKbol);
		mkdirSync(dir, { recursive: true });
		writeFileSync(path.join(dir, "pyproject.toml"), '[project]\nname = "kbol"\n');
		const llamadas = espiar(t, () => hijoInerte());
		await kbolGestionado.prepararKbol({ base: baseKbol, uv: UV_FALSO, log: () => {} });
		const sync = llamadas.find((l) => l.command === UV_FALSO);
		assert.ok(sync, "uv sync lanzado");
		assertEntornoSeguro(sync.env, "uv sync (kbol)");
		assert.equal(sync.env.HTTPS_PROXY, "http://proxy.local:3128");
		assert.equal(sync.env.UV_NO_PROGRESS, "1");
	});
});
