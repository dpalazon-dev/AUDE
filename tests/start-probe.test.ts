/**
 * start_probe — the chat→probe seam tool (conversation phase). Server-side, mirror of probe_done:
 * refusal while a question is open, refusal once the probe started (concluded start_probe or any
 * legacy probe call), and ok + the prober's wake queued through the injected deliver. The chat
 * agent's registry carries it always-on and none of the probing/planning/teaching tools.
 */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { startProbeTool } from "../src/agent/tools/start-probe.ts";
import { createChatTools, createProberTools } from "../src/agent/tools.ts";
import { START_PROBE_ACK_TEXT, PROBE_START_TEXT, startProbeInputSchema, type SteerMessage } from "../src/core/contracts.ts";
import { hasProbeStarted, type LhMessage } from "../src/core/native-messages.ts";
import { chatStore } from "../src/store/chats.ts";
import { PATHS } from "../config.ts";
import { Value } from "typebox/value";

fs.mkdirSync(PATHS.data, { recursive: true });
const createdChats: string[] = [];
after(() => {
	for (const id of createdChats) {
		try { fs.unlinkSync(path.join(PATHS.chats, `${id}.json`)); } catch { /* best effort */ }
	}
});

function newChat(title: string): string {
	const chat = chatStore.createChat(title);
	createdChats.push(chat.id);
	return chat.id;
}

const INPUT = { intent: "learn", time: "20 min", request: "Teach me Dijkstra." } as const;

function assistantWithCall(id: string, toolName: string, args: unknown): LhMessage {
	return {
		id, role: "assistant",
		content: [{ type: "toolCall", id: `call_${id}`, name: toolName, arguments: args as never }],
		api: "openai-completions", provider: "openrouter", model: "test",
		usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, stopReason: "stop", timestamp: Date.now(),
	} as never;
}

function result(id: string, toolName: string, extra: Record<string, unknown> = {}): LhMessage {
	return {
		id: `${id}r`, role: "toolResult", toolCallId: `call_${id}`, toolName,
		content: [{ type: "text", text: "ok" }], isError: false, timestamp: Date.now(), ...extra,
	} as never;
}

async function run(chatId: string, input: unknown, deliver: (s: SteerMessage) => void = () => {}) {
	const tool = startProbeTool({ chatId, chatStore, deliver }).start_probe!;
	return tool.execute("test", input as never) as Promise<{ content: Array<{ text: string }>; details: { ok: boolean; error?: string } }>;
}

