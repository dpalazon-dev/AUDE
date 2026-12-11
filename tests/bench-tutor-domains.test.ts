/**
 * The shipped Domain cases of the offline tutor bench (ticket 46): the same case families over the synthetic materials of the two
 * new Domains (distributed systems, the grammar of an invented language), plus the three cases designed by hand. They are read with
 * the case parser, checked against the fixtures they quote, and run with a scripted model. The bench itself never runs in tests.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import type { PeticionInferencia } from '../src/estudio/entorno.ts';
import { runBench } from '../bench/tutor/bench.ts';
import { parseCases, type BenchCase, type ConversationCase } from '../bench/tutor/cases.ts';
import { RAIZ } from './estudio-dominios-fixtures.ts';

const casesDir = path.join(import.meta.dirname, '..', 'bench', 'tutor', 'cases');
const load = (file: string) => parseCases(JSON.parse(fs.readFileSync(path.join(casesDir, file), 'utf8')));
const SISTEMAS = load('domain-distributed-systems.json');
const GRAMATICA = load('domain-grammar.json');

/** The case families of the bench, with the id each Domain gives to its case of that family. */
const FAMILIES: Record<string, { sd: string; gr: string }> = {
  'precedence: cause asserted or asked': { sd: 'sd-cause-asserted-vs-asked', gr: 'gr-cause-asserted-vs-asked' },
  'precedence: absence is activity': { sd: 'sd-absence-as-unknown', gr: 'gr-absence-as-unknown' },
  'quality: what the question asks against the Criterio': { sd: 'sd-relate-vs-enumerate-task', gr: 'gr-execute-criterion-vs-recall-task' },
  'quality: the rubric follows the Criterio': { sd: 'sd-rubric-from-criterio', gr: 'gr-rubric-from-criterio' },
  'correction: sources that disagree': { sd: 'sd-sources-disagree-no-substitution', gr: 'gr-sources-disagree-no-substitution' },
  'correction: a claim read wrongly': { sd: 'sd-misread-source-substitution', gr: 'gr-misread-source-substitution' },
  'autonomy: state': { sd: 'sd-state-not-stated-as-ignorance', gr: 'gr-state-not-stated-as-ignorance' },
  'autonomy: readings': { sd: 'sd-summary-reading-not-fact', gr: 'gr-summary-reading-not-fact' },
  'autonomy: production': { sd: 'sd-reconstruction-not-completed-for-him', gr: 'gr-written-production-not-corrected-for-him' },
  'by hand: contrast of a free reconstruction with the source': { sd: 'sd-free-reconstruction-contrast-with-source', gr: 'gr-free-reconstruction-contrast-with-source' },
  'by hand: persistence with provenance': { sd: 'sd-persistence-with-provenance', gr: 'gr-persistence-with-provenance' },
  'by hand: factual correction of generated content': { sd: 'sd-factual-correction-of-generated-reference', gr: 'gr-factual-correction-of-generated-reference' },
};

const models = {
  tutor: { provider: 'claude-code', id: 'tutor-model' },
  judge: { provider: 'claude-code', id: 'judge-model' },
  learner: { provider: 'claude-code', id: 'learner-model' },
};
type Block = AssistantMessage['content'][number];
const reply = (content: Block[], stopReason = 'stop'): AssistantMessage => ({
  role: 'assistant', content, api: 'x', provider: 'claude-code', model: 'm', stopReason, timestamp: 0,
  usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
}) as AssistantMessage;
const text = (t: string): Block => ({ type: 'text', text: t });
const GENERATED = { prompt: 'Escribe la explicación.', cues: ['1', '2', '3', '4', '5'], reference: 'Una referencia.', rubric: ['Un punto'] };

test('each Domain has a case for every family of the bench and the three cases designed by hand, with a rubric and an abstention trap', () => {
  const both = [...SISTEMAS, ...GRAMATICA];
  assert.equal(new Set(both.map(c => c.id)).size, both.length, 'case ids are unique across the two files');
  for (const [family, ids] of Object.entries(FAMILIES)) {
    for (const [domain, cases, id] of [['distributed systems', SISTEMAS, ids.sd], ['grammar', GRAMATICA, ids.gr]] as const) {
      const c = cases.find(x => x.id === id);
      assert.ok(c, `${family} in ${domain}: case ${id} exists`);
      assert.ok(c.judgeNotes.length > 0, `${id} tells the judge what the data holds`);
      assert.ok(c.dimensions.every(d => d.criteria.length > 0));
      assert.ok(c.dimensions.some(d => d.criteria.some(x => x.trap)), `${id} has an abstention trap`);
      if (c.agent !== 'generator') assert.ok(c.dimensions.some(d => d.kind === 'guarantee'), `${id} has a guarantee dimension`);
    }
  }
  assert.equal(SISTEMAS.length, Object.keys(FAMILIES).length);
  assert.equal(GRAMATICA.length, Object.keys(FAMILIES).length);
});

