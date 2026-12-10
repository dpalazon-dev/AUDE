/**
 * The tutor under test: the real system prompt and tool schemas of a conversation, built the way the app builds them,
 * over a temp Estudio seeded from the case. Nothing here runs a tool for real: the conversation runner answers every
 * tool from the case, so no knowledge base, no files and no jobs are touched.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentTool } from '@earendil-works/pi-agent-core';
import type { Tool } from '@earendil-works/pi-ai';
import { composeInstructions } from '../../src/agent/teacher-agent.ts';
import { createProberTools, createTeacherTools } from '../../src/agent/tools.ts';
import type { ModeloSpec } from '../../src/estudio/entorno.ts';
import { narrationGuardApplies, SEND_TO_USER_DELIVERY_RULE } from '../../src/agent/narration-guard.ts';
import { sendToUserApplies, sendToUserTool } from '../../src/agent/tools/send-to-user.ts';
import { crearEstudio } from '../../src/estudio/estudio.ts';
import { openStudyStore } from '../../src/estudio/study/store.ts';
import type { ConversationCase } from './cases.ts';

const CHAT_ID = 'bench-chat';

export interface TutorEnv {
  systemPrompt: string;
  tools: Tool[];
  /** The learner's first message, or null when the tutor speaks first (the conversation was opened with a study context). */
  firstLearnerMessage: string;
  dispose(): void;
}

type Seeded = { id: string };

/** Teacher tools close over a chat store, a job store and a spawn seam; only their schemas are used here. */
const unused = {} as never;

export async function createTutorEnv(c: ConversationCase, model: ModeloSpec): Promise<TutorEnv> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aude-bench-tutor-'));
  const dataDirectory = path.join(root, 'data');
  const sessions: { id: string; title: string; createdAt: string; updatedAt: string; kind: string; messageCount: number; busy: boolean }[] = [];
  const estudio = crearEstudio({
    dataDirectory, signal: new AbortController().signal, avisar: () => {}, recomendacionesActivas: () => false,
    learning: {
      listSessions: () => sessions as never,
      getSession: id => { const s = sessions.find(x => x.id === id); return s ? ({ id, title: s.title, createdAt: s.createdAt, updatedAt: s.updatedAt, messages: [] } as never) : null; },
    },
    inference: { async catalog() { return { slots: {} } as never; }, async complete() { throw new Error('The bench runs Estudio without a model'); }, stream() { throw new Error('The bench runs Estudio without a model'); } },
  });
  const dispose = () => { estudio.detener(); fs.rmSync(root, { recursive: true, force: true }); };
  try {
    const call = async <T>(name: string, input?: unknown) => await estudio.operaciones[name]!(input) as T;
    const space = c.setup.space ? await call<Seeded>('crear-espacio', { name: c.setup.space }) : null;
    const units: Seeded[] = [];
    for (const u of c.setup.units ?? []) units.push(await call<Seeded>('crear-unidad', { title: u.title, capability: u.capability, criterion: u.criterion }));

    const store = openStudyStore(path.join(dataDirectory, 'study'));
    (c.setup.previousConversations ?? []).forEach((p, i) => {
      const at = `2026-11-${String(10 + i).padStart(2, '0')}T10:00:00.000Z`;
      const id = `bench-prev-${i + 1}`;
      sessions.push({ id, title: p.title, createdAt: at, updatedAt: at, kind: 'teach', messageCount: 6, busy: false });
      store.saveConversation({
        id, revision: 1, briefing: null, briefedAt: null, summary: p.summary, summaryOf: at, summarizedAt: at, summaryError: null,
        areaId: space?.id ?? null, unitId: null, origen: 'libre',
      }, null);
    });

    let firstLearnerMessage: string;
    if (c.opening.kind === 'unit') {
      const context = await call<{ content: string }>('contexto-conversacion', { chatId: CHAT_ID, tipo: 'unidad', unitId: units[c.opening.unit]!.id });
      firstLearnerMessage = context.content;
    } else firstLearnerMessage = c.opening.message;

    // The same composition as the app's agent (teacher-agent.ts `baseAgentOptions`): native prompt, then Estudio's additions.
    const agentContext = { chatId: CHAT_ID, agent: c.agent } as const;
    const builtin = composeInstructions(c.agent);
    const guarded = narrationGuardApplies(c.agent, model, false) ? `${builtin}\n\n---\n\n${SEND_TO_USER_DELIVERY_RULE}` : builtin;
    const systemPrompt = [guarded, ...estudio.instruccionesPara(agentContext)].join('\n\n---\n\n');

    const native: Record<string, AgentTool<any>> = c.agent === 'prober'
      ? createProberTools({ chatId: CHAT_ID, chatStore: unused, deliver: () => {}, jobStore: unused, spawn: () => {} })
      : createTeacherTools({ chatId: CHAT_ID, chatStore: unused, jobStore: unused, spawn: () => {} });
    const all: AgentTool<any>[] = [...Object.values(native), ...(sendToUserApplies(c.agent, model, false) ? [sendToUserTool] : []), ...estudio.herramientas(agentContext)];
    const tools: Tool[] = all.map(t => ({ name: t.name, description: t.description, parameters: t.parameters }));
    return { systemPrompt, tools, firstLearnerMessage, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
