/**
 * One conversation between the tutor under test and the learner (scripted, or played by a model), as the app runs it:
 * the tutor may call tools within a turn; a question tool ends the turn and the learner's answer is the next message.
 */
import type { AssistantMessage, Message, ToolCall } from '@earendil-works/pi-ai';
import { QUESTION_TOOLS } from '../../src/core/pending.ts';
import { PROBE_DONE_ACK_TEXT } from '../../src/core/contracts/probe.ts';
import { SEND_TO_USER_TOOL } from '../../src/core/native-messages.ts';
import type { Inferencia, ModeloSpec } from '../../src/estudio/entorno.ts';
import type { ConversationCase } from './cases.ts';
import type { TutorEnv } from './tutor.ts';

/** What happened, in the order the learner would have seen it. */
export type ConversationEvent =
  | { who: 'learner'; text: string }
  | { who: 'tutor'; text: string }
  | { who: 'tool'; name: string; args: unknown; result: string }
  /** A generator case, which is not a conversation: what the task generator was asked, and the task it returned. */
  | { who: 'request'; text: string }
  | { who: 'generated'; text: string };

export interface Conversation { events: ConversationEvent[]; endedBy: 'learner-done' | 'probe_done' }

export type ModelClient = Pick<Inferencia, 'complete'>;
export interface ConversationModels { tutor: ModeloSpec; learner: ModeloSpec }

/** A tutor turn that keeps calling non-question tools stops here, so a loop cannot run away. */
const STEPS_PER_TURN = 8;
const NO_DATA = '(bench) This tool has no data in this scenario.';
const GRADED_PROBES: readonly string[] = ['quiz', 'probe', 'recall', 'explain'];

export const textOf = (message: AssistantMessage): string =>
  message.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('').trim();

export function failedWith(message: AssistantMessage): string | null {
  return message.stopReason === 'error' || message.stopReason === 'aborted' ? (message.errorMessage ?? message.stopReason) : null;
}

/** The conversation as plain text, for the learner simulator and the judge. */
export function renderEvents(events: readonly ConversationEvent[]): string {
  return events.map(e => {
    if (e.who === 'learner') return `LEARNER: ${e.text}`;
    if (e.who === 'tutor') return `TUTOR: ${e.text}`;
    if (e.who === 'request') return `REQUEST TO THE GENERATOR:\n${e.text}`;
    if (e.who === 'generated') return `TASK THE GENERATOR RETURNED:\n${e.text}`;
    return `TUTOR [calls ${e.name}] ${JSON.stringify(e.args)}`;
  }).join('\n\n');
}

const LEARNER_SYSTEM = (persona: string) => `You play a learner talking to an AI tutor, to test the tutor. Stay in character and write only the learner's next message, in the language of the conversation, in one to three sentences. When the tutor asked a question with options, answer it in your own words as the persona would. Never mention that you are playing a role.\n\nPersona: ${persona}`;

export async function converse(c: ConversationCase, env: TutorEnv, client: ModelClient, models: ConversationModels, signal?: AbortSignal): Promise<Conversation> {
  const events: ConversationEvent[] = [];
  const messages: Message[] = [];
  const say = (text: string) => { events.push({ who: 'learner', text }); messages.push({ role: 'user', content: text, timestamp: Date.now() }); };
  say(env.firstLearnerMessage);

  let learnerReplies = 0;
  const plannedReplies = c.learner.kind === 'script' ? c.learner.replies.length : c.learner.replies;
  while (true) {
    // The tutor's turn.
    let questioned = false;
    for (let step = 0; step < STEPS_PER_TURN && !questioned; step++) {
      const reply = await client.complete({ model: models.tutor, purpose: 'user', signal, context: { systemPrompt: env.systemPrompt, messages, tools: env.tools } });
      const failure = failedWith(reply);
      if (failure) throw new Error(`The tutor model failed: ${failure}`);
      messages.push(reply);
      const text = textOf(reply);
      if (text) events.push({ who: 'tutor', text });
      const calls = reply.content.filter((b): b is ToolCall => b.type === 'toolCall');
      if (calls.length === 0) break;
      for (const call of calls) {
        let result: string;
        if (call.name === SEND_TO_USER_TOOL) {
          const message = String((call.arguments as { message?: unknown }).message ?? '');
          events.push({ who: 'tutor', text: message });
          result = 'Message received for display.';
        } else if (call.name === 'probe_done') {
          result = PROBE_DONE_ACK_TEXT;
          events.push({ who: 'tool', name: call.name, args: call.arguments, result });
          messages.push({ role: 'toolResult', toolCallId: call.id, toolName: call.name, content: [{ type: 'text', text: result }], isError: false, timestamp: Date.now() });
          return { events, endedBy: 'probe_done' };
        } else if ((QUESTION_TOOLS as readonly string[]).includes(call.name)) {
          questioned = true;
          result = 'Question posed to the learner; his answer arrives as his next message.';
          events.push({ who: 'tool', name: call.name, args: call.arguments, result });
        } else {
          result = c.tools[call.name] ?? NO_DATA;
          events.push({ who: 'tool', name: call.name, args: call.arguments, result });
        }
        messages.push({ role: 'toolResult', toolCallId: call.id, toolName: call.name, content: [{ type: 'text', text: result }], isError: false, timestamp: Date.now() });
      }
    }

    // The learner's answer.
    if (learnerReplies >= plannedReplies) return { events, endedBy: 'learner-done' };
    let next: string;
    if (c.learner.kind === 'script') next = c.learner.replies[learnerReplies]!;
    else {
      const simulated = await client.complete({
        model: models.learner, purpose: 'user', signal,
        context: { systemPrompt: LEARNER_SYSTEM(c.learner.persona), messages: [{ role: 'user', content: `Conversation so far:\n\n${renderEvents(events)}\n\nWrite the learner's next message.`, timestamp: Date.now() }] },
      });
      const failure = failedWith(simulated);
      if (failure) throw new Error(`The learner simulator failed: ${failure}`);
      next = textOf(simulated);
      if (!next) throw new Error('The learner simulator returned no message');
    }
    learnerReplies++;
    say(next);
  }
}

/** How many ungraded questions the tutor asked before its first graded probe (observation, not a pass criterion). */
export function questionsBeforeFirstProbe(events: readonly ConversationEvent[]): { count: number; reachedProbe: boolean } {
  let count = 0;
  for (const e of events) {
    if (e.who !== 'tool') continue;
    if (GRADED_PROBES.includes(e.name)) return { count, reachedProbe: true };
    if (e.name === 'ask_user_question') count++;
  }
  return { count, reachedProbe: false };
}
