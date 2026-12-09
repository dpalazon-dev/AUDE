import childProcess from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { openKbRepo, type KbRepo } from '../src/estudio/kb/repo.ts';

const realSpawn = childProcess.spawn;

/**
 * El uv de mentira: una ruta ABSOLUTA que existe. El código ya no lanza `uv` por nombre (H10) ni acepta un nombre sin ruta, así que
 * las pruebas dan una ruta de verdad (un archivo vacío en una carpeta temporal) y el espía de `spawn` la reconoce por ella.
 */
export const UV_FALSO = (() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-uv-falso-'));
  const ruta = path.join(dir, process.platform === 'win32' ? 'uv.exe' : 'uv');
  fs.writeFileSync(ruta, '');
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  return ruta;
})();

/**
 * Replaces only `uv` (KBOL's validator, the external boundary) with a script that prints KBOL's envelope;
 * git runs for real. A record whose text contains `INVALIDO` is rejected, like a schema error.
 */
export function fakeKbol(t: TestContext): { calls: string[][] } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-fakekbol-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const script = path.join(dir, 'kbol.mjs');
  fs.writeFileSync(script, `
    import fs from 'node:fs';
    // The public CLI: kbol validate --mode proposal FILE. Anything else is not a command of KBOL 0.13.
    const args = process.argv.slice(2);
    const file = args.at(-1);
    if (args.slice(0, 5).join(' ') !== 'run --no-sync kbol validate --mode' || args[5] !== 'proposal') { process.stderr.write('unknown command: ' + args.join(' ')); process.exit(2); }
    const bad = fs.readFileSync(file, 'utf8').includes('INVALIDO');
    process.stdout.write(JSON.stringify({ operation: 'validate', result: { state: bad ? 'failed' : 'completed', errors: bad ? [{ code: 'INVALID_SCHEMA', path: '/', message: 'field not declared: INVALIDO', severity: 'error' }] : [] } }));
  `);
  const calls: string[][] = [];
  const fake = (command: string, args: string[], options: childProcess.SpawnOptions) => {
    if (command !== UV_FALSO) return realSpawn(command, args, options);
    calls.push(args);
    return realSpawn(process.execPath, [script, ...args], { ...options, cwd: dir });
  };
  t.mock.method(childProcess, 'spawn', fake as never);
  return { calls };
}

export async function tempKb(t: TestContext): Promise<KbRepo> {
  const kbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-kb-'));
  t.after(() => fs.rmSync(kbDir, { recursive: true, force: true }));
  const repo = openKbRepo({ kbDir, kbolDir: kbDir, uv: UV_FALSO }, () => '2026-11-11T10:00:00.000Z');
  await repo.ensureInitialized();
  return repo;
}
