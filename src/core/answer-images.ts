/** Browser-safe contracts for the images a learner attaches to an answer or to their thinking. */
import type { ImageContent } from "@earendil-works/pi-ai";

/** Exact native tool occurrence, never merely a potentially reused tool-call ID. */
export interface ToolCallOccurrence {
	messageId: string;
	contentIndex: number;
	toolCallId: string;
	toolName: string;
}

/** Optional native image channels alongside the existing text authorities. */
export interface AnswerImages {
	readonly answer?: readonly Readonly<ImageContent>[];
	readonly thinking?: readonly Readonly<ImageContent>[];
	readonly readingThinking?: readonly Readonly<ImageContent>[];
}

const imageMimeTypes = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const base64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function object(value: unknown): Record<string, unknown> {
	if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("Submission must contain objects");
	return value as Record<string, unknown>;
}
function keys(value: Record<string, unknown>, allowed: readonly string[], required: readonly string[] = allowed): void {
	if (Object.keys(value).some(key => !allowed.includes(key)) || required.some(key => !Object.hasOwn(value, key))) throw new Error("Unexpected or missing submission fields");
}
/** Detached copy that refuses anything JSON cannot carry (functions, cycles, non-finite numbers). */
function cloneJson(value: unknown): unknown {
	try { return JSON.parse(JSON.stringify(value)); }
	catch { throw new Error("Submission must be JSON"); }
}
function freeze<T>(value: T): T {
	if (value !== null && typeof value === "object") {
		for (const child of Object.values(value)) freeze(child);
		Object.freeze(value);
	}
	return value;
}

/** Structural browser validation only. Byte sniffing/normalization belongs to server admission. */
function prepareImage(value: unknown): Readonly<ImageContent> {
	const item = object(cloneJson(value));
	keys(item, ["type", "data", "mimeType"]);
	if (item.type !== "image" || typeof item.mimeType !== "string" || !imageMimeTypes.has(item.mimeType) || typeof item.data !== "string" || !item.data.length || !base64.test(item.data)) throw new Error("Submission images require PNG, JPEG, WebP or GIF native base64 image blocks");
	// Padding bits must be zero; accepting a permissive decoder's truncated input
	// would hide malformed data rather than validate native base64.
	if ((item.data.endsWith("==") && (alphabet.indexOf(item.data.at(-3)!) & 15) !== 0) || (item.data.endsWith("=") && !item.data.endsWith("==") && (alphabet.indexOf(item.data.at(-2)!) & 3) !== 0)) throw new Error("Submission image data must be canonical base64");
	return Object.freeze({ type: "image", data: item.data, mimeType: item.mimeType });
}
function imageList(value: unknown): readonly Readonly<ImageContent>[] {
	if (!Array.isArray(value)) throw new Error("Submission images must be an array");
	return value.map(prepareImage);
}
/** Detached transport array; structural validation only, with server byte processing still required. */
export function validateImageArray(value: unknown): ImageContent[] {
	return imageList(cloneJson(value)).map(image => ({ ...image }));
}
/** Validate optional transport channels and omit empty image arrays on write. */
export function validateAnswerImages(value: unknown): AnswerImages {
	const item = object(cloneJson(value));
	keys(item, ["answer", "thinking", "readingThinking"], []);
	const result: Record<string, readonly Readonly<ImageContent>[]> = {};
	for (const key of ["answer", "thinking", "readingThinking"] as const) {
		if (!Object.hasOwn(item, key)) continue;
		const images = imageList(item[key]);
		if (images.length) result[key] = images;
	}
	return freeze(result);
}
