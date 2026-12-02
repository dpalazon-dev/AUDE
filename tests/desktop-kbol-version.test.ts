/** Qué KBOL usa la app: la carcasa lee carpeta, commit y versiones sin lanzar
 * procesos (electron/kbol-version.cjs). Carpetas temporales con un `.git` de
 * mentira: nunca se toca el KBOL de quien estudia. */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const require = createRequire(import.meta.url);
type Descripcion = { dir: string; existe: boolean; commit: string | null; kbol: string | null; di: string | null };
const { describirKbol, lineaKbol } = require("../electron/kbol-version.cjs") as {
	describirKbol(dir: string): Descripcion;
	lineaKbol(d: Descripcion): string;
};

const A = "cfbb3cd7f59bd623a02b58224efcd6c225fe1330";
const B = "1111111111111111111111111111111111111111";
let raiz: string;

function escribir(archivo: string, texto: string) {
	mkdirSync(path.dirname(archivo), { recursive: true });
	writeFileSync(archivo, texto);
}

/** Un checkout con pyproject de kbol y de tools/di. */
function checkout(nombre: string): string {
	const dir = path.join(raiz, nombre);
	escribir(path.join(dir, "pyproject.toml"), '[build-system]\nrequires = ["x"]\nversion = "no"\n\n[project]\nname = "kbol"\nversion = "0.13.0"\n\n[tool.x]\nversion = "9"\n');
	escribir(path.join(dir, "tools", "di", "pyproject.toml"), '[project]\nname = "di"\nversion = "0.3.0"\n');
	return dir;
}

before(() => { raiz = mkdtempSync(path.join(tmpdir(), "lh-kbol-")); });
after(() => rmSync(raiz, { recursive: true, force: true }));

describe("describirKbol", () => {
	it("rama con referencia suelta: commit y las versiones de [project] de kbol y de tools/di", () => {
		const dir = checkout("suelta");
		escribir(path.join(dir, ".git", "HEAD"), "ref: refs/heads/main\n");
		escribir(path.join(dir, ".git", "refs", "heads", "main"), `${A}\n`);
		assert.deepEqual(describirKbol(dir), { dir, existe: true, commit: A, kbol: "0.13.0", di: "0.3.0" });
		assert.equal(lineaKbol(describirKbol(dir)), `kbol: ${dir} commit cfbb3cd7f59b kbol 0.13.0 di 0.3.0`);
	});

	it("un KBOL anterior a 0.13 (el de los comandos en español) se avisa en la línea", () => {
		const dir = checkout("antiguo");
		writeFileSync(path.join(dir, "pyproject.toml"), '[project]\nname = "kbol"\nversion = "0.12.0"\n');
		assert.match(lineaKbol(describirKbol(dir)), /kbol 0\.12\.0 .*necesita KBOL 0\.13 o posterior/);
	});

	it("referencia empaquetada y HEAD separado", () => {
		const empaquetada = checkout("empaquetada");
		escribir(path.join(empaquetada, ".git", "HEAD"), "ref: refs/heads/main\n");
		escribir(path.join(empaquetada, ".git", "packed-refs"), `# pack-refs with: peeled\n${B} refs/heads/otra\n${A} refs/heads/main\n`);
		assert.equal(describirKbol(empaquetada).commit, A);
		const separado = checkout("separado");
		escribir(path.join(separado, ".git", "HEAD"), `${B}\n`);
		assert.equal(describirKbol(separado).commit, B);
	});

	it("worktree: `.git` es un archivo y la referencia vive en la carpeta común", () => {
		const principal = path.join(raiz, "principal-git");
		escribir(path.join(principal, "refs", "heads", "rama"), `${A}\n`);
		const propia = path.join(principal, "worktrees", "kbol");
		escribir(path.join(propia, "HEAD"), "ref: refs/heads/rama\n");
		escribir(path.join(propia, "commondir"), "../..\n");
		const dir = checkout("worktree");
		escribir(path.join(dir, ".git"), `gitdir: ${propia}\n`);
		assert.equal(describirKbol(dir).commit, A);
	});

	it("lo que no puede leer queda en null, y una carpeta que no existe lo dice", () => {
		const vacia = path.join(raiz, "vacia");
		mkdirSync(vacia);
		assert.deepEqual(describirKbol(vacia), { dir: vacia, existe: true, commit: null, kbol: null, di: null });
		assert.equal(lineaKbol(describirKbol(vacia)), `kbol: ${vacia} commit desconocido kbol ? di ?`);
		const falta = path.join(raiz, "no-hay");
		assert.equal(describirKbol(falta).existe, false);
		assert.match(lineaKbol(describirKbol(falta)), /no existe/);
	});
});
