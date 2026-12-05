import assert from 'node:assert/strict';
import { test } from 'node:test';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { instalarGancho, kbConfig, openKbRepo } from '../src/estudio/kb/repo.ts';
import { renderRecord } from '../src/estudio/kb/records.ts';
import type { KbEntity } from '../src/estudio/kb/types.ts';
import { UV_FALSO, fakeKbol, tempKb } from './estudio-kb-fixtures.ts';

const entidad = (id: string, nombre: string): KbEntity => ({
  id, type: 'entity', class: 'record', title: nombre, description: `${nombre}.`, scope: 'estudio', author: 'human:ana',
  events: [], sources: [], state: 'proposed', name: nombre, aliases: [], entity_class: 'dataset',
});

const gitLog = (dir: string) => childProcess.execFileSync('git', ['log', '--format=%s'], { cwd: dir, encoding: 'utf8' }).trim().split('\n');

test('initialization creates the layout, the owner records and one commit, and is idempotent', async t => {
  fakeKbol(t);
  const repo = await tempKb(t);
  await repo.ensureInitialized();
  const owner = repo.owner();
  assert.match(owner.persona, /^PER-/);
  assert.match(owner.rol, /^ROLE-/);
  assert.ok(fs.existsSync(path.join(repo.config.kbDir, 'kb', 'hechos')));
  assert.deepEqual(gitLog(repo.config.kbDir), ['Inicia la base de conocimiento de estudio']);
});

test('a valid batch is validated with KBOL, written and committed', async t => {
  const { calls } = fakeKbol(t);
  const repo = await tempKb(t);
  const before = calls.length;
  const sha = await repo.commit([{ path: 'kb/entidades/ENT-1.md', text: renderRecord(entidad('ENT-1', 'AlphaSet'), '# AlphaSet') }], 'Añade AlphaSet');
  assert.match(sha, /^[0-9a-f]{40}$/);
  assert.equal(calls.length - before, 1);
  assert.deepEqual(calls.at(-1)!.slice(0, 5), ['run', '--no-sync', 'kbol', 'validate', '--mode']);
  assert.equal(repo.get('ENT-1')?.header.name, 'AlphaSet');
  assert.equal(gitLog(repo.config.kbDir)[0], 'Añade AlphaSet');
});

test('a batch with one invalid record writes nothing and makes no commit', async t => {
  fakeKbol(t);
  const repo = await tempKb(t);
  await assert.rejects(repo.commit([
    { path: 'kb/entidades/ENT-1.md', text: renderRecord(entidad('ENT-1', 'AlphaSet'), '# AlphaSet') },
    { path: 'kb/entidades/ENT-2.md', text: renderRecord(entidad('ENT-2', 'BetaSet'), '# INVALIDO') },
  ], 'Lote'), /KBOL rechaza el lote.*ENT-2.*field not declared: INVALIDO/s);
  assert.equal(fs.existsSync(path.join(repo.config.kbDir, 'kb/entidades/ENT-1.md')), false);
  assert.deepEqual(gitLog(repo.config.kbDir), ['Inicia la base de conocimiento de estudio']);
});

test('a failed commit restores files already in the repository and commits only its own paths', async t => {
  fakeKbol(t);
  const repo = await tempKb(t);
  const file = { path: 'kb/entidades/ENT-1.md', text: renderRecord(entidad('ENT-1', 'AlphaSet'), '# AlphaSet') };
  await repo.commit([file], 'Añade AlphaSet');
  // The same content again: git has nothing to commit and the batch fails.
  await assert.rejects(repo.commit([file], 'Otra vez'));
  assert.equal(repo.get('ENT-1')?.header.name, 'AlphaSet', 'the committed record is still there');
  fs.writeFileSync(path.join(repo.config.kbDir, 'notas.txt'), 'mío');
  childProcess.execFileSync('git', ['add', 'notas.txt'], { cwd: repo.config.kbDir });
  await repo.commit([{ path: 'kb/entidades/ENT-2.md', text: renderRecord(entidad('ENT-2', 'BetaSet'), '# BetaSet') }], 'Añade BetaSet');
  const changed = childProcess.execFileSync('git', ['show', '--name-only', '--format=', 'HEAD'], { cwd: repo.config.kbDir, encoding: 'utf8' }).trim();
  assert.equal(changed, 'kb/entidades/ENT-2.md');
});

