import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// El gancho real (scripts/conocimiento/pre-commit) sobre un repositorio temporal. KBOL se sustituye por un uv falso,
// que es lo que el gancho ya admite con ESTUDIO_UV: devuelve la salida y el código que se le dejan en una carpeta.
type Variables = Record<string, string | undefined>;
const GANCHO = path.resolve('scripts/conocimiento/pre-commit');

const SIN_CITAS = '{"operation": "citations", "result": {"state": "partial", "rows": [], "count": {"resolved": 0, "broken": 0, "inconsistent": 0, "ambiguous": 0, "uncheckable": 0}}, "warnings": ["no citation found in the folders: are they spelled right?"], "coverage": {"scope": "x", "truncated": false}}';
const CITA_ROTA = '{"operation": "citations", "result": {"state": "partial", "rows": [{"record": "FACT-1", "state": "broken"}], "count": {"resolved": 0, "broken": 1, "inconsistent": 0, "ambiguous": 0, "uncheckable": 0}}, "coverage": {"scope": "x", "truncated": false}}';
const SIN_FUENTES = '{"operation": "integrity", "result": {"state": "partial", "sources": [], "count": {"matches": 0, "altered": 0, "missing": 0, "unchecked": 0}}, "coverage": {"scope": "x:kb", "truncated": false, "records_read": 0, "omitted": 0, "invalid": [], "legacy": 0}}';
const FUENTE_NO_COMPROBADA = '{"operation": "integrity", "result": {"state": "partial", "code": "INTEGRITY_UNCHECKED", "sources": [{"id": "SRC-1", "state": "unchecked"}], "count": {"matches": 0, "altered": 0, "missing": 0, "unchecked": 1}}, "coverage": {"scope": "x:kb", "truncated": false, "records_read": 1, "omitted": 0, "invalid": [], "legacy": 0}}';
const LECTURA_INCOMPLETA = SIN_FUENTES.replace('"invalid": []', '"invalid": ["kb/x.md"]').replace('"truncated": false', '"truncated": true');
// Un árbol con registros en un formato que KBOL no reconoce (el del KBOL en español): todo a cero, sin inválidos, pero con omitidos.
const REGISTROS_OMITIDOS = SIN_FUENTES.replace('"records_read": 0, "omitted": 0', '"records_read": 0, "omitted": 3');

const UV_FALSO = `#!/bin/sh
# uv falso: $1 run, $2 --no-sync, $3 kbol, $4 operación, $7 ruta del registro (solo validate).
d="$KBOL_FALSO"
echo "$4" >> "$d/llamadas.log"
[ "$4" = validate ] && head -n 1 "$7" >> "$d/validados.log"
[ -f "$d/$4.salida" ] && cat "$d/$4.salida"
exit "$(cat "$d/$4.codigo" 2>/dev/null || echo 0)"
`;

interface Entorno {
	repo: string;
	falso: string;
	respuesta(operacion: string, codigo: number, salida?: string): void;
	llamadas(): string[];
	validados(): string[];
	/** Prepara y confirma `kb/<nombre>`; devuelve el resultado de git commit. */
	commit(nombre: string, extra?: Variables): { status: number | null; stderr: string };
}

function crear(t: TestContext): Entorno {
	const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'pre-commit-'));
	t.after(() => fs.rmSync(raiz, { recursive: true, force: true }));
	const repo = path.join(raiz, 'conocimiento');
	const falso = path.join(raiz, 'falso');
	for (const carpeta of [repo, falso, path.join(raiz, 'almacen'), path.join(raiz, 'kbol')]) fs.mkdirSync(carpeta);
	const uv = path.join(falso, 'uv-falso');
	fs.writeFileSync(uv, UV_FALSO, { mode: 0o755 });
	const entorno = (extra: Variables = {}) => ({
		...process.env, ESTUDIO_UV: uv, ESTUDIO_KBOL_DIR: path.join(raiz, 'kbol'), KBOL_ALMACEN: path.join(raiz, 'almacen'), KBOL_FALSO: falso,
		GIT_AUTHOR_NAME: 'David', GIT_AUTHOR_EMAIL: 'david@example.com', GIT_COMMITTER_NAME: 'David', GIT_COMMITTER_EMAIL: 'david@example.com', ...extra,
	}) as NodeJS.ProcessEnv;
	const git = (args: string[], extra?: Variables) => spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, encoding: 'utf8', env: entorno(extra) });
	assert.equal(git(['init', '-q']).status, 0);
	fs.copyFileSync(GANCHO, path.join(repo, '.git', 'hooks', 'pre-commit'));
	fs.chmodSync(path.join(repo, '.git', 'hooks', 'pre-commit'), 0o755);
	const leer = (nombre: string) => (fs.existsSync(path.join(falso, nombre)) ? fs.readFileSync(path.join(falso, nombre), 'utf8').split('\n').filter(Boolean) : []);
	return {
		repo, falso,
		respuesta(operacion, codigo, salida = '') {
			fs.writeFileSync(path.join(falso, `${operacion}.codigo`), String(codigo));
			fs.writeFileSync(path.join(falso, `${operacion}.salida`), salida);
		},
		llamadas: () => leer('llamadas.log'),
		validados: () => leer('validados.log'),
		commit(nombre, extra) {
			const archivo = path.join(repo, 'kb', 'hechos', nombre);
			fs.mkdirSync(path.dirname(archivo), { recursive: true });
			fs.writeFileSync(archivo, `registro ${nombre}\n`);
			assert.equal(git(['add', '-A']).status, 0);
			const r = git(['commit', '-q', '-m', 'Añade un registro'], extra);
			return { status: r.status, stderr: r.stderr };
		},
	};
}

