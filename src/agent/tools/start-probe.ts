import type { AgentTool } from "@earendil-works/pi-agent-core";
import { serverExecute } from "../tool-execute.ts";
import { startProbeInputSchema, START_PROBE_ACK_TEXT, buildProbeStartSteer, type SteerMessage } from "../../core/contracts.ts";
import { hasProbeStarted, hasUnresolvedQuestion } from "../../core/native-messages.ts";
import type { ChatStore } from "../../core/ports.ts";

/** What the start_probe tool closes over. */
export interface StartProbeContext {
	chatId: string;
	/** The storage port (open-question + already-started checks). */
	chatStore: ChatStore;
	/** Queue the wake of the prober (src/server/jobs.ts). Injected so this module never imports the server seam. */
	deliver: (steer: SteerMessage) => void;
}

/**
 * start_probe — the chat→probe seam, mirror of probe_done.
 *
 * SERVER-SIDE. The chat agent leaves the conversation phase by calling it once the framing is known
 * (intent, time, a sentence with the request). The framing lives once, as the call's arguments (durable
 * in the transcript), so the agent sees the fixed START_PROBE_ACK_TEXT, never an echo.
 *
 *   ok:false + error — a question is still open, or the probe already started.
 *   ok:true — the wake is queued: the prober's first turn fires when this turn ends. The concluded call
 *     plus its successful result is the seam every request keys the agent choice and the phase on.
 */
export function startProbeTool(ctx: StartProbeContext): Record<string, AgentTool<any>> {
	return {
		start_probe: {
			name: "start_probe",
			label: "start_probe",
			description:
				"Leave the conversation and start the study: hands the chat to the prober. Call this ONCE, after he asked " +
				"to start and you framed it (what he wants to do, how much time he has). The input is the framing: " +
				"`intent` (learn, review or apply), `time` (as he said it, or null) and `request` (one sentence with " +
				"what he asked for). Refused while a question is still open, and after the probe has started. " +
				"After it succeeds, say at most one short sentence and end your turn.",
			parameters: startProbeInputSchema,
			execute: serverExecute("start_probe", startProbeInputSchema, async () => {
				const record = ctx.chatStore.getChat(ctx.chatId);
				if (!record) return { ok: false, error: `Chat not found: ${ctx.chatId}` };
				if (hasUnresolvedQuestion(record.messages)) {
					return {
						ok: false,
						error:
							"A question is still open — resolve it (or let him answer) before starting the probe. " +
							"start_probe only fires with no question outstanding.",
					};
				}
				if (hasProbeStarted(record.messages)) {
					return { ok: false, error: "The probe has already started — start_probe fires exactly once." };
				}
				try {
					ctx.deliver(buildProbeStartSteer(ctx.chatId));
				} catch (err) {
					console.error(`[chat ${ctx.chatId}] probe start queueing failed:`, err);
					// Recoverable by design: the next client message builds the prober off the transcript seam.
				}
				return { text: START_PROBE_ACK_TEXT, details: { ok: true } };
			}),
		},
	};
}
