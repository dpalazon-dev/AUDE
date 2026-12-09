import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { comprobarDocling, createDoclingService, doclingPreparado, faseDeUv } from '../src/estudio/docling.ts';
import { DOCLING_TEMA, FALTA_DOCLING } from '../src/core/docling-estado.ts';
import { UV_FALSO } from './estudio-kb-fixtures.ts';

const realSpawn = childProcess.spawn;

interface Fixture { kbol: string; di: string; avisos: string[]; llamadas: { command: string; args: string[]; cwd?: string }[]; service: ReturnType<typeof createDoclingService>; estadoKbol: string }

/**
 * El proceso externo (uv) se sustituye por un script de Node que escribe líneas como uv y termina; `comportamiento`
 * dice cómo. `taskkill`, con el que se cancela el árbol de procesos en Windows, mata de verdad al falso.
 */
function preparar(t: TestContext, comportamiento: { codigo?: number; lineas?: string[]; colgado?: boolean }): Fixture {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-docling-'));
  t.after(() => fs.rmSync(raiz, { recursive: true, force: true }));
  const kbol = path.join(raiz, 'KBOL');
  const di = path.join(kbol, 'tools', 'di');
  fs.mkdirSync(di, { recursive: true });
  const estadoKbol = path.join(raiz, 'estado.json');
  fs.writeFileSync(estadoKbol, JSON.stringify({ estado: 'listo' }));
  const script = path.join(raiz, 'uv-falso.mjs');
  const codigo = comportamiento.codigo ?? 0;
  const colgado = comportamiento.colgado ?? false;
  fs.writeFileSync(script, [
    "import fs from 'node:fs';",
    `for (const l of ${JSON.stringify(comportamiento.lineas ?? [])}) process.stderr.write(l + String.fromCharCode(10));`,
    `if (${codigo} === 0 && !${colgado}) { fs.mkdirSync('.venv', { recursive: true }); fs.writeFileSync('.venv/pyvenv.cfg', 'home = x'); }`,
    `if (${colgado}) setInterval(() => {}, 1000); else process.exit(${codigo});`,
  ].join(String.fromCharCode(10)));
  const llamadas: Fixture['llamadas'] = [];
  const falso = (command: string, args: string[], options: childProcess.SpawnOptions) => {
    if (command === 'taskkill') { try { process.kill(Number(args[1])); } catch { /* ya había terminado */ } return realSpawn(process.execPath, ['-e', '']); }
    llamadas.push({ command, args, cwd: options.cwd as string });
    return realSpawn(process.execPath, [script], options);
  };
  t.mock.method(childProcess, 'spawn', falso as never);
  const avisos: string[] = [];
  const controller = new AbortController();
  t.after(() => controller.abort());
  const service = createDoclingService({ kbolDir: kbol, uv: UV_FALSO, kbolEstado: estadoKbol }, { avisar: tema => avisos.push(tema), signal: controller.signal });
  return { kbol, di, avisos, llamadas, service, estadoKbol };
}

const esperar = async (condicion: () => boolean, ms = 8000) => {
  const fin = Date.now() + ms;
  while (!condicion()) { if (Date.now() > fin) throw new Error('la condición no llegó'); await new Promise(r => setTimeout(r, 20)); }
};

const entornoSincronizado = (di: string) => {
  fs.mkdirSync(path.join(di, '.venv'), { recursive: true });
  fs.writeFileSync(path.join(di, '.venv', 'pyvenv.cfg'), 'home = x');
};

test('sin entorno en tools/di está «falta»; con uno que alguien sincronizó a mano, «listo»; una preparación a medias no cuenta', t => {
  const f = preparar(t, {});
  assert.equal(doclingPreparado(f.kbol), false);
  const e = f.service.estado();
  assert.deepEqual({ estado: e.estado, puede: e.puede, mensaje: e.mensaje }, { estado: 'falta', puede: true, mensaje: null });
  entornoSincronizado(f.di);
  assert.equal(f.service.estado().estado, 'listo');
  fs.writeFileSync(path.join(f.di, '.aude-preparando'), 'x');
  assert.equal(f.service.estado().estado, 'falta');
  fs.rmSync(path.join(f.di, '.aude-preparando'), { force: true });
  assert.equal(f.service.estado().estado, 'listo');
  fs.writeFileSync(path.join(f.di, '.harnessacademico-preparando'), 'x');
  assert.equal(f.service.estado().estado, 'falta', 'la marca de antes del cambio de nombre también cuenta como a medias');
});

test('preparar ejecuta `uv sync --locked --no-dev` en tools/di, avisa de cada cambio y termina en «listo»', async t => {
  const f = preparar(t, { lineas: ['Using CPython 3.12.13', 'Resolved 134 packages in 2ms', 'Downloading torch (2.4MiB)', 'Prepared 102 packages in 12s', 'Installed 112 packages in 300ms'] });
  const inicial = f.service.preparar();
  assert.equal(inicial.estado, 'preparando');
  assert.equal(inicial.puede, false);
  assert.deepEqual(f.llamadas.map(l => [l.command, l.args, l.cwd]), [[UV_FALSO, ['sync', '--locked', '--no-dev'], f.di]]);
  assert.ok(fs.existsSync(path.join(f.di, '.aude-preparando')), 'mientras dura, una marca dice que el entorno está a medias');
  await esperar(() => f.service.estado().estado === 'listo');
  assert.ok(f.avisos.length >= 2 && f.avisos.every(a => a === DOCLING_TEMA));
  assert.equal(fs.existsSync(path.join(f.di, '.aude-preparando')), false);
});

