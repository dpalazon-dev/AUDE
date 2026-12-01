import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { TestContext } from 'node:test';
import type { EstructuraV1 } from '../src/estudio/documents/estructura.ts';

export const ORIGINAL = Buffer.from('%PDF-1.7 fake original');
export const ORIGINAL_SHA = createHash('sha256').update(ORIGINAL).digest('hex');

export function estructura(): EstructuraV1 {
  return {
    profile: 'structure-v1', original_sha256: ORIGINAL_SHA,
    pages: [{ p: 1 }, { p: 2 }],
    units: [
      { key: 'section=1;page=1', pages: [1], text: '1 Introduction\nAnomaly detection in water treatment plants is hard.', title: '1 Introduction', number: '1', path: ['1 Introduction'], part_type: 'introduction', references: ['3'] },
      { key: 'section=1;table=1', pages: [1], text: 'SWaT F1 0.89', caption: 'Table 1: Results on SWaT', path: ['1 Introduction'], part_type: 'introduction' },
      { key: 'section=2;page=2', pages: [2], text: '2 Method\nWe use a graph neural net-\nwork with “attention” over sensors.', title: '2 Method', number: '2', path: ['2 Method'], part_type: 'method', references: [] },
      { key: 'section=2;figure=1', pages: [2], text: 'Figure 1: Architecture', caption: 'Figure 1: Architecture', path: ['2 Method'], part_type: 'method' },
    ],
    references: [{ key: '3', text: 'Goh et al. A dataset to support research in ICS security.', pages: [2], section: 'section=2;page=2' }],
    warnings: [],
  };
}

/** A temporary DI store holding the original and the structure, as `<almacen>/sha256/<hex>`. */
export function tempAlmacen(t: TestContext, e: EstructuraV1 = estructura()): { almacen: string; estructuraSha: string } {
  const almacen = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-almacen-'));
  t.after(() => fs.rmSync(almacen, { recursive: true, force: true }));
  fs.mkdirSync(path.join(almacen, 'sha256'));
  const bytes = Buffer.from(JSON.stringify(e));
  const estructuraSha = createHash('sha256').update(bytes).digest('hex');
  fs.writeFileSync(path.join(almacen, 'sha256', ORIGINAL_SHA), ORIGINAL);
  fs.writeFileSync(path.join(almacen, 'sha256', estructuraSha), bytes);
  return { almacen, estructuraSha };
}
