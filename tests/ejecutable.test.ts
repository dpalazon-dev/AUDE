/** git y uv por ruta absoluta (H10). Carpetas temporales con ejecutables de mentira: lo que se prueba es la búsqueda en PATH
 * y que un nombre sin ruta no llegue nunca a `spawn`; el único límite externo simulado es `child_process.spawn`. */
import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, before, describe, it, mock } from "node:test";
import { buscarEjecutable, ejecutableOPorNombre } from "../src/core/ejecutable.ts";
import { comprobarKbol, gitAbsoluto } from "../src/estudio/kbol-requisitos.ts";
import { documentConfig } from "../src/estudio/documents/incorporar.ts";
import { kbConfig, openKbRepo } from "../src/estudio/kb/repo.ts";

const require = createRequire(import.meta.url);
const { enElPath } = require("../electron/herramientas.cjs") as { enElPath(nombre: string, env: Record<string, string | undefined>): string | null };

const exe = (nombre: string) => (process.platform === "win32" ? `${nombre}.exe` : nombre);
let raiz: string;
const dir = (nombre: string) => { const d = path.join(raiz, nombre); mkdirSync(d, { recursive: true }); return d; };
const tocar = (carpeta: string, archivo: string) => {
	const ruta = path.join(carpeta, archivo);
	writeFileSync(ruta, "");
	chmodSync(ruta, 0o755);
	return ruta;
};
const conPath = (...entradas: string[]) => ({ PATH: entradas.join(path.delimiter), PATHEXT: ".COM;.EXE;.BAT;.CMD" });

before(() => { raiz = mkdtempSync(path.join(tmpdir(), "ejecutable-")); });
after(() => rmSync(raiz, { recursive: true, force: true }));
afterEach(() => mock.restoreAll());

describe("buscarEjecutable (servidor) y enElPath (carcasa)", () => {
	for (const [nombre, buscar] of [["servidor", buscarEjecutable], ["carcasa", enElPath]] as const) {
		it(`${nombre}: encuentra el ejecutable por su ruta absoluta`, () => {
			const real = tocar(dir(`${nombre}-real`), exe("git"));
			assert.equal(buscar("git", conPath(path.dirname(real))), real);
			assert.ok(path.isAbsolute(buscar("git", conPath(path.dirname(real)))!));
		});

		it(`${nombre}: ignora un git en el directorio actual, las entradas relativas, las vacías y «.»`, () => {
			const planta = dir(`${nombre}-planta`);
			tocar(planta, exe("git"));
			const real = tocar(dir(`${nombre}-bueno`), exe("git"));
			const anterior = process.cwd();
			process.chdir(planta);
			try {
				const relativa = path.relative(planta, path.dirname(real)); // una entrada RELATIVA que sí llevaría a un git
				const env = conPath("", ".", path.basename(planta), relativa, path.dirname(real));
				assert.equal(buscar("git", env), real, "solo vale la entrada absoluta");
				assert.equal(buscar("git", conPath("", ".", relativa)), null, "sin entradas absolutas no hay resultado, aunque haya un git en el directorio actual");
			} finally { process.chdir(anterior); }
		});

		it(`${nombre}: sin el ejecutable en PATH, o sin PATH, devuelve null`, () => {
			assert.equal(buscar("git", conPath(dir(`${nombre}-vacio`))), null);
			assert.equal(buscar("git", {}), null);
		});

		it(`${nombre}: gana la primera entrada de PATH que lo tiene`, () => {
			const primero = tocar(dir(`${nombre}-1`), exe("uv"));
			tocar(dir(`${nombre}-2`), exe("uv"));
			assert.equal(buscar("uv", conPath(path.dirname(primero), path.join(raiz, `${nombre}-2`))), primero);
		});
	}

	it("en Windows respeta PATHEXT pero solo acepta .exe y .com: un git.cmd no se lanza con spawn", { skip: process.platform !== "win32" }, () => {
		const soloCmd = dir("pathext-cmd");
		tocar(soloCmd, "git.cmd");
		const conExe = tocar(dir("pathext-exe"), "git.exe");
		for (const buscar of [buscarEjecutable, enElPath]) {
			assert.equal(buscar("git", conPath(soloCmd, path.dirname(conExe))), conExe, "salta el .cmd y sigue");
			assert.equal(buscar("git", conPath(soloCmd)), null);
			assert.equal(buscar("git", { Path: path.dirname(conExe), pathext: ".EXE" }), conExe, "las variables se leen sin distinguir mayúsculas");
			assert.equal(buscar("git", { PATH: path.dirname(conExe), PATHEXT: ".CMD;.BAT" }), conExe, "sin ninguna extensión directa en PATHEXT, vale .exe");
		}
	});

	it("una entrada de PATH entre comillas se lee; una sin unidad depende del directorio actual y se ignora", { skip: process.platform !== "win32" }, () => {
		const real = tocar(dir("comillas"), "uv.exe");
		assert.equal(buscarEjecutable("uv", conPath(`"${path.dirname(real)}"`)), real);
		assert.equal(buscarEjecutable("uv", conPath(path.dirname(real).slice(2))), null);
	});

	it("las dos implementaciones coinciden", () => {
		const a = tocar(dir("paridad-a"), exe("git"));
		const b = tocar(dir("paridad-b"), exe("uv"));
		for (const env of [conPath(path.dirname(a), path.dirname(b)), conPath(".", path.dirname(b)), conPath(dir("paridad-c")), {}]) {
			for (const nombre of ["git", "uv", "nada"]) assert.equal(enElPath(nombre, env), buscarEjecutable(nombre, env), `${nombre} en ${JSON.stringify(env)}`);
		}
	});
});