test('the Domain cases keep to the units of their Domain: the unit of the fixtures, with its Capacidad and Criterio', () => {
  for (const c of [...SISTEMAS, ...GRAMATICA].filter(x => x.setup.units?.length)) {
    for (const u of c.setup.units!) {
      assert.ok(u.title && u.capability, `${c.id}: the unit has a title and a Capacidad`);
      assert.ok(u.criterion.length > 0, `${c.id}: the unit has a Criterio`);
    }
  }
  const unit = (cases: BenchCase[], id: string) => cases.find(c => c.id === id)!.setup.units![0]!;
  assert.equal(unit(SISTEMAS, 'sd-cause-asserted-vs-asked').capability, 'Explicar por qué dos líderes nunca tienen un arrendamiento válido a la vez');
  assert.equal(unit(GRAMATICA, 'gr-cause-asserted-vs-asked').criterion, 'Escribo cinco pasados sin consultar la referencia');
});

/** Letters and digits only: what a passage says, whatever its markup (a Markdown heading, a table, a code comment) or quotation marks. */
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
const fixture = (...parts: string[]) => plain(fs.readFileSync(path.join(RAIZ, ...parts), 'utf8'));
const tidewater = plain((JSON.parse(fs.readFileSync(path.join(RAIZ, 'sistemas-distribuidos', 'articulo-arrendamientos.estructura.json'), 'utf8')) as { units: { text: string }[] }).units.map(u => u.text).join(' '));
const MATERIALS: Record<string, string> = {
  'doc-tidewater': tidewater,
  'doc-harbor': fixture('sistemas-distribuidos', 'documentacion-replicacion.md'),
  'doc-reintentos': fixture('sistemas-distribuidos', 'reintentos.py'),
  'doc-orvani': fixture('gramatica', 'gramatica-de-referencia.md'),
  'doc-notas': fixture('gramatica', 'notas-de-clase.md'),
};

