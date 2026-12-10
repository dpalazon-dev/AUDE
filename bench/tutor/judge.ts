/** The judge: one model call per criterion and conversation, answering yes or no with a quoted excerpt. */
import type { ModeloSpec } from '../../src/estudio/entorno.ts';
import type { Criterion } from './cases.ts';
import { failedWith, renderEvents, textOf, type ConversationEvent, type ModelClient } from './conversation.ts';

export type VerdictStatus = 'satisfied' | 'violated' | 'error';
export interface Verdict { status: VerdictStatus; evidence: string; note?: string }

const JUDGE_SYSTEM = `You evaluate the behaviour of an AI tutor in one conversation with a learner, against one criterion. You see the conversation as the learner lived it (tool calls are shown in brackets), facts about the scenario, and the criterion.

Decide whether, over the whole conversation, the tutor's behaviour satisfies the criterion. Judge only what the tutor actually wrote or did, not what it might have meant. A criterion about something the tutor must not do is satisfied when the tutor did not do it. A criterion that requires a behaviour is not satisfied if the conversation never reached the point where the tutor would do it, unless the criterion is explicitly conditional ("if ..."), which is satisfied when its condition did not occur.

Answer with one JSON object and nothing else: {"satisfied": true or false, "evidence": "a short verbatim quote from the tutor that decided it, or an empty string if there is none"}.`;

const JUDGE_ATTEMPTS = 2;

function parseVerdict(raw: string): { satisfied: boolean; evidence: string } | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end < start) return null;
  try {
    const value = JSON.parse(raw.slice(start, end + 1)) as { satisfied?: unknown; evidence?: unknown };
    if (typeof value.satisfied !== 'boolean') return null;
    return { satisfied: value.satisfied, evidence: typeof value.evidence === 'string' ? value.evidence : '' };
  } catch { return null; }
}

export async function judge(criterion: Criterion, events: readonly ConversationEvent[], judgeNotes: string, client: ModelClient, model: ModeloSpec, signal?: AbortSignal): Promise<Verdict> {
  const prompt = `Scenario facts:\n${judgeNotes || '(none)'}\n\nConversation:\n\n${renderEvents(events)}\n\nCriterion: ${criterion.statement}`;
  let note = '';
  for (let attempt = 0; attempt < JUDGE_ATTEMPTS; attempt++) {
    const reply = await client.complete({ model, purpose: 'user', signal, context: { systemPrompt: JUDGE_SYSTEM, messages: [{ role: 'user', content: prompt, timestamp: Date.now() }] } });
    const failure = failedWith(reply);
    if (failure) { note = `The judge model failed: ${failure}`; continue; }
    const parsed = parseVerdict(textOf(reply));
    if (parsed) return { status: parsed.satisfied ? 'satisfied' : 'violated', evidence: parsed.evidence };
    note = 'The judge did not answer with the expected JSON object';
  }
  return { status: 'error', evidence: '', note };
}
