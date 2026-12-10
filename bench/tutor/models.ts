/** Which model plays each role: the strong slot for the tutor, the cheap slot for the judge and the simulated learner. */
import type { ModeloSpec } from '../../src/estudio/entorno.ts';
import type { BenchModels } from './bench.ts';

type Slot = { model?: { provider: string; id: string }; thinkingLevel?: string } | null | undefined;
export interface Slots { strong?: Slot; cheap?: Slot }

/** `provider/id` or `provider/id:thinkingLevel`; the id may itself contain slashes. */
export function parseModelArg(value: string): ModeloSpec {
  const slash = value.indexOf('/');
  if (slash < 1 || slash === value.length - 1) throw new Error(`Model "${value}" must look like provider/id or provider/id:thinkingLevel`);
  const provider = value.slice(0, slash);
  const rest = value.slice(slash + 1);
  const colon = rest.lastIndexOf(':');
  const id = colon === -1 ? rest : rest.slice(0, colon);
  const level = colon === -1 ? undefined : rest.slice(colon + 1);
  return { provider, id, ...(level ? { thinkingLevel: level as ModeloSpec['thinkingLevel'] } : {}) };
}

function fromSlot(slot: Slot, name: string, flag: string): ModeloSpec {
  if (!slot?.model) throw new Error(`The ${name} model slot is not configured in the app settings: pass ${flag} provider/id`);
  return { ...slot.model, ...(slot.thinkingLevel ? { thinkingLevel: slot.thinkingLevel } : {}) } as ModeloSpec;
}

export function resolveModels(slots: Slots, args: { tutor?: string; judge?: string; learner?: string }): BenchModels {
  return {
    tutor: args.tutor ? parseModelArg(args.tutor) : fromSlot(slots.strong, 'strong', '--tutor'),
    judge: args.judge ? parseModelArg(args.judge) : fromSlot(slots.cheap, 'cheap', '--judge'),
    learner: args.learner ? parseModelArg(args.learner) : fromSlot(slots.cheap, 'cheap', '--learner'),
  };
}