test('mientras prepara muestra la fase en español y la última línea de uv', async t => {
  const f = preparar(t, { colgado: true, lineas: ['Resolved 134 packages in 2ms', 'Downloading torch (2.4MiB)'] });
  f.service.preparar();
  await esperar(() => f.service.estado().linea === 'Downloading torch (2.4MiB)');
  const e = f.service.estado();
  assert.equal(e.estado, 'preparando');
  assert.equal(e.fase, 'Descargando paquetes');
  f.service.cancelar();
  await esperar(() => f.service.estado().estado !== 'preparando');
});

test('es idempotente: ya preparándose o ya lista, preparar no lanza otro proceso', async t => {
  const f = preparar(t, { colgado: true });
  f.service.preparar();
  assert.equal(f.service.preparar().estado, 'preparando');
  assert.equal(f.llamadas.length, 1);
  f.service.cancelar();
  await esperar(() => f.service.estado().estado !== 'preparando');
  entornoSincronizado(f.di);
  fs.rmSync(path.join(f.di, '.aude-preparando'), { force: true });
  assert.equal(f.service.preparar().estado, 'listo');
  assert.equal(f.llamadas.length, 1);
});

test('cancelar detiene el proceso, deja Docling «falta» sin error y se puede reanudar', async t => {
  const f = preparar(t, { colgado: true });
  f.service.preparar();
  assert.equal(f.service.cancelar().fase, 'Cancelando…');
  await esperar(() => f.service.estado().estado !== 'preparando');
  const e = f.service.estado();
  assert.deepEqual({ estado: e.estado, mensaje: e.mensaje, puede: e.puede }, { estado: 'falta', mensaje: null, puede: true });
  assert.equal(doclingPreparado(f.kbol), false, 'la marca de preparación a medias sigue: no se da por preparado');
  f.service.preparar();
  assert.equal(f.llamadas.length, 2);
  f.service.cancelar();
  await esperar(() => f.service.estado().estado !== 'preparando');
});

test('si uv falla, el estado es «error» con las últimas líneas, y preparar de nuevo reintenta', async t => {
  const f = preparar(t, { codigo: 2, lineas: ['Resolved 134 packages', 'error: Failed to download torch', 'Caused by: network unreachable'] });
  f.service.preparar();
  await esperar(() => f.service.estado().estado === 'error');
  const e = f.service.estado();
  assert.match(e.mensaje!, /código 2/);
  assert.match(e.mensaje!, /network unreachable/);
  assert.equal(e.puede, true);
  assert.equal(f.service.preparar().estado, 'preparando');
  assert.equal(f.llamadas.length, 2);
  await esperar(() => f.service.estado().estado === 'error');
});

test('si KBOL no está listo no se puede preparar: el estado lo explica y preparar lanza sin ejecutar nada', t => {
  const f = preparar(t, {});
  fs.writeFileSync(f.estadoKbol, JSON.stringify({ estado: 'preparando', fase: 'descargando KBOL 0.13.0' }));
  const e = f.service.estado();
  assert.equal(e.estado, 'falta');
  assert.equal(e.puede, false);
  assert.match(e.mensaje!, /preparando KBOL/);
  assert.throws(() => f.service.preparar(), /preparando KBOL/);
  assert.equal(f.llamadas.length, 0);
  assert.throws(() => comprobarDocling({ kbolDir: f.kbol, uv: UV_FALSO, kbolEstado: f.estadoKbol }), /preparando KBOL/);
});

test('comprobarDocling pide preparar la lectura de PDF, con su tamaño, cuando falta el entorno', t => {
  const f = preparar(t, {});
  assert.throws(() => comprobarDocling({ kbolDir: f.kbol, uv: UV_FALSO }), (e: Error) => e.message.startsWith(FALTA_DOCLING) && /370 MB/.test(e.message) && /1,3 GB/.test(e.message));
  entornoSincronizado(f.di);
  assert.doesNotThrow(() => comprobarDocling({ kbolDir: f.kbol, uv: UV_FALSO }));
});

test('faseDeUv traduce lo que escribe uv a una fase que entiende quien no sabe qué es uv', () => {
  assert.equal(faseDeUv('Downloading cpython-3.12.13-windows-x86_64-none (download)'), 'Descargando Python');
  assert.equal(faseDeUv('Resolved 134 packages in 1ms'), 'Preparando el entorno');
  assert.equal(faseDeUv('Downloading torch (2.4MiB)'), 'Descargando paquetes');
  assert.equal(faseDeUv('Downloading python-dateutil (200KiB)'), 'Descargando paquetes');
  assert.equal(faseDeUv('Installed 112 packages in 300ms'), 'Instalando paquetes');
  assert.equal(faseDeUv('algo que uv no suele decir'), null);
});