// El gancho pre-commit y el git que lleva el instalador.
const GANCHO = '#!/bin/sh\n# Gancho pre-commit del repositorio de conocimiento (la base KBOL de la app).\ntouch "$(git rev-parse --show-toplevel)/.gancho-ejecutado"\n';
function carpetaTemporal(t: import('node:test').TestContext, prefijo: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefijo));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('kbConfig lee git y el gancho del entorno que pasa la carcasa, y sin ellos usa git del PATH y no instala gancho', () => {
  const con = kbConfig({ ESTUDIO_GIT: 'C:/App/tools/git/cmd/git.exe', ESTUDIO_GANCHO: 'C:/App/conocimiento/pre-commit', ESTUDIO_KBOL_ESTADO: 'C:/k/estado.json' } as unknown as NodeJS.ProcessEnv, 'C:/home');
  assert.equal(con.git, 'C:/App/tools/git/cmd/git.exe');
  assert.equal(con.gancho, 'C:/App/conocimiento/pre-commit');
  assert.equal(con.kbolEstado, 'C:/k/estado.json');
  const sin = kbConfig({} as NodeJS.ProcessEnv, 'C:/home');
  assert.equal(sin.git, 'git');
  assert.equal(sin.gancho, undefined);
  assert.equal(sin.kbolDir, path.join('C:/home', 'KBOL'), 'último recurso documentado: el servidor sin la carcasa');
});

test('instalarGancho instala el de la app, lo actualiza si es suyo, y no toca el que escribió el usuario', t => {
  const kb = carpetaTemporal(t, 'estudio-gancho-');
  fs.mkdirSync(path.join(kb, '.git', 'hooks'), { recursive: true });
  const fuente = path.join(kb, 'origen');
  fs.writeFileSync(fuente, GANCHO.replace(/\n/g, '\r\n'));
  const destino = path.join(kb, '.git', 'hooks', 'pre-commit');
  assert.equal(instalarGancho(kb, fuente), 'instalado');
  assert.equal(fs.readFileSync(destino, 'utf8'), GANCHO, 'siempre con saltos de línea LF: es un script de shell');
  assert.equal(instalarGancho(kb, fuente), 'igual');
  fs.writeFileSync(destino, '#!/bin/bash\n# Gancho pre-commit del repositorio de conocimiento (la base KBOL de la app).\n# una versión anterior\n');
  assert.equal(instalarGancho(kb, fuente), 'actualizado');
  assert.equal(fs.readFileSync(destino, 'utf8'), GANCHO);
  fs.writeFileSync(destino, '#!/bin/sh\necho mío\n');
  assert.equal(instalarGancho(kb, fuente), 'ajeno');
  assert.equal(fs.readFileSync(destino, 'utf8'), '#!/bin/sh\necho mío\n');
});

test('al inicializar la base se instala el gancho antes del primer commit, y se repone en una base ya iniciada', async t => {
  fakeKbol(t);
  const kbDir = carpetaTemporal(t, 'estudio-kb-gancho-');
  const gancho = path.join(carpetaTemporal(t, 'estudio-recursos-'), 'pre-commit');
  fs.writeFileSync(gancho, GANCHO);
  const repo = openKbRepo({ kbDir, kbolDir: kbDir, uv: UV_FALSO, gancho }, () => '2026-11-11T10:00:00.000Z');
  await repo.ensureInitialized();
  assert.equal(fs.readFileSync(path.join(kbDir, '.git', 'hooks', 'pre-commit'), 'utf8'), GANCHO);
  assert.ok(fs.existsSync(path.join(kbDir, '.gancho-ejecutado')), 'el primer commit ya pasó por el gancho');
  fs.rmSync(path.join(kbDir, '.git', 'hooks', 'pre-commit'));
  await repo.ensureInitialized();
  assert.ok(fs.existsSync(path.join(kbDir, '.git', 'hooks', 'pre-commit')));
});

test('sin gancho configurado no se instala ninguno; sin git, el error dice qué falta', async t => {
  fakeKbol(t);
  const repo = await tempKb(t);
  const instalados = fs.readdirSync(path.join(repo.config.kbDir, '.git', 'hooks')).filter(n => !n.endsWith('.sample'));
  assert.deepEqual(instalados, []);
  const kbDir = carpetaTemporal(t, 'estudio-sin-git-');
  const sinGit = openKbRepo({ kbDir, kbolDir: kbDir, uv: UV_FALSO, git: 'git-que-no-existe' }, () => '2026-11-11T10:00:00.000Z');
  await assert.rejects(sinGit.ensureInitialized(), /No encuentro git/);
});
