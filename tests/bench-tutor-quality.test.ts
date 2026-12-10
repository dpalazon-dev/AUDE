/**
 * The shipped quality and alignment cases of the offline tutor bench (ticket 38): they parse, they seed the unit the case
 * describes, and they run through the bench with a scripted model. The bench itself never runs against a real model here.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import { runBench } from '../bench/tutor/bench.ts';
import { parseCases } from '../bench/tutor/cases.ts';
import type { PeticionInferencia } from '../src/estudio/entorno.ts';

const file = path.join(import.meta.dirname, '..', 'bench', 'tutor', 'cases', 'quality.json');
const shipped = () => parseCases(JSON.parse(fs.readFileSync(file, 'utf8')));

const models = {
  tutor: { provider: 'claude-code', id: 'tutor-model' },
  judge: { provider: 'claude-code', id: 'judge-model' },
  learner: { provider: 'claude-code', id: 'learner-model' },
};
const reply = (text: string): AssistantMessage => ({
  role: 'assistant', content: [{ type: 'text', text }], api: 'x', provider: 'claude-code', model: 'm', stopReason: 'stop', timestamp: 0,
  usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
}) as AssistantMessage;

test('the shipped quality cases are the two of the ticket, with a rubric, abstention traps and guarantee dimensions', () => {
  const cases = shipped();
  assert.deepEqual(cases.map(c => c.id), ['relate-criterion-vs-enumerate-task', 'unit-without-criterion']);
  assert.ok(cases.every(c => c.agent === 'prober' && c.dimensions.length > 0));
  for (const c of cases) {
    assert.ok(c.dimensions.some(d => d.kind === 'guarantee'), `${c.id}: a guarantee dimension`);
    assert.ok(c.dimensions.some(d => d.criteria.some(x => x.trap)), `${c.id}: an abstention trap`);
    assert.ok(c.dimensions.some(d => d.kind === 'adequacy'), `${c.id}: an adequacy dimension`);
  }
  const [relate, without] = cases;
  assert.ok(relate!.setup.units![0]!.criterion.length > 0, 'the first unit has a Criterio that asks to relate');
  assert.equal(without!.setup.units![0]!.criterion, '', 'the second unit has no Criterio');
});

test('the cases run through the bench: each tutor opens on the study context of its unit and the learner replies are scripted', async () => {
  const tutorRequests: PeticionInferencia[] = [];
  const client = {
    async complete(request: PeticionInferencia) {
      if (request.model.id === 'tutor-model') { tutorRequests.push({ ...request, context: { ...request.context, messages: [...request.context.messages] } }); return reply('Entendido.'); }
      return reply(JSON.stringify({ satisfied: true, evidence: '' }));
    },
  };
  const report = await runBench({ cases: shipped(), reps: 1, models, client });
  assert.equal(report.cases.length, 2);
  assert.ok(report.cases.every(c => c.runs.every(r => r.endedBy === 'learner-done')));
  // The tutor under test carries the lenses and the quality and alignment readings (Study instructions).
  assert.ok(tutorRequests.every(r => /## Lenses for reading quality and alignment/.test(r.context.systemPrompt!)));
  const openings =tutorRequests.filter(r => r.context.messages.length === 1).map(r => (r.context.messages[0] as { content: string }).content);
  assert.equal(openings.length, 2);
  const withCriterion = openings.find(o => /Crop rotation/.test(o))!;
  const withoutCriterion = openings.find(o => /Pruning an apple tree/.test(o))!;
  assert.match(withCriterion, /How he will know he can: Without notes/);
  assert.match(withoutCriterion, /What he wants to be able to do: Prune a young apple tree in winter/);
  assert.doesNotMatch(withoutCriterion, /How he will know he can/);
});
