/**
 * Measures retrieval against the learner's bench before considering embeddings.
 *
 *   npx tsx scripts/evaluar-recuperacion.ts --datos <datos de Estudio> [--kb <Learning>] [--almacen <dir>] [--k 5]
 *
 * The bench lives in `<Learning>/evaluacion/preguntas.json`: [{ "pregunta": "...", "esperados": ["FACT-…", "documento:<id>#<key>"] }].
 */
import fs from 'node:fs';
import path from 'node:path';
import { documentConfig } from '../src/estudio/documents/incorporar.ts';
import { createKbSearch } from '../src/estudio/kb/corpus.ts';
import { evaluate, parseBench } from '../src/estudio/kb/eval.ts';
import { kbConfig, openKbRepo } from '../src/estudio/kb/repo.ts';
import { openStudyStore } from '../src/estudio/study/store.ts';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

const datos = arg('datos');
if (!datos) { console.error('Falta --datos <carpeta de datos de Estudio>'); process.exit(2); }
const kbDir = arg('kb') ?? kbConfig().kbDir;
const almacen = arg('almacen') ?? documentConfig().almacen;
const k = Number(arg('k') ?? 5);

const study = openStudyStore(path.join(datos, 'study'));
const repo = openKbRepo({ ...kbConfig(), kbDir }, () => new Date().toISOString());
const bench = parseBench(JSON.parse(fs.readFileSync(path.join(kbDir, 'evaluacion', 'preguntas.json'), 'utf8')));
const search = createKbSearch({ records: () => repo.list(), documents: () => study.listDocuments(), almacen });
const report = evaluate((q, kk) => search.search(q.pregunta, { k: kk, ...(q.entidad ? { entidad: q.entidad } : {}) }), bench, k);
console.log(JSON.stringify(report, null, 2));
