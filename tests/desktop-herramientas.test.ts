/** Qué uv, qué git y qué gancho usa el compilado (electron/herramientas.cjs): carpetas temporales con ejecutables de
 * mentira; solo lee el disco, nunca lanza nada. */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const require = createRequire(import.meta.url);
type Resultado = { entorno: Record<string, string>; uv: { ruta: string | null; origen: string }; git: { ruta: string | null; origen: string } };
const { resolverHerramientas } = require("../electron/herramientas.cjs") as {
	resolverHerramientas(o: { env: Record<string, string | undefined>; empaquetada: boolean; recursos: string; raiz: string; fijadas?: Record<string, string> }): Resultado;
};

const exe = (nombre: string) => (process.platform === "win32" ? `${nombre}.exe` : nombre);
let raiz: string, recursos: string, repo: string, sistema: string;

function tocar(archivo: string) {
	mkdirSync(path.dirname(archivo), { recursive: true });
	writeFileSync(archivo, "");
	return archivo;
}

before(() => {
	raiz = mkdtempSync(path.join(tmpdir(), "herramientas-"));
	recursos = path.join(raiz, "resources");
	repo = path.join(raiz, "repo");
	sistema = path.join(raiz, "sistema");
	tocar(path.join(recursos, "tools", "uv", exe("uv")));
	tocar(path.join(recursos, "tools", "git", "cmd", exe("git")));
	tocar(path.join(recursos, "conocimiento", "pre-commit"));
	tocar(path.join(repo, "scripts", "conocimiento", "pre-commit"));
});
after(() => rmSync(raiz, { recursive: true, force: true }));

const resolver = (opciones: Partial<Parameters<typeof resolverHerramientas>[0]> = {}) =>
	resolverHerramientas({ env: {}, empaquetada: true, recursos, raiz: repo, ...opciones });

describe("uv", () => {
	it("instalada y sin nada fijado, usa el del instalador", () => {
		const r = resolver();
		assert.equal(r.entorno.ESTUDIO_UV, path.join(recursos, "tools", "uv", exe("uv")));
		assert.equal(r.uv.origen, "instalador");
	});
	it("lo que fija rutas.json (o ESTUDIO_UV) gana al del instalador", () => {
		const fijado = tocar(path.join(sistema, "otro", exe("uv")));
		const conRutas = resolver({ fijadas: { ESTUDIO_UV: fijado } });
		assert.equal(conRutas.entorno.ESTUDIO_UV, fijado);
		assert.match(conRutas.uv.origen, /rutas\.json/);
		assert.equal(resolver({ env: { ESTUDIO_UV: fijado } }).entorno.ESTUDIO_UV, fijado);
	});
	it("si el instalador no lo trae y no hay uv en el PATH, no fija nada", () => {
		const r = resolver({ recursos: path.join(raiz, "vacio") });
		assert.equal("ESTUDIO_UV" in r.entorno, false);
		assert.equal(r.uv.origen, "PATH");
	});
	it("si el instalador no lo trae, fija la ruta ABSOLUTA del uv del PATH (H10)", () => {
		const delPath = tocar(path.join(sistema, "uvbin", exe("uv")));
		const r = resolver({ recursos: path.join(raiz, "vacio"), env: { PATH: path.dirname(delPath) } });
		assert.equal(r.entorno.ESTUDIO_UV, delPath);
		assert.equal(r.uv.origen, "PATH");
	});
	it("un uv fijado como nombre sin ruta se resuelve a su ruta absoluta en el PATH", () => {
		const delPath = tocar(path.join(sistema, "uvbin2", exe("uv")));
		assert.equal(resolver({ env: { ESTUDIO_UV: "uv", PATH: path.dirname(delPath) } }).entorno.ESTUDIO_UV, delPath);
	});
	it("en desarrollo solo vale lo del sistema, aunque haya uno en los recursos", () => {
		assert.equal("ESTUDIO_UV" in resolver({ empaquetada: false }).entorno, false);
	});
});

describe("git", () => {
	it("si el sistema tiene git en el PATH, lo usa, por su ruta absoluta (H10)", () => {
		const delSistema = tocar(path.join(sistema, "bin", exe("git")));
		const r = resolver({ env: { PATH: path.join(sistema, "bin") } });
		assert.equal(r.entorno.ESTUDIO_GIT, delSistema);
		assert.equal(r.git.origen, "PATH");
	});
	it("si no hay git en el PATH, usa el MinGit del instalador", () => {
		const r = resolver({ env: { PATH: path.join(sistema, "sin-git") } });
		assert.equal(r.entorno.ESTUDIO_GIT, path.join(recursos, "tools", "git", "cmd", exe("git")));
		assert.equal(r.git.origen, "instalador");
	});
	it("ESTUDIO_GIT explícito gana a todo", () => {
		assert.equal(resolver({ env: { ESTUDIO_GIT: "C:/mi/git.exe" } }).entorno.ESTUDIO_GIT, "C:/mi/git.exe");
	});
	it("en desarrollo no fija git", () => {
		assert.equal("ESTUDIO_GIT" in resolver({ empaquetada: false, env: { PATH: "" } }).entorno, false);
	});
});

describe("gancho", () => {
	it("instalada, sale de los recursos del paquete; en desarrollo, de scripts/conocimiento", () => {
		assert.equal(resolver().entorno.ESTUDIO_GANCHO, path.join(recursos, "conocimiento", "pre-commit"));
		assert.equal(resolver({ empaquetada: false }).entorno.ESTUDIO_GANCHO, path.join(repo, "scripts", "conocimiento", "pre-commit"));
	});
	it("si el archivo no está, no fija nada; ESTUDIO_GANCHO explícito gana", () => {
		assert.equal("ESTUDIO_GANCHO" in resolver({ recursos: path.join(raiz, "vacio") }).entorno, false);
		assert.equal(resolver({ env: { ESTUDIO_GANCHO: "C:/g" } }).entorno.ESTUDIO_GANCHO, "C:/g");
	});
});
