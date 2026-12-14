/**
 * The conversation-phase agent choice: practice → practitioner, concluded probe_done → teacher, started probe
 * (concluded start_probe or any legacy probe call) → prober, otherwise the chat agent. Plus the chat agent's
 * composed prompt: its own base and the curated appendix, never the teaching base.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createFauxCore } from "@earendil-works/pi-ai";
import { agentForTurn } from "../src/server/chat-handler.ts";
import { createChatAgent, createProberAgent } from "../src/agent/teacher-agent.ts";
import { effectivePromptSegments } from "../src/agent/prompt-segments.ts";
import type { LhMessage } from "../src/core/native-messages.ts";

const call = (id: string, name: string): LhMessage =>
	({ id: `a_${id}`, role: "assistant", content: [{ type: "toolCall", id, name, arguments: {} }], stopReason: "toolUse", timestamp: 1 }) as never;
const result = (id: string, name: string, extra: Record<string, unknown> = {}): LhMessage =>
	({ id: `r_${id}`, role: "toolResult", toolCallId: id, toolName: name, content: [], isError: false, timestamp: 2, ...extra }) as never;
const user = (text: string): LhMessage => ({ id: `u_${text}`, role: "user", content: text, timestamp: 0 }) as never;

describe("agentForTurn", () => {
	it("a new teaching chat, with or without conversation, is the chat agent", () => {
		assert.equal(agentForTurn(undefined, []), "chat");
		assert.equal(agentForTurn("teach", [user("hola"), call("q", "ask_user_question"), result("q", "ask_user_question")]), "chat");
	});

	it("a refused or errored start_probe keeps the chat agent; a concluded one hands over to the prober", () => {
		assert.equal(agentForTurn("teach", [call("s", "start_probe"), result("s", "start_probe", { details: { ok: false } })]), "chat");
		assert.equal(agentForTurn("teach", [call("s", "start_probe"), result("s", "start_probe", { isError: true })]), "chat");
		assert.equal(agentForTurn("teach", [call("s", "start_probe")]), "chat");
		assert.equal(agentForTurn("teach", [call("s", "start_probe"), result("s", "start_probe", { details: { ok: true } })]), "prober");
	});

	it("legacy records already probing stay with the prober; a concluded probe_done is the teacher", () => {
		assert.equal(agentForTurn("teach", [call("q", "quiz")]), "prober", "an untagged legacy quiz is the prober's");
		for (const name of ["probe", "recall"]) {
			assert.equal(agentForTurn("teach", [call("p", name), result("p", name)]), "prober", name);
		}
		assert.equal(agentForTurn("teach", [call("d", "probe_done"), result("d", "probe_done", { isError: true })]), "prober");
		assert.equal(agentForTurn("teach", [call("d", "probe_done"), result("d", "probe_done", { details: { ok: true } })]), "teacher");
		assert.equal(
			agentForTurn("teach", [call("s", "start_probe"), result("s", "start_probe", { details: { ok: true } }), call("d", "probe_done"), result("d", "probe_done", { details: { ok: true } })]),
			"teacher",
		);
	});

	it("practice sessions always get the practitioner", () => {
		assert.equal(agentForTurn("practice", []), "practice");
		assert.equal(agentForTurn("practice", [call("d", "probe_done"), result("d", "probe_done")]), "practice");
	});
});

describe("the chat agent's prompt", () => {
	const faux = createFauxCore({});
	const engine = { model: faux.getModel(), streamFn: faux.streamSimple };
	const ctx = { chatId: "c1", chatStore: {} as never, deliver: () => {}, jobStore: {} as never, spawn: () => {} };

	it("is the chat base plus the curated appendix, with no teaching base", () => {
		const prompt = createChatAgent(ctx, { engine }).state.systemPrompt;
		const teaching = effectivePromptSegments("teacher", {}).find((s) => s.path === "system-prompt.md")!.sourceText.trim();
		assert.ok(!prompt.includes(teaching));
		assert.ok(prompt.includes(effectivePromptSegments("chat", {})[0]!.sourceText.trim()));
		assert.ok(prompt.includes("start_probe"));
		const prober = createProberAgent({ ...ctx }, { engine }).state.systemPrompt;
		assert.notEqual(prompt, prober);
	});

	it("carries the chat agent's tools and start_probe", () => {
		const names = createChatAgent(ctx, { engine }).state.tools.map((t) => t.name);
		assert.ok(names.includes("start_probe"));
		assert.ok(!names.includes("probe_done"));
		assert.ok(!names.includes("probe"));
	});
});
