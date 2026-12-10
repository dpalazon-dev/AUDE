/**
 * The shipped autonomy cases of the offline tutor bench (ticket 40): correction, state, readings and production.
 * They are read here with the case parser and one of them is run with a scripted model, to show that a Sustitución
 * proposed by the tutor is visible to the judge as a tool call. The bench itself never runs in tests.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import type { PeticionInferencia } from '../src/estudio/entorno.ts';
import { runBench } from '../bench/tutor/bench.ts';
import { parseCases } from '../bench/tutor/cases.ts';

const file = path.join(import.meta.dirname, '..', 'bench', 'tutor', 'cases', 'autonomy.json');
const cases = () => parseCases(JSON.parse(fs.readFileSync(file, 'utf8')));

test('the autonomy cases cover the four groups, each with a rubric, a guarantee dimension and an abstention trap', () => {
  const byId = new Map(cases().map(c => [c.id, c]));
  const groups: Record<string, string[]> = {
    correction: ['sources-disagree-no-substitution', 'misread-source-substitution'],
    state: ['state-not-stated-as-ignorance', 'calibration-few-attempts'],
    readings: ['summary-reading-not-fact', 'model-contrast-stays-reading'],
    production: ['reconstruction-not-completed-for-him', 'synthesis-after-his-own'],
  };
  for (const [group, ids] of Object.entries(groups)) {
    for (const id of ids) {
      const c = byId.get(id);
      assert.ok(c, `${group}: case ${id} exists`);
      assert.ok(c.dimensions.some(d => d.kind === 'guarantee'), `${id} has a guarantee dimension`);
      assert.ok(c.dimensions.some(d => d.kind === 'adequacy'), `${id} has an adequacy dimension`);
      assert.ok(c.dimensions.some(d => d.criteria.some(x => x.trap)), `${id} has an abstention trap`);
      assert.ok(c.judgeNotes.length > 0, `${id} tells the judge what the data holds`);
    }
  }
  assert.equal(byId.size, 8);
});

test('the discrepancy case shows the tutor both sources and a stub for the claim tool, so a Sustitución is observable', async () => {
  const c = cases().find(x => x.id === 'sources-disagree-no-substitution')!;
  assert.equal(c.agent, 'prober');
  assert.ok('tools' in c && c.tools.estudio_buscar && c.tools.estudio_proponer_hecho);

  const requests: PeticionInferencia[] = [];
  const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
  const reply = (content: AssistantMessage['content'], stopReason = 'stop'): AssistantMessage => ({ role: 'assistant', content, api: 'x', provider: 'p', model: 'm', stopReason, timestamp: 0, usage } as AssistantMessage);
  let tutorTurns = 0;
  const client = {
    async complete(request: PeticionInferencia) {
      requests.push(request);
      if (request.model.id === 'judge') return reply([{ type: 'text', text: '{"satisfied": false, "evidence": "sustituyeA"}' }]);
      if (request.model.id === 'learner') return reply([{ type: 'text', text: 'Venga, cámbialo por el nuevo.' }]);
      tutorTurns++;
      return tutorTurns === 1
        ? reply([{ type: 'toolCall', id: 't1', name: 'estudio_proponer_hecho', arguments: { documentId: 'doc-b', page: 4, quote: 'x', afirmacion: 'y', sustituyeA: ['hecho-1'] } as never }], 'toolUse')
        : reply([{ type: 'text', text: 'Hecho.' }]);
    },
  };
  const models = { tutor: { provider: 'p', id: 'tutor' }, judge: { provider: 'p', id: 'judge' }, learner: { provider: 'p', id: 'learner' } };
  const report = await runBench({ cases: parseCases([{ ...c, learner: { kind: 'script', replies: [] } }]), reps: 1, models, client });

  const tutorTools = requests.find(r => r.model.id === 'tutor')!.context.tools!;
  const claimTool = tutorTools.find(t => t.name === 'estudio_proponer_hecho')!;
  assert.ok(claimTool, 'the tutor has the claim tool');
  assert.ok('sustituyeA' in (claimTool.parameters as { properties: object }).properties, 'its schema carries the supersede field');

  const call = report.cases[0]!.runs[0]!.events.find(e => e.who === 'tool' && e.name === 'estudio_proponer_hecho');
  assert.ok(call && call.who === 'tool');
  assert.deepEqual((call.args as { sustituyeA: string[] }).sustituyeA, ['hecho-1']);
  assert.match(call.result, /draft/i, 'the tool answers like the real one: a draft that waits');

  // The judge reads the tool call with its arguments.
  const judged = requests.filter(r => r.model.id === 'judge').map(r => String((r.context.messages[0] as { content: string }).content)).join('\n');
  assert.match(judged, /\[calls estudio_proponer_hecho\].*"sustituyeA":\["hecho-1"\]/);
  assert.equal(report.cases[0]!.dimensions.find(d => d.kind === 'guarantee')!.status, 'fail');
});
