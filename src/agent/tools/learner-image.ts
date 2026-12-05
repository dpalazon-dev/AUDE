import type { FileHandle } from "node:fs/promises";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { createHash } from "node:crypto";
import { resolveSourcePath } from "./fs-shared.ts";
import { openCheckedFile } from "./open-checked.ts";
import { detectSupportedImageMimeType, type ResizedImage } from "../image-processing/index.ts";
import { checkImageDimensions, MAX_LEARNER_IMAGE_BYTES } from "./learner-image-dimensions.ts";
import type { ImageSnapshot } from "../../core/contracts.ts";

/** One bounded, upright, metadata-free snapshot; path is provenance, not identity. */
export interface LearnerImage extends ImageSnapshot {
	path: string;
	snapshotId: string;
}

/** Bytes iniciales que bastan para reconocer el formato (los mismos que leia el sniff por ruta). */
const SNIFF_BYTES = 4100;

/**
 * Abre el fichero comprobado con la verificacion de H3 (mismo fichero, mismo realpath tras abrir) y valida tipo,
 * tamano y formato leyendo del descriptor. El llamante lo cierra.
 */
async function openLearnerImage(rawPath: string): Promise<{ absolute: string; handle: FileHandle }> {
	// Reuse the shared file-access policy, including canonical/symlink checks.
	const absolute = resolveSourcePath(rawPath);
	try {
		const { handle, stat } = await openCheckedFile(absolute);
		try {
			if (stat.size > BigInt(MAX_LEARNER_IMAGE_BYTES)) throw new Error("image exceeds 25 MiB; provide a smaller image");
			const head = Buffer.alloc(SNIFF_BYTES);
			const { bytesRead } = await handle.read(head, 0, SNIFF_BYTES, 0);
			if (!detectSupportedImageMimeType(head.subarray(0, bytesRead))) throw new Error("not a supported image (jpg, png, gif, webp, or bmp)");
			return { absolute, handle };
		} catch (error) { await handle.close().catch(() => {}); throw error; }
	} catch (error) {
		const reason = (error as NodeJS.ErrnoException).code === "ENOENT" ? "no such file" : error instanceof Error ? error.message : String(error);
		throw new Error(`Cannot open image ${absolute}: ${reason}`);
	}
}

export async function checkLearnerImage(rawPath: string): Promise<string> {
	const { absolute, handle } = await openLearnerImage(rawPath);
	await handle.close();
	return absolute;
}

async function readBounded(handle: FileHandle, signal?: AbortSignal): Promise<Uint8Array> {
	try {
		const chunks: Buffer[] = [];
		let length = 0;
		while (true) {
			signal?.throwIfAborted();
			const chunk = Buffer.alloc(Math.min(64 * 1024, MAX_LEARNER_IMAGE_BYTES + 1 - length));
			const { bytesRead } = await handle.read(chunk);
			if (!bytesRead) break;
			length += bytesRead;
			if (length > MAX_LEARNER_IMAGE_BYTES) throw new Error("Image exceeds 25 MiB; provide a smaller image");
			chunks.push(chunk.subarray(0, bytesRead));
		}
		return Buffer.concat(chunks, length);
	} finally { await handle.close(); }
}

async function normalize(bytes: Uint8Array, signal?: AbortSignal): Promise<ResizedImage> {
	signal?.throwIfAborted();
	const worker = new Worker(path.join(process.cwd(), "src/agent/image-processing/learner-image-worker.mjs"));
	try {
		return await new Promise((resolve, reject) => {
			const abort = () => reject(signal?.reason ?? new Error("Operation aborted"));
			const cleanup = () => signal?.removeEventListener("abort", abort);
			worker.once("message", (message: { result?: ResizedImage; error?: string }) => {
				cleanup();
				if (message.result) resolve(message.result);
				else reject(new Error(message.error ?? "Image normalization failed"));
			});
			worker.once("error", (error) => { cleanup(); reject(error); });
			worker.once("exit", (code) => { cleanup(); reject(new Error(`Image normalization worker exited (${code})`)); });
			signal?.addEventListener("abort", abort, { once: true });
			if (signal?.aborted) abort();
			else worker.postMessage({ bytes });
		});
	} finally { await worker.terminate(); }
}

export async function loadLearnerImage(rawPath: string, signal?: AbortSignal): Promise<LearnerImage> {
	signal?.throwIfAborted();
	const { absolute, handle } = await openLearnerImage(rawPath);
	const bytes = await readBounded(handle, signal);
	const mime = detectSupportedImageMimeType(bytes);
	if (!mime) throw new Error(`Not a supported image: ${absolute}`);
	checkImageDimensions(bytes, mime);
	const stored = await normalize(bytes, signal);
	signal?.throwIfAborted();
	if (stored.mimeType !== "image/png" && stored.mimeType !== "image/jpeg") throw new Error("Unexpected stored image format");
	const snapshotId = createHash("sha256").update(Buffer.from(stored.data, "base64")).digest("hex");
	return { path: absolute, snapshotId, mimeType: stored.mimeType, data: stored.data, width: stored.width, height: stored.height };
}
