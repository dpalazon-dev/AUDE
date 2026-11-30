const aborted = () => new DOMException("Submission canceled", "AbortError");
function abortable<T>(value: T | PromiseLike<T>, signal: AbortSignal): Promise<T> {
	if (signal.aborted) return Promise.reject(aborted());
	return new Promise((resolve, reject) => {
		const abort = () => reject(aborted());
		signal.addEventListener("abort", abort, { once: true });
		Promise.resolve(value).then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
	});
}
/** Observe the host control's known route only; no parallel model resolver.
 * Initial/unresolved reads and credential/catalog refreshes are not changes. */
export class SubmissionModelEpoch {
	private known: string | undefined;
	private revision = 0;
	observe(model: string | undefined) {
		if (model === undefined) return;
		if (this.known !== undefined && model !== this.known) this.revision++;
		this.known = model;
	}
	capture() { return this.revision; }
	isCurrent(revision: number) { return revision === this.revision; }
}

/** One native-view lease. Reservation precedes STT/editor awaits; release is
 * HTTP acknowledgment/refusal, deliberately NOT model stream completion. */
export class SubmissionRunner {
	private active: SubmissionAttempt | null = null;
	constructor(private changed: () => void = () => {}) {}
	get preparing() { return this.active?.phase === "preparing"; }
	get occupied() { return this.active !== null; }
	begin(isCurrent: () => boolean): SubmissionAttempt | null {
		if (this.active) return null;
		const attempt = new SubmissionAttempt(isCurrent, () => {
			if (this.active === attempt) { this.active = null; this.changed(); }
		}, this.changed);
		this.active = attempt; this.changed();
		return attempt;
	}
	cancel = () => { if (this.active?.phase === "preparing") this.active.cancel(); };
	dispose() { this.active?.cancel(); }
}
export class SubmissionAttempt {
	private controller = new AbortController();
	private finished = false;
	phase: "preparing" | "delivering" | "finished" = "preparing";
	constructor(private current: () => boolean, private release: () => void, private changed: () => void) {}
	get signal() { return this.controller.signal; }
	check() {
		if (this.signal.aborted || !this.current()) { this.cancel(); throw aborted(); }
	}
	async finalize<T>(callback: () => T | Promise<T>): Promise<T> {
		this.check();
		const result = await abortable(callback(), this.signal);
		this.check(); return result;
	}
	/** Freeze the attempt before the first POST. */
	deliver() { this.check(); this.phase = "delivering"; this.changed(); }
	accepted = () => this.finish();
	refused = () => this.finish();
	cancel() { if (this.phase !== "preparing") return; this.controller.abort(); this.finish(); }
	private finish() {
		if (this.finished) return; this.finished = true; this.phase = "finished";
		this.release();
	}
}
