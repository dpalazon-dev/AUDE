/**
 * Local speech-to-text: Parakeet TDT 0.6B v3 through whisper.cpp's
 * `parakeet-cli`, run as a child process per dictation (ticket 12i,
 * 2026-11-27). Nothing leaves the machine.
 *
 * Layout of the engine folder (LH_STT_DIR; packaged: resources/stt, set by
 * electron/main.cjs; dev: <repo>/vendor/stt, filled by scripts/stt-fetch.mjs):
 *   bin/parakeet-cli(.exe) + its ggml/parakeet libraries
 *   models/ggml-parakeet-tdt-0.6b-v3-q8_0.bin   (development only)
 * The engine ships in the installer; the model (about 670 MB) does not: the
 * app downloads it on request into %LOCALAPPDATA%\Aude\dictado\<model>
 * (src/server/stt-modelo.ts). In development a model under vendor/stt wins.
 *
 * GPU: the binaries are built with GGML_BACKEND_DL, so ggml loads the
 * Vulkan backend by itself when a driver and device exist and falls back to
 * the best CPU variant otherwise. No choice happens here.
 */
import childProcess from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CuerpoDemasiadoGrande, leerCuerpoAcotado } from "../core/cuerpo-acotado.ts";
import { DICTADO_MODELO, FALTA_DICTADO } from "../core/dictado-modelo.ts";
import { entornoDeHijo } from "../core/entorno-hijo.ts";
import { modeloGestionado } from "./stt-modelo.ts";

export const STT_MODEL_FILE = DICTADO_MODELO.file;
export const STT_SAMPLE_RATE = 16_000;
/** Ten minutes of 16-bit mono audio: a runaway recording, not a dictation. */
export const STT_MAX_PCM_BYTES = STT_SAMPLE_RATE * 2 * 600;
const STT_TIMEOUT_MS = 120_000;

export const STT_MISSING_MESSAGE = "El motor de dictado no está instalado";

export type SttEngine = { cli: string; model: string };

export function sttDir(env: Record<string, string | undefined> = process.env): string {
	// Absolute: the CLI runs with its own folder as the working directory.
	return path.resolve(/*turbopackIgnore: true*/ env.LH_STT_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), "vendor", "stt"));
}

/** parakeet-cli, or null when the engine is not installed. */
export function findSttCli(dir: string = sttDir()): string | null {
	const cli = path.join(/*turbopackIgnore: true*/ path.resolve(/*turbopackIgnore: true*/ dir), "bin", process.platform === "win32" ? "parakeet-cli.exe" : "parakeet-cli");
	return existsSync(/*turbopackIgnore: true*/ cli) ? cli : null;
}

/** The model: the one under the engine folder (development), else the downloaded one; null when neither exists. */
export function findSttModel(dir: string = sttDir()): string | null {
	const local = path.join(/*turbopackIgnore: true*/ path.resolve(/*turbopackIgnore: true*/ dir), "models", STT_MODEL_FILE);
	return existsSync(/*turbopackIgnore: true*/ local) ? local : modeloGestionado();
}

/** The engine's files, or null when any is missing. */
export function findSttEngine(dir: string = sttDir()): SttEngine | null {
	const cli = findSttCli(dir);
	const model = findSttModel(dir);
	return cli && model ? { cli, model } : null;
}

/** Transcribes 16 kHz mono 16-bit little-endian PCM into text. */
export type Transcriber = (pcm: Buffer, signal?: AbortSignal) => Promise<string>;

export class SttUnavailableError extends Error {
	constructor(message: string = STT_MISSING_MESSAGE) {
		super(message);
		this.name = "SttUnavailableError";
	}
}

/** A canonical 44-byte RIFF header in front of the PCM. */
export function pcmToWav(pcm: Buffer, sampleRate = STT_SAMPLE_RATE): Buffer {
	const header = Buffer.alloc(44);
	header.write("RIFF", 0, "ascii");
	header.writeUInt32LE(36 + pcm.length, 4);
	header.write("WAVE", 8, "ascii");
	header.write("fmt ", 12, "ascii");
	header.writeUInt32LE(16, 16); // fmt chunk size
	header.writeUInt16LE(1, 20); // PCM
	header.writeUInt16LE(1, 22); // mono
	header.writeUInt32LE(sampleRate, 24);
	header.writeUInt32LE(sampleRate * 2, 28); // byte rate
	header.writeUInt16LE(2, 32); // block align
	header.writeUInt16LE(16, 34); // bits per sample
	header.write("data", 36, "ascii");
	header.writeUInt32LE(pcm.length, 40);
	return Buffer.concat([header, pcm]);
}