describe("start_probe: the chat→probe seam", () => {
	it("ok path: returns the fixed ack, details {ok:true}, and queues the prober's wake once", async () => {
		const chatId = newChat("start ok");
		const delivered: SteerMessage[] = [];
		const res = await run(chatId, INPUT, (s) => delivered.push(s));
		assert.equal(res.details.ok, true);
		assert.equal(res.content[0]!.text, START_PROBE_ACK_TEXT, "the framing is never echoed back to the model");
		assert.equal(delivered.length, 1);
		assert.equal(delivered[0]!.id, `steer_probe_start_${chatId}`);
		assert.equal(delivered[0]!.customType, "probe-handoff", "it rides the same wake pipeline as probe_done");
		assert.equal(delivered[0]!.content, PROBE_START_TEXT);
		assert.deepEqual(delivered[0]!.details, { chatId, to: "probe" });
		assert.match(PROBE_START_TEXT, /start_probe call/);
		assert.match(PROBE_START_TEXT, /Do not ask it again/);
	});

	it("REFUSES while a question is still open", async () => {
		const chatId = newChat("start open question");
		chatStore.saveMessages(chatId, [assistantWithCall("m1", "ask_user_question", { question: "What do you want?", options: [{ label: "a" }] })]);
		const delivered: SteerMessage[] = [];
		const res = await run(chatId, INPUT, (s) => delivered.push(s));
		assert.equal(res.details.ok, false);
		assert.match(res.details.error!, /question is still open/i);
		assert.equal(delivered.length, 0);
	});

	it("REFUSES once the probe started: a concluded start_probe or any legacy probe call", async () => {
		for (const [name, messages] of [
			["concluded start_probe", [assistantWithCall("s", "start_probe", INPUT), result("s", "start_probe", { details: { ok: true } })]],
			["legacy probe call", [assistantWithCall("p", "probe", {}), result("p", "probe")]],
			["legacy recall call", [assistantWithCall("p", "recall", {}), result("p", "recall")]],
			["legacy probe_done call", [assistantWithCall("p", "probe_done", {}), result("p", "probe_done", { isError: true })]],
		] as const) {
			const chatId = newChat(`start twice: ${name}`);
			chatStore.saveMessages(chatId, [...messages]);
			const delivered: SteerMessage[] = [];
			const res = await run(chatId, INPUT, (s) => delivered.push(s));
			assert.equal(res.details.ok, false, name);
			assert.match(res.details.error!, /already started/i, name);
			assert.equal(delivered.length, 0, name);
		}
	});

	it("a refused or errored earlier start_probe does not count as started", async () => {
		const refused = [assistantWithCall("s", "start_probe", INPUT), result("s", "start_probe", { details: { ok: false, error: "x" } })];
		const errored = [assistantWithCall("s", "start_probe", INPUT), result("s", "start_probe", { isError: true })];
		assert.equal(hasProbeStarted(refused), false);
		assert.equal(hasProbeStarted(errored), false);
		const chatId = newChat("start after refusal");
		chatStore.saveMessages(chatId, refused);
		assert.equal((await run(chatId, INPUT)).details.ok, true);
	});

	it("hasProbeStarted: an untagged quiz/explain call counts (legacy prober); a tagged one does not", () => {
		for (const tool of ["quiz", "explain"]) {
			assert.equal(hasProbeStarted([assistantWithCall("q", tool, { question: "q" })]), true, tool);
			assert.equal(hasProbeStarted([assistantWithCall("q", tool, { nodeId: "" })]), true, tool);
			assert.equal(hasProbeStarted([assistantWithCall("q", tool, { nodeId: "n1" })]), false, tool);
		}
	});

	it("REFUSES an unknown chat defensively", async () => {
		assert.match((await run("chat_nonexistent", INPUT)).details.error!, /not found/i);
	});

	it("a deliver failure never fails the call — the wake is recoverable-by-design", async () => {
		const chatId = newChat("start deliver crash");
		const res = await run(chatId, INPUT, () => { throw new Error("queue exploded"); });
		assert.equal(res.details.ok, true);
	});

	it("the schema takes intent learn|review|apply, a nullable time and a request sentence", () => {
		assert.ok(Value.Check(startProbeInputSchema, INPUT));
		assert.ok(Value.Check(startProbeInputSchema, { ...INPUT, time: null }));
		assert.ok(!Value.Check(startProbeInputSchema, { ...INPUT, intent: "doubt" }), "a doubt never starts the probe");
		assert.ok(!Value.Check(startProbeInputSchema, { intent: "learn", time: null }), "request is required");
	});
});

describe("the chat agent's registry", () => {
	const ctx = { chatId: "chat_registry", chatStore, deliver: () => {}, jobStore: {} as never, spawn: () => {} };

	it("carries the conversation set and start_probe, and none of the measuring, planning or teaching tools", () => {
		const names = Object.keys(createChatTools(ctx)).sort();
		for (const expected of ["ask_user_question", "read", "ls", "find", "grep", "widget", "explore_function", "pdf", "research", "start_probe"]) {
			assert.ok(names.includes(expected), expected);
		}
		for (const forbidden of ["probe", "recall", "probe_done", "plan_init", "quiz", "explain", "demo", "visual", "show_image"]) {
			assert.ok(!names.includes(forbidden), forbidden);
		}
		assert.ok(!Object.keys(createProberTools({ ...ctx })).includes("start_probe"), "the prober never has start_probe");
	});

	it("start_probe stays even when every toggleable tool is switched off", () => {
		const names = Object.keys(createChatTools(ctx, { research: false, pdf: false, demo: false, visual: false } as never));
		assert.ok(names.includes("start_probe"));
		assert.ok(!names.includes("research"));
	});

	it("the map readers sit behind the same gate as the prober's", () => {
		assert.ok(!Object.keys(createChatTools(ctx)).includes("list_sessions"));
		const open = Object.keys(createChatTools({ ...ctx, graphStore: {} as never }));
		assert.deepEqual(
			open.filter((n) => n === "list_sessions" || n === "list_propositions").sort(),
			Object.keys(createProberTools({ ...ctx, graphStore: {} as never })).filter((n) => n === "list_sessions" || n === "list_propositions").sort(),
		);
	});
});

describe("the chat→probe wake in the transcript view", () => {
	it("projects to a data-probe-handoff part whose data says it crosses into the probe", async () => {
		const { projectView } = await import("../src/core/view.ts");
		const { buildProbeStartSteer, buildProbeHandoffSteer } = await import("../src/core/contracts.ts");
		const view = projectView([buildProbeStartSteer("c1") as never, buildProbeHandoffSteer("c1") as never]);
		const data = view.map((m) => m.parts.find((p) => p.type === "data-probe-handoff") as { data?: { to?: string } } | undefined);
		assert.equal(data[0]?.data?.to, "probe");
		assert.equal(data[1]?.data?.to, undefined, "the probe→teach handoff keeps its plan seam");
	});
});