test('una base sin citas ni fuentes admite el commit aunque kbol salga con 3', t => {
	const e = crear(t);
	e.respuesta('citations', 3, SIN_CITAS);
	e.respuesta('integrity', 3, SIN_FUENTES);
	const r = e.commit('HEC-1.md');
	assert.equal(r.status, 0, r.stderr);
	assert.deepEqual(e.llamadas(), ['validate', 'citations', 'integrity']);
});

test('una cita sin resolver rechaza el commit aunque kbol salga con 3', t => {
	const e = crear(t);
	e.respuesta('citations', 3, CITA_ROTA);
	e.respuesta('integrity', 3, SIN_FUENTES);
	const r = e.commit('HEC-1.md');
	assert.notEqual(r.status, 0);
	assert.match(r.stderr, /kbol citations no termina limpio \(código 3\)/);
});

test('una fuente no comprobada rechaza el commit aunque kbol salga con 3', t => {
	const e = crear(t);
	e.respuesta('citations', 3, SIN_CITAS);
	e.respuesta('integrity', 3, FUENTE_NO_COMPROBADA);
	const r = e.commit('HEC-1.md');
	assert.notEqual(r.status, 0);
	assert.match(r.stderr, /kbol integrity no termina limpio \(código 3\)/);
});

test('una lectura incompleta sin fuentes no cuenta como vacía y rechaza', t => {
	const e = crear(t);
	e.respuesta('citations', 3, SIN_CITAS);
	e.respuesta('integrity', 3, LECTURA_INCOMPLETA);
	assert.notEqual(e.commit('HEC-1.md').status, 0);
});

test('un árbol con registros que KBOL omite (formato no reconocido) no cuenta como vacío y rechaza', t => {
	const e = crear(t);
	e.respuesta('citations', 3, SIN_CITAS);
	e.respuesta('integrity', 3, REGISTROS_OMITIDOS);
	const r = e.commit('HEC-1.md');
	assert.notEqual(r.status, 0);
	assert.match(r.stderr, /kbol integrity no termina limpio \(código 3\)/);
});

test('los códigos 1 y 2 de kbol rechazan siempre, aunque no haya nada que examinar', t => {
	for (const codigo of [1, 2]) {
		const e = crear(t);
		e.respuesta('citations', codigo, SIN_CITAS);
		e.respuesta('integrity', 3, SIN_FUENTES);
		const r = e.commit('HEC-1.md');
		assert.notEqual(r.status, 0, `código ${codigo}`);
		assert.match(r.stderr, new RegExp(`código ${codigo}`));
	}
});

test('un registro con espacios en el nombre se valida entero, no partido por palabras', t => {
	const e = crear(t);
	const r = e.commit('Caso de prueba.md');
	assert.equal(r.status, 0, r.stderr);
	assert.deepEqual(e.validados(), ['registro Caso de prueba.md']);
});

test('un registro con nombre no ASCII se valida con su nombre, sin el entrecomillado de git', t => {
	const e = crear(t);
	const r = e.commit('Información ñandú.md');
	assert.equal(r.status, 0, r.stderr);
	assert.deepEqual(e.validados(), ['registro Información ñandú.md']);
});

test('los commits de la app no se validan a mano, pero pasan citations e integrity', t => {
	const e = crear(t);
	const r = e.commit('HEC-1.md', { GIT_COMMITTER_EMAIL: 'estudio@learning.local' });
	assert.equal(r.status, 0, r.stderr);
	assert.deepEqual(e.validados(), []);
	assert.deepEqual(e.llamadas(), ['citations', 'integrity']);
});

test('un commit que no toca kb/ no llama a kbol', t => {
	const e = crear(t);
	fs.writeFileSync(path.join(e.repo, 'nota.txt'), 'x');
	const git = (...args: string[]) => spawnSync('git', ['-c', 'commit.gpgsign=false', ...args], { cwd: e.repo, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'D', GIT_AUTHOR_EMAIL: 'd@e.com', GIT_COMMITTER_NAME: 'D', GIT_COMMITTER_EMAIL: 'd@e.com' } });
	assert.equal(git('add', '-A').status, 0);
	assert.equal(git('commit', '-q', '-m', 'x').status, 0);
	assert.deepEqual(e.llamadas(), []);
});

test('si uv no existe, el gancho lo dice y rechaza el commit', t => {
	const e = crear(t);
	const r = e.commit('HEC-1.md', { ESTUDIO_UV: path.join(e.falso, 'no-existe') });
	assert.notEqual(r.status, 0);
	assert.match(r.stderr, /no pude ejecutar kbol/);
	assert.doesNotMatch(r.stderr, /KBOL rechaza/);
});
