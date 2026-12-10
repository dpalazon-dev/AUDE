/**
 * Runs the offline tutor bench against real models. Manual only: it is never run in CI.
 *
 *   npx tsx bench/tutor/run.ts [--cases <file|folder>] [--case <id>[,<id>]] [--reps 5] [--concurrency 3]
 *     [--out <folder>] [--datos <app data folder>] [--tutor provider/id[:level]] [--judge provider/id] [--learner provider/id]
 *
 * Without --tutor the tutor uses the strong model slot of the app settings, and the judge and the simulated learner use
 * the cheap slot. --datos points at the app's data folder (settings and keys), as LH_DATA_DIR does for the app.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}
function positive(name: string, fallback: number): number {
  const value = Number(arg(name) ?? fallback);
  if (!Number.isInteger(value) || value < 1) { console.error(`--${name} must be a positive integer`); process.exit(2); }
  return value;
}

// The app's paths resolve when its modules load, so the data folder is fixed before importing them.
const datos = arg('datos');
if (datos) process.env.LH_DATA_DIR = path.resolve(datos);

const { runBench } = await import('./bench.ts');
const { parseCases } = await import('./cases.ts');
const { resolveModels } = await import('./models.ts');
const { renderMarkdown } = await import('./report.ts');
const { crearInferenciaEstudio } = await import('../../src/server/estudio-inferencia.ts');

const here = path.dirname(fileURLToPath(import.meta.url));
const casesPath = path.resolve(arg('cases') ?? path.join(here, 'cases'));
const files = fs.statSync(casesPath).isDirectory() ? fs.readdirSync(casesPath).filter(f => f.endsWith('.json')).sort().map(f => path.join(casesPath, f)) : [casesPath];
const all = parseCases(files.flatMap(f => JSON.parse(fs.readFileSync(f, 'utf8')) as unknown[]));
const wanted = arg('case')?.split(',').map(s => s.trim()).filter(Boolean);
const cases = wanted ? all.filter(c => wanted.includes(c.id)) : all;
if (cases.length === 0) { console.error(`No cases selected (available: ${all.map(c => c.id).join(', ')})`); process.exit(2); }
if (wanted) for (const id of wanted) if (!all.some(c => c.id === id)) { console.error(`Unknown case "${id}"`); process.exit(2); }

const out = path.resolve(arg('out') ?? path.join(os.tmpdir(), 'aude-tutor-bench', new Date().toISOString().replace(/[:.]/g, '-')));
fs.mkdirSync(out, { recursive: true });
const abort = new AbortController();
process.on('SIGINT', () => abort.abort());
const inference = crearInferenciaEstudio({ signal: abort.signal, dataDirectory: out });
const catalog = await inference.inference.catalog();
const models = resolveModels(catalog.slots ?? {}, { tutor: arg('tutor'), judge: arg('judge'), learner: arg('learner') });
const reps = positive('reps', 5);
const concurrency = positive('concurrency', 3);

console.log(`Running ${cases.length} case(s) x ${reps} repetition(s), concurrency ${concurrency}. Report folder: ${out}`);
const report = await runBench({ cases, reps, models, client: inference.inference, concurrency, signal: abort.signal, progress: line => console.log(line) });
fs.writeFileSync(path.join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(path.join(out, 'report.md'), renderMarkdown(report));
console.log(`Report written to ${path.join(out, 'report.md')} (full transcripts in report.json)`);
process.exit(0);