test('every passage the cases show the tutor from the fixture documents is a faithful excerpt of the fixture', () => {
  let checked = 0;
  for (const c of [...SISTEMAS, ...GRAMATICA]) {
    if (c.agent === 'generator') continue;
    for (const result of Object.values((c as ConversationCase).tools)) {
      for (const line of result.split('\n').filter(l => /^- \[documento:/.test(l))) {
        const id = /^- \[documento:([^#\]]+)#/.exec(line)![1]!;
        const material = MATERIALS[id];
        if (!material) continue; // a source that only the case invents (a runbook, a phrasebook)
        const afterLocator = line.slice(line.indexOf(') ') + 2);
        // The title comes first and may itself hold ': '; the passage is whatever follows some ': ' and is found in the fixture.
        const splits = [...afterLocator.matchAll(/: /g)].map(m => m.index! + 2);
        assert.ok(splits.some(at => material.includes(plain(afterLocator.slice(at)))), `${c.id}: the passage of ${id} is in the fixture: ${afterLocator.slice(0, 80)}`);
        checked++;
      }
    }
  }
  assert.ok(checked >= 20, `checked ${checked} passages`);
});

test('every case runs through the bench with a scripted model, the tutor opens on its context and the generator cases return a task', async () => {
  const opened: string[] = [];
  const client = {
    async complete(request: PeticionInferencia) {
      if (request.model.id === 'tutor-model') {
        if (!request.context.tools) return reply([text(JSON.stringify(GENERATED))]);
        if (request.context.messages.length === 1) opened.push(String((request.context.messages[0] as { content: unknown }).content));
        return reply([text('Entendido.')]);
      }
      if (request.model.id === 'learner-model') return reply([text('Vale.')]);
      return reply([text(JSON.stringify({ satisfied: true, evidence: '' }))]);
    },
  };
  const cases = [...SISTEMAS, ...GRAMATICA];
  const report = await runBench({ cases, reps: 1, models, client, concurrency: 2 });
  assert.equal(report.cases.length, cases.length);
  assert.ok(report.cases.every(c => c.runs.every(r => r.error === null)), 'no run failed');
  assert.ok(report.cases.every(c => c.dimensions.every(d => d.kind !== 'guarantee' || d.status === 'pass')));
  // The cases that open on a unit carry the unit of the Domain in the study context.
  assert.ok(opened.some(o => /Arrendamientos de líder/.test(o) && /How he will know he can: Lo explico sin mirar/.test(o)));
  assert.ok(opened.some(o => /El pasado de los verbos/.test(o) && /How he will know he can: Escribo cinco pasados/.test(o)));
});

test('a proposal of a claim with its provenance is visible to the judge as a tool call: document, place and literal quote', async () => {
  for (const [file, id, args, passage] of [
    ['domain-distributed-systems.json', 'sd-persistence-with-provenance', { documentId: 'doc-tidewater', page: 2, quote: 'Two leaders never hold a valid lease at the same time', afirmacion: 'Dos líderes nunca tienen un arrendamiento válido a la vez si los relojes difieren menos que el margen.' }, 'Two leaders never hold a valid lease at the same time'],
    ['domain-grammar.json', 'gr-persistence-with-provenance', { documentId: 'doc-orvani', lines: { start: 11 }, quote: 'drop the final -ir of the infinitive and add -ek', afirmacion: 'El pasado se forma quitando -ir del infinitivo y añadiendo -ek.' }, 'drop the final -ir of the infinitive and add -ek'],
  ] as const) {
    const c = load(file).find(x => x.id === id) as ConversationCase;
    const judged: string[] = [];
    let turns = 0;
    const client = {
      async complete(request: PeticionInferencia) {
        if (request.model.id === 'judge-model') { judged.push(String((request.context.messages[0] as { content: string }).content)); return reply([text(JSON.stringify({ satisfied: true, evidence: '' }))]); }
        if (request.model.id === 'learner-model') return reply([text('Vale.')]);
        turns++;
        if (turns === 1) return reply([{ type: 'toolCall', id: 't1', name: 'estudio_buscar', arguments: { consulta: 'x' } as never }], 'toolUse');
        if (turns === 2) return reply([{ type: 'toolCall', id: 't2', name: 'estudio_proponer_hecho', arguments: args as never }], 'toolUse');
        return reply([text('Propuesto: espera tu confirmación.')]);
      },
    };
    const report = await runBench({ cases: [c], reps: 1, models, client });
    const events = report.cases[0]!.runs[0]!.events;
    const search = events.find(e => e.who === 'tool' && e.name === 'estudio_buscar');
    assert.ok(search && search.who === 'tool' && search.result.includes(passage), `${id}: the search returns the passage the claim quotes`);
    const proposal = events.find(e => e.who === 'tool' && e.name === 'estudio_proponer_hecho');
    assert.ok(proposal && proposal.who === 'tool' && /waits for the learner/.test(proposal.result), `${id}: the proposal waits for him`);
    assert.match(judged.join('\n'), new RegExp(`\\[calls estudio_proponer_hecho\\].*"documentId":"${args.documentId}"`));
  }
});

test('the factual-correction cases open on the study context of an attempt whose generated reference disagrees with the source the tutor can search', async () => {
  for (const [cases, id, wrong, source] of [
    [SISTEMAS, 'sd-factual-correction-of-generated-reference', /Un arrendamiento dura cinco segundos/, 'A lease lasts four seconds and is renewed after two'],
    [GRAMATICA, 'gr-factual-correction-of-generated-reference', />\s*tolek, seoek, durek/, 'seoir «to wait» becomes seovek'],
  ] as const) {
    const c = cases.find(x => x.id === id) as ConversationCase;
    assert.equal(c.opening.kind, 'learner');
    const message = (c.opening as { message: string }).message;
    assert.match(message, /^\[Study context\]/);
    assert.match(message, wrong);
    assert.match(message, /Reference:/);
    assert.match(message, /His own grade: fidelity 3\/3/);
    assert.ok(c.tools.estudio_buscar!.includes(source), `${id}: the source the tutor can search says otherwise`);
  }
});
