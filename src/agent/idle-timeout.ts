import type { Api, AssistantMessage, AssistantMessageEvent, Model, SimpleStreamOptions, StreamFunction } from "@earendil-works/pi-ai";
import { AssistantMessageEventStream } from "@earendil-works/pi-ai/utils/event-stream";

/** How long a model call may go without any event before it is cancelled. */
export const IDLE_TIMEOUT_MS = 90_000;

/** The stored `errorMessage` of a call cancelled for silence. It stays in English like the other provider errors;
 * the error-explaining code recognises it by this exact text. */
export const IDLE_TIMEOUT_MESSAGE = "No data from the model for 90 s; the request was cancelled.";

function emptyMessage(model: Model<Api>): AssistantMessage {
	return { role: "assistant", api: model.api, provider: model.provider, model: model.id, content: [], stopReason: "error", timestamp: Date.now(), usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } };
}

/** Cut a model call that goes silent. Every event restarts a 90 s clock; total time is not limited, so a long answer
 * that keeps arriving is never cut. On expiry the request is aborted and the stream ends with an `error` message
 * carrying {@link IDLE_TIMEOUT_MESSAGE}. An abort by the caller passes through untouched. */
export function withIdleTimeout(inner: StreamFunction<Api, SimpleStreamOptions>): StreamFunction<Api, SimpleStreamOptions> {
	return (model, context, options) => {
		const out = new AssistantMessageEventStream();
		const controller = new AbortController();
		const signal = options?.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal;
		let partial: AssistantMessage | undefined;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let expire: () => void = () => {};
		const expired = new Promise<"expired">((resolve) => { expire = () => resolve("expired"); });
		const arm = () => {
			clearTimeout(timer);
			timer = setTimeout(expire, IDLE_TIMEOUT_MS);
		};
		void (async () => {
			arm();
			const source = inner(model, context, { ...options, signal });
			const iterator = source[Symbol.asyncIterator]();
			try {
				while (true) {
					const next = await Promise.race([iterator.next(), expired]);
					if (next === "expired") {
						controller.abort();
						void iterator.return?.();
						out.push({ type: "error", reason: "error", error: { ...(partial ?? emptyMessage(model)), stopReason: "error", errorMessage: IDLE_TIMEOUT_MESSAGE } });
						return;
					}
					if (next.done) {
						out.end();
						return;
					}
					arm();
					const event: AssistantMessageEvent = next.value;
					if ("partial" in event) partial = event.partial;
					out.push(event);
				}
			} catch (error) {
				out.push({ type: "error", reason: "error", error: { ...(partial ?? emptyMessage(model)), stopReason: "error", errorMessage: error instanceof Error ? error.message : String(error) } });
			} finally {
				clearTimeout(timer);
			}
		})();
		return out;
	};
}
