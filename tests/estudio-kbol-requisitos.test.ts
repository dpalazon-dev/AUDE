import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { comprobarKbol, errorDeGit, errorDeUv, kbolNoListo } from '../src/estudio/kbol-requisitos.ts';

function estadoKbol(t: test.TestContext, estado: object): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-estadokbol-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const archivo = path.join(dir, 'estado.json');
  fs.writeFileSync(archivo, JSON.stringify(estado));
  return archivo;
}

// Una ruta absoluta según el anfitrión: `C:/…` solo lo es en Windows; en POSIX es relativa y `comprobarKbol`/`errorDeUv` la tratan como un uv del PATH.
const uvAbsoluto = path.resolve('/no/uv.exe');
const gitAbsoluto = path.resolve('/x/git.exe');

test('sin KBOL o sin el uv indicado, el error dice qué falta y qué hacer', () => {
  assert.throws(() => comprobarKbol('Incorporar un PDF', { kbolDir: 'C:/no/KBOL', uv: 'uv' }, 'tools', () => false),
    (e: Error) => /Incorporar un PDF necesita KBOL y uv/.test(e.message) && /KBOL en/.test(e.message) && /La app descarga y prepara KBOL sola/.test(e.message));
  assert.throws(() => comprobarKbol('Guardar', { kbolDir: 'C:/KBOL', uv: uvAbsoluto }, '.', f => !String(f).includes('uv.exe')), (e: Error) => e.message.includes(`uv en ${uvAbsoluto}`));
  assert.doesNotThrow(() => comprobarKbol('Guardar', { kbolDir: 'C:/KBOL', uv: uvAbsoluto }, '.', () => true));
});

test('un uv o un git sin ruta que no están en el PATH dan una guía; otros errores no se traducen', () => {
  const enoent = Object.assign(new Error('spawn uv ENOENT'), { code: 'ENOENT' });
  assert.match(errorDeUv('uv', enoent)!, /No encuentro uv en el PATH/);
  assert.equal(errorDeUv(path.resolve('/x/uv.exe'), enoent), null);
  assert.equal(errorDeUv('uv', Object.assign(new Error('x'), { code: 'EACCES' })), null);
  assert.match(errorDeGit('git', enoent)!, /No encuentro git.*lleva uno/);
  assert.equal(errorDeGit(gitAbsoluto, enoent), null);
});

test('la guía ya no manda a clonar ni a ejecutar uv sync a mano: la app prepara KBOL y avisa de rutas.json', () => {
  assert.throws(() => comprobarKbol('Guardar', { kbolDir: 'C:/no/KBOL', uv: 'uv' }, '.', () => false),
    (e: Error) => /rutas\.json/.test(e.message) && /ESTUDIO_KBOL_DIR/.test(e.message) && !/git clone|uv sync/.test(e.message));
});

test('mientras la app prepara su copia de KBOL, o si no pudo, lo dice en vez de culpar a una ruta', t => {
  const preparando = estadoKbol(t, { estado: 'preparando', fase: 'descargando KBOL 0.13.0' });
  assert.match(kbolNoListo(preparando)!, /está preparando KBOL \(descargando KBOL 0\.13\.0\); espera un momento/);
  assert.throws(() => comprobarKbol('Guardar', { kbolDir: 'C:/KBOL', uv: 'uv', kbolEstado: preparando }, '.', () => false), /Guardar necesita KBOL\. La app está preparando KBOL/);
  const error = estadoKbol(t, { estado: 'error', mensaje: 'GitHub respondió 503' });
  assert.match(kbolNoListo(error)!, /no pudo preparar KBOL \(GitHub respondió 503\).*reintentará/);
});

test('con la copia lista, sin archivo de estado o con uno ilegible, solo cuenta lo que hay en el disco', t => {
  assert.equal(kbolNoListo(estadoKbol(t, { estado: 'listo' })), null);
  assert.equal(kbolNoListo(undefined), null);
  assert.equal(kbolNoListo(path.join(os.tmpdir(), 'no-existe', 'estado.json')), null);
  assert.doesNotThrow(() => comprobarKbol('Guardar', { kbolDir: 'C:/KBOL', uv: uvAbsoluto, kbolEstado: estadoKbol(t, { estado: 'listo' }) }, '.', () => true));
});