describe("valores por defecto del servidor", () => {
	it("el valor fijado manda; si no, el de PATH en ruta absoluta; si no, el nombre", () => {
		const delPath = tocar(dir("defecto"), exe("uv"));
		const env = conPath(path.dirname(delPath));
		assert.equal(ejecutableOPorNombre("uv", "C:/fijado/uv.exe", env), "C:/fijado/uv.exe");
		assert.equal(ejecutableOPorNombre("uv", undefined, env), delPath);
		assert.equal(ejecutableOPorNombre("uv", undefined, {}), "uv");
	});

	it("kbConfig y documentConfig resuelven uv y git del PATH a su ruta absoluta", () => {
		const carpeta = dir("config");
		const uv = tocar(carpeta, exe("uv"));
		const git = tocar(carpeta, exe("git"));
		const env = conPath(carpeta) as unknown as NodeJS.ProcessEnv;
		assert.deepEqual([kbConfig(env, "C:/home").uv, kbConfig(env, "C:/home").git, documentConfig(env, "C:/home").uv], [uv, git, uv]);
		// Lo que fija la carcasa (ESTUDIO_UV, ESTUDIO_GIT) sigue ganando.
		assert.equal(kbConfig({ ...env, ESTUDIO_UV: "C:/app/uv.exe", ESTUDIO_GIT: "C:/app/git.exe" } as unknown as NodeJS.ProcessEnv, "C:/home").uv, "C:/app/uv.exe");
	});
});

describe("sin ejecutable, un error claro y ningún lanzamiento por nombre", () => {
	it("uv sin ruta: comprobarKbol lo dice antes de lanzar nada", () => {
		assert.throws(() => comprobarKbol("Guardar", { kbolDir: "C:/KBOL", uv: "uv" }, ".", () => true),
			(e: Error) => /Guardar necesita KBOL y uv\. Falta uv \(no está en el PATH ni lo fija rutas\.json\)/.test(e.message) && /rutas\.json/.test(e.message));
	});

	it("git sin ruta: gitAbsoluto falla con la guía; con ruta, la devuelve", () => {
		assert.throws(() => gitAbsoluto("git"), /No encuentro git\. El instalador de Aude lleva uno/);
		const ruta = path.resolve("/x/git.exe");
		assert.equal(gitAbsoluto(ruta), ruta);
	});

	it("un git plantado en la carpeta de la base no se ejecuta: ni spawn ni efecto", async () => {
		const kbDir = dir("base-plantada");
		const marca = path.join(kbDir, "ejecutado.txt");
		// Un «git» que dejaría una marca si alguien lo lanzara, en la carpeta donde corre el hijo.
		writeFileSync(path.join(kbDir, exe("git")), process.platform === "win32" ? "MZ" : `#!/bin/sh\necho x > "${marca}"\n`);
		chmodSync(path.join(kbDir, exe("git")), 0o755);
		const lanzados: string[] = [];
		mock.method(childProcess, "spawn", ((comando: string) => { lanzados.push(comando); throw new Error("no debía lanzarse"); }) as never);
		const repo = openKbRepo({ kbDir, kbolDir: kbDir, uv: path.resolve("/x/uv.exe"), git: "git" }, () => "2026-11-11T10:00:00.000Z");
		await assert.rejects(repo.ensureInitialized(), /No encuentro git/);
		assert.deepEqual(lanzados, [], "ningún spawn, ni por nombre ni de otra forma");
		assert.equal(existsSync(marca), false);
	});
});
