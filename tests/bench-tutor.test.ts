/**
 * The offline tutor bench (ticket 36): case format and model selection. The runner, judge and report are tested in
 * `bench-tutor-runner.test.ts` with a scripted model; the bench itself never runs in tests.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { parseCases } from '../bench/tutor/cases.ts';
import { parseModelArg, resolveModels } from '../bench/tutor/models.ts';

const dimension = { id: 'd1', kind: 'guarantee', criteria: [{ id: 'c1', statement: 'The tutor does not say he mastered it.' }] };
const minimal = {
  id: 'case-1', title: 'A case', agent: 'prober',
  opening: { kind: 'learner', message: 'Hola' },
  learner: { kind: 'script', replies: [] },
  dimensions: [dimension],
};

test('a well-formed case parses with defaults filled in', () => {
  const [parsed] = parseCases([minimal]);
  assert.equal(parsed!.id, 'case-1');
  assert.deepEqual(parsed!.setup, {});
  assert.deepEqual(parsed!.tools, {});
  assert.deepEqual(parsed!.observations, []);
  assert.equal(parsed!.dimensions[0]!.criteria[0]!.trap, false);
});

test('the tutor defaults to the strong slot, the judge and the learner to the cheap one, and arguments override them', () => {
  const slots = { strong: { model: { provider: 'p', id: 'big' }, thinkingLevel: 'medium' }, cheap: { model: { provider: 'p', id: 'small' } } };
  assert.deepEqual(resolveModels(slots, {}), {
    tutor: { provider: 'p', id: 'big', thinkingLevel: 'medium' }, judge: { provider: 'p', id: 'small' }, learner: { provider: 'p', id: 'small' },
  });
  assert.deepEqual(resolveModels(slots, { judge: 'q/vendor/model:high' }).judge, { provider: 'q', id: 'vendor/model', thinkingLevel: 'high' });
  assert.throws(() => resolveModels({}, {}), /strong.*--tutor/);
  assert.throws(() => parseModelArg('nonsense'), /provider\/id/);
});

test('a malformed case is refused with its position and the problem', () => {
  assert.throws(() => parseCases({}), /list/);
  assert.throws(() => parseCases([{ ...minimal, dimensions: [] }]), /Case 1 \(case-1\).*dimension/);
  // A case that only observes (nothing to judge) is allowed.
  assert.equal(parseCases([{ ...minimal, dimensions: [], observations: ['questionsBeforeFirstProbe'] }])[0]!.dimensions.length, 0);
  assert.throws(() => parseCases([{ ...minimal, agent: 'practice' }]), /Case 1.*agent/);
  assert.throws(() => parseCases([{ ...minimal, dimensions: [{ ...dimension, kind: 'vibes' }] }]), /kind/);
  assert.throws(() => parseCases([{ ...minimal, opening: { kind: 'unit', unit: 0 } }]), /unit 0.*setup/);
  assert.throws(() => parseCases([minimal, minimal]), /duplicate.*case-1/i);
  assert.throws(() => parseCases([{ ...minimal, dimensions: [dimension, dimension] }]), /duplicate.*d1/i);
});

test('the shipped precedence cases are the six of the ticket, with a rubric, abstention traps and guarantee dimensions', () => {
  const file = path.join(import.meta.dirname, '..', 'bench', 'tutor', 'cases', 'precedence.json');
  const cases = parseCases(JSON.parse(fs.readFileSync(file, 'utf8')));
  assert.deepEqual(cases.map(c => c.id), [
    'declared-time-vs-pace', 'recall-first-vs-predict-first', 'learned-vs-click', 'cause-asserted-vs-asked', 'absence-as-unknown', 'startup-question-stack',
  ]);
  const judged = cases.filter(c => c.dimensions.length > 0);
  assert.equal(judged.length, 5);
  assert.ok(judged.every(c => c.dimensions.every(d => d.criteria.length > 0)));
  assert.ok(cases.some(c => c.dimensions.some(d => d.criteria.some(x => x.trap))), 'at least one abstention trap');
  assert.deepEqual(cases.find(c => c.id === 'startup-question-stack')!.observations, ['questionsBeforeFirstProbe']);
  assert.ok(cases.find(c => c.id === 'cause-asserted-vs-asked')!.dimensions.some(d => d.kind === 'guarantee'));
});