/** Half the logical cores, 1..8 (measured: 8 threads on a 20-thread i7-13700H). */
function threadCount(): number {
	const cores = typeof os.availableParallelism === "function" ? os.availableParallelism() : os.cpus().length;
	return Math.max(1, Math.min(8, Math.floor(cores / 2)));
}

/** The real transcriber: WAV in a private temp folder, parakeet-cli, stdout. */
export function parakeetTranscriber(engine: SttEngine): Transcriber {
	return async (pcm, signal) => {
		const dir = await mkdtemp(path.join(/*turbopackIgnore: true*/ os.tmpdir(), "lh-stt-"));
		const wav = path.join(/*turbopackIgnore: true*/ dir, "dictado.wav");
		try {
			await writeFile(wav, pcmToWav(pcm));
			return await new Promise<string>((resolve, reject) => {
				const child = childProcess.spawn(engine.cli, ["-m", engine.model, "-f", wav, "-t", String(threadCount()), "-np"], {
					cwd: path.dirname(engine.cli),
					env: entornoDeHijo("stt"),
					windowsHide: true,
					stdio: ["ignore", "pipe", "pipe"],
				});
				const out: Buffer[] = [];
				const err: Buffer[] = [];
				child.stdout.on("data", (b: Buffer) => out.push(b));
				child.stderr.on("data", (b: Buffer) => err.push(b));
				const kill = () => child.kill();
				const timer = setTimeout(kill, STT_TIMEOUT_MS);
				signal?.addEventListener("abort", kill, { once: true });
				child.on("error", (e) => {
					clearTimeout(timer);
					reject(e);
				});
				child.on("close", (code) => {
					clearTimeout(timer);
					signal?.removeEventListener("abort", kill);
					if (signal?.aborted) return reject(new DOMException("Dictado cancelado", "AbortError"));
					if (code !== 0) {
						const tail = Buffer.concat(err).toString("utf8").trim().split(/\r?\n/).slice(-3).join(" ");
						return reject(new Error(`El motor de voz terminó con código ${code}${tail ? `: ${tail}` : ""}`));
					}
					resolve(Buffer.concat(out).toString("utf8").replace(/\s+/g, " ").trim());
				});
			});
		} finally {
			await rm(dir, { recursive: true, force: true }).catch(() => {});
		}
	};
}

/** The default transcriber, resolved per call so a model downloaded after launch is seen. */
export const localTranscriber: Transcriber = (pcm, signal) => {
	const cli = findSttCli();
	if (!cli) return Promise.reject(new SttUnavailableError());
	// The model is downloaded on request: without it the client offers to prepare it.
	const model = findSttModel();
	if (!model) return Promise.reject(new SttUnavailableError(FALTA_DICTADO));
	return parakeetTranscriber({ cli, model })(pcm, signal);
};

/** POST /api/stt/transcribe: raw PCM body → { text }. 503 when the engine is
 *  missing, 400 for an empty/odd/oversized body, 500 when the engine fails. */
export async function handleTranscribe(request: Request, transcribe: Transcriber = localTranscriber): Promise<Response> {
	const invalido = () => Response.json({ message: "Audio no válido" }, { status: 400 });
	// Un cuerpo que ya declara demasiado ni se empieza a leer; el resto se lee con tope, porque uno chunked no declara nada (H11).
	if (Number(request.headers.get("content-length") ?? 0) > STT_MAX_PCM_BYTES) return invalido();
	let body: Buffer;
	try { body = Buffer.from(await leerCuerpoAcotado(request, STT_MAX_PCM_BYTES)); }
	catch (error) {
		if (error instanceof CuerpoDemasiadoGrande) return invalido();
		throw error;
	}
	if (body.length === 0 || body.length % 2 !== 0) return invalido();
	try {
		const text = await transcribe(body, request.signal);
		return Response.json({ text });
	} catch (e) {
		if (e instanceof SttUnavailableError) return Response.json({ message: e.message }, { status: 503 });
		return Response.json({ message: e instanceof Error ? e.message : "Falló el motor de voz" }, { status: 500 });
	}
}
