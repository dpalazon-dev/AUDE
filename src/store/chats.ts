/**
 * ChatStore — the fs JSON adapter (one file per chat in data/chats/).
 *
 * Implements core/ports.ts ChatStore; the record shapes live in
 * core/contracts.ts (ChatRecord/ChatSummary). Idioms: sync fs, tiny
 * records, id-guarded filenames, JSON with tab indentation. Wired in the
 * composition root (src/server/stores.ts); nothing else constructs it.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { PATHS } from "../../config.ts";
import { emit } from "../core/events.ts";
import type { ChatStore } from "../core/ports.ts";
import type { ChatFlags, ChatRecord, ConcesionChat, ChatSettings, ChatSummary, ExtractionRunUsage, ImageSnapshot, PlanTree, SideChatThread, TurnUsage } from "../core/contracts.ts";
import { CURRENT_CHAT_VERSION } from "../core/contracts.ts";
import type { LhMessage } from "../core/native-messages.ts";
import { activeProblemOf, danglingQuestionOf } from "../core/native-messages.ts";
import { phaseAt3Lh } from "../core/phases.ts";
import { tituloDeRama } from "../core/bifurcar.ts";
import { removeLeftoverTemps, writeFileAtomicSync } from "./atomic-write.ts";

function chatFile(id: string): string {
	if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error(`Invalid chat id: ${id}`);
	return path.join(/* turbopackIgnore: true */ PATHS.chats, `${id}.json`);
}

/** THE SILENCE LAW (push S6, 2026-10-02): chats-changed announces ONLY
 *  list-SHAPE mutations — createChat, renameChat, deleteChat (below,
 *  each emits post-write). The content writers (saveMessages,
 *  appendTurnUsage, appendExtractionUsage, saveSettings, saveTree) are
 *  DELIBERATELY SILENT: saveMessages fires per turn-persist and would
 *  spam the bus, and every list-visible change it causes (title, order,
 *  phase, busy, pendingQuestion) is already announced by turn-started /
 *  turn-settled, which the sidebar refetches on. Silence here is law,
 *  not oversight. */
function createChat(title: string, kind?: "practice"): ChatRecord {
	const now = new Date().toISOString();
	const record: ChatRecord = {
		id: `chat_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 8)}`,
		title: title.trim() || "Conversación sin título",
		createdAt: now,
		updatedAt: now,
		messages: [],
		// Practice sessions carry the marker; teach stays ABSENT (absence
		// reads as teach — pre-practice records never migrate).
		...(kind === "practice" ? { kind: "practice" as const } : {}),
	};
	fs.mkdirSync(PATHS.chats, { recursive: true });
	writeChat(record);
	emit("chats-changed", {});
	return { ...record, version: CURRENT_CHAT_VERSION }; // the in-memory twin of what landed on disk
}

/** THE WRITE CHOKE POINT (schema-versioning wave, owner 2026-10-10): every
 *  record persist goes through here and carries the CURRENT version stamp —
 *  lazy migration means existing files only get stamped on their next write.
 *  A future-version guard lives on the read side (getChat). */
function writeChat(record: ChatRecord): void {
	writeFileAtomicSync(chatFile(record.id), JSON.stringify({ ...record, version: CURRENT_CHAT_VERSION }, null, "\t"), { allowInPlaceFallback: true });
}

function getChat(id: string): ChatRecord | null {
	let parsed: unknown;
	try {
		parsed = JSON.parse(fs.readFileSync(/* turbopackIgnore: true */ chatFile(id), "utf-8"));
	} catch {
		return null;
	}
	// Honest refusal (owner ruling 2026-10-10): a record stamped NEWER than
	// this build (the downgrade scenario) reads as absent, never misparsed —
	// the next read-modify-write must not rewrite what it doesn't understand.
	const v = (parsed as { version?: unknown }).version;
	if (typeof v === "number" && v > CURRENT_CHAT_VERSION) {
		console.error(`[chat ${id}] record stamped with schema version ${v} > ${CURRENT_CHAT_VERSION} — this app build is older; refusing to read it`);
		return null;
	}
	return parsed as ChatRecord;
}

function listChats(): ChatSummary[] {
	try {
		fs.mkdirSync(PATHS.chats, { recursive: true });
		return fs
			.readdirSync(/* turbopackIgnore: true */ PATHS.chats)
			.filter((f) => f.endsWith(".json"))
			.map((f) => getChat(f.slice(0, -5)))
			.filter((r): r is ChatRecord => r !== null)
			.map(({ messages, tree, turns, extractions, imageSnapshots: _imageSnapshots, sideChats: _sideChats, concesiones: _concesiones, datosPrivados: _datosPrivados, divulgacionInvestigacion: _divulgacion, ...summary }) => {
				// Per-record isolation (Wave B): a record whose messages fail the
				// projection (e.g. pre-Wave-B UIMessage-format scratch — the
				// zero-back-compat wipe makes these "corrupt") must not blank the
				// whole sidebar — same isolation getChat's per-file catch gives.
				try {
					return {
						// turns and extractions stay out of the list payload (list =
						// summaries; usage aggregates ride the full record, the picker
						// never needs them).
						...summary,
						// Normalized kind: absent record field reads as teach.
						kind: summary.kind ?? "teach",
						messageCount: messages.length,
						// Record-derived status for the session picker: phase from the
						// transcript's explicit events (probe_done concluded / verdict
						// accepted — docs/archive/probe-teach-split.md §4), pending question
						// from the native dangling-call scan. Wave D: both folds read
						// the NATIVE record (core/phases.ts phaseAt3Lh +
						// native-messages.ts danglingQuestionOf). Liveness (busy) is
						// NOT record-derived — the API route merges it (ChatListItem).
						phase: phaseAt3Lh(messages),
						pendingQuestion: danglingQuestionOf(messages) !== null,
						// Practice: a posed problem with no conclude (the sidebar's
						// "Problem waiting"); false on teaching sessions, which
						// have no problem tool.
						pendingProblem: activeProblemOf(messages) !== null,
					};
				} catch (err) {
					console.error(`[chat ${summary.id}] summary projection failed:`, err);
					return null;
				}
			})
			.filter((s) => s !== null)
			.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	} catch {
		return [];
	}
}

/** Persist the full native message list (the record IS the agent state —
 *  Wave B: replay is state.messages = record.messages). SILENT by the
 *  events law — see the SILENCE LAW comment at createChat. */
function saveMessages(id: string, messages: LhMessage[]): void {
	const record = getChat(id);
	if (!record) throw new Error(`Chat not found: ${id}`);
	// Side-delivery watermarks are part of the appended native entries,
	// so input + updates commit together without mutating thread history.
	record.messages = messages;
	record.updatedAt = new Date().toISOString();
	writeChat(record);
}

/** A synchronous read/merge/write keeps concurrent worker and turn writes from losing snapshots. */
function saveImageSnapshot(id: string, snapshotId: string, image: ImageSnapshot): void {
	if (!/^[a-f0-9]{64}$/.test(snapshotId) || createHash("sha256").update(Buffer.from(image.data, "base64")).digest("hex") !== snapshotId) {
		throw new Error("Invalid image snapshot identity");
	}
	const record = getChat(id);
	if (!record) throw new Error(`Chat not found: ${id}`);
	if (record.imageSnapshots?.[snapshotId]) return;
	record.imageSnapshots = { ...record.imageSnapshots, [snapshotId]: {
		mimeType: image.mimeType, data: image.data, width: image.width, height: image.height,
	} };
	writeChat(record);
}

/** Append one usage entry to the record's turn log — idempotent per
 * turn id: each REQUEST carries its own id, so a replay of the same turn's
 * persist appends once, while continuation turns (which share a response
 *  message id) each keep their usage. */
function appendTurnUsage(id: string, entry: TurnUsage): void {
	const record = getChat(id);
	if (!record) throw new Error(`Chat not found: ${id}`);
	record.turns = record.turns?.some((t) => t.id === entry.id)
		? record.turns
		: [...(record.turns ?? []), entry];
	writeChat(record);
}

/** Append one extraction-run usage entry to the record's extractions
 * log — idempotent per startedAt: a retry that reaches the append twice
 * (abort replays) does not double-count spend. */
function appendExtractionUsage(id: string, entry: ExtractionRunUsage): void {
	const record = getChat(id);
	if (!record) throw new Error(`Chat not found: ${id}`);
	record.extractions = record.extractions?.some((r) => r.startedAt === entry.startedAt)
		? record.extractions
		: [...(record.extractions ?? []), entry];
	writeChat(record);
}

/** Persist the per-chat model/thinking settings — replace-whole (the
 * picker sends the complete object; absent = config defaults). */
function saveSettings(id: string, settings: ChatSettings): void {
	const record = getChat(id);
	if (!record) throw new Error(`Chat not found: ${id}`);
	// Like saveTree: a settings tweak is not conversation activity, so it
	// deliberately does NOT bump updatedAt (sidebar order must not churn).
	record.settings = settings;
	writeChat(record);
}

/** Rename a session (the header's click-to-edit title, 2026-09-17). Like
 * saveSettings, a rename is NOT conversation activity: updatedAt stays put
 * so sidebar order never churns. Same fallback as createChat — the empty
 * string becomes "Conversación sin título" (the API gate rejects it first; this
 * is the honest floor for any other caller). */
function renameChat(id: string, title: string): ChatRecord {
	const record = getChat(id);
	if (!record) throw new Error(`Chat not found: ${id}`);
	record.title = title.trim() || "Conversación sin título";
	writeChat(record);
	emit("chats-changed", {});
	return record;
}

/** HarnessAcademico (harness conversacional): fijar y archivar. Como
 *  renombrar, no es actividad: updatedAt no cambia y la lista no se reordena.
 *  Un `false` borra la marca en lugar de guardarla. */
function setChatFlags(id: string, flags: ChatFlags): ChatRecord {
	const record = getChat(id);
	if (!record) throw new Error(`Chat not found: ${id}`);
	for (const key of ["pinned", "archived"] as const) {
		if (flags[key] === true) record[key] = true;
		else if (flags[key] === false) delete record[key];
	}
	writeChat(record);
	emit("chats-changed", {});
	return record;
}

/** HarnessAcademico: una rama nueva con un prefijo del historial del
 *  original (core/bifurcar.ts lo corta). Copia lo que el historial necesita
 *  para seguir igual (tipo, ajustes de modelo, árbol del plan e imágenes);
 *  el uso, las extracciones y los hilos al margen se quedan en el original. */
function forkChat(sourceId: string, messages: LhMessage[], messageId: string): ChatRecord {
	const source = getChat(sourceId);
	if (!source) throw new Error(`Chat not found: ${sourceId}`);
	const now = new Date().toISOString();
	const record: ChatRecord = {
		id: `chat_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 8)}`,
		title: tituloDeRama(source.title),
		createdAt: now,
		updatedAt: now,
		messages: structuredClone(messages),
		...(source.kind ? { kind: source.kind } : {}),
		...(source.settings ? { settings: structuredClone(source.settings) } : {}),
		...(source.tree ? { tree: structuredClone(source.tree) } : {}),
		...(source.imageSnapshots ? { imageSnapshots: structuredClone(source.imageSnapshots) } : {}),
		// La rama copia los mensajes, asi que hereda la marca de datos privados; el permiso de investigar NO se hereda.
		...(source.datosPrivados === true ? { datosPrivados: true } : {}),
		forkedFrom: { chatId: source.id, messageId, title: source.title },
	};
	fs.mkdirSync(PATHS.chats, { recursive: true });
	writeChat(record);
	emit("chats-changed", {});
	return { ...record, version: CURRENT_CHAT_VERSION };
}

/** HarnessAcademico: los mensajes fijados de la conversación (ids de la vista). */
function setPinnedMessages(id: string, messageIds: string[]): ChatRecord {
	const record = getChat(id);
	if (!record) throw new Error(`Chat not found: ${id}`);
	const unicos = [...new Set(messageIds)];
	if (unicos.length > 0) record.pinnedMessages = unicos;
	else delete record.pinnedMessages;
	writeChat(record);
	return record;
}

/** Delete the session record file entirely (session-deletion wave 6,
 *  owner 2026-09-22). False when the id is unknown — the route turns that
 *  into a 404. The record's graph traces and jobs are the route's
 *  choreography (core/graph-deletion.ts), not the store's. */
function deleteChat(id: string): boolean {
	try {
		fs.unlinkSync(chatFile(id));
		removeLeftoverTemps(chatFile(id));
		emit("chats-changed", {}); // only a real removal — the present-entry law
		return true;
	} catch {
		return false; // never existed, already deleted, or unreadable — same answer
	}
}

/** Persist the session plan tree (plan tools call this in execute). */
function saveTree(id: string, tree: PlanTree): void {
	const record = getChat(id);
	if (!record) throw new Error(`Chat not found: ${id}`);
	record.tree = tree;
	// Deliberately does NOT bump updatedAt: tree mutations piggyback on the
	// turn's saveMessages, and sidebar ordering shouldn't churn on tree edits.
	writeChat(record);
}

/** Side-question threads (2026-11-02): one synchronous read-modify-write,
 *  so a concurrent turn's saveMessages (which re-reads the record) never
 *  loses a thread and a thread write never loses messages. Null when the
 *  chat is gone (a side answer finishing after session deletion). Silent
 *  and not conversation activity, like saveSettings. */
function updateSideChats(id: string, update: (threads: SideChatThread[]) => SideChatThread[]): SideChatThread[] | null {
	const record = getChat(id);
	if (!record) return null;
	const next = update(record.sideChats ?? []);
	if (next.length > 0) record.sideChats = next;
	else delete record.sideChats;
	writeChat(record);
	return next;
}

/** Lectura saneada de las concesiones de un registro (los viejos no las tienen): solo entradas con la forma
 *  exacta, una ruta absoluta sin NUL y un instante ISO. Lo ilegible se descarta, nunca se interpreta. */
function concesionesValidas(record: ChatRecord | null): ConcesionChat[] {
	const raw: unknown = record?.concesiones;
	if (!Array.isArray(raw)) return [];
	const out: ConcesionChat[] = [];
	for (const entry of raw) {
		if (!entry || typeof entry !== "object") continue;
		const { ruta, tipo, concedida } = entry as Record<string, unknown>;
		if (typeof ruta !== "string" || !path.isAbsolute(ruta) || ruta.includes("\0")) continue;
		if (tipo !== "archivo" && tipo !== "carpeta") continue;
		if (typeof concedida !== "string" || Number.isNaN(Date.parse(concedida))) continue;
		if (out.some((e) => e.ruta === ruta)) continue;
		out.push({ ruta, tipo, concedida });
	}
	return out;
}

function listFileGrants(id: string): ConcesionChat[] {
	return concesionesValidas(getChat(id));
}

/** Lectura-modificacion-escritura sincrona, como las demas marcas del registro. Mismo realpath = misma concesion. */
function addFileGrant(id: string, grant: ConcesionChat): ConcesionChat[] {
	const record = getChat(id);
	if (!record) throw new Error(`Chat not found: ${id}`);
	const current = concesionesValidas(record);
	const next = current.some((e) => e.ruta === grant.ruta) ? current : [...current, { ruta: grant.ruta, tipo: grant.tipo, concedida: grant.concedida }];
	record.concesiones = next;
	writeChat(record);
	return next;
}

function removeFileGrant(id: string, ruta: string): ConcesionChat[] {
	const record = getChat(id);
	if (!record) throw new Error(`Chat not found: ${id}`);
	const next = concesionesValidas(record).filter((e) => e.ruta !== ruta);
	if (next.length > 0) record.concesiones = next;
	else delete record.concesiones;
	writeChat(record);
	return next;
}

function markPrivateData(id: string): void {
	const record = getChat(id);
	if (!record || record.datosPrivados === true) return;
	record.datosPrivados = true;
	writeChat(record);
}

function researchDisclosure(id: string): { privateData: boolean; granted?: string } {
	const record = getChat(id);
	const granted: unknown = record?.divulgacionInvestigacion;
	const valida = typeof granted === "string" && !Number.isNaN(Date.parse(granted));
	return { privateData: record?.datosPrivados === true, ...(valida ? { granted } : {}) };
}

function setResearchDisclosure(id: string, granted: string | null): void {
	const record = getChat(id);
	if (!record) throw new Error(`Chat not found: ${id}`);
	if (granted === null) delete record.divulgacionInvestigacion;
	else record.divulgacionInvestigacion = granted;
	writeChat(record);
}

export const chatStore: ChatStore = {
	createChat,
	getChat,
	listChats,
	saveMessages,
	saveImageSnapshot,
	saveTree,
	saveSettings,
	renameChat,
	deleteChat,
	appendTurnUsage,
	appendExtractionUsage,
	updateSideChats,
	setChatFlags,
	forkChat,
	setPinnedMessages,
	listFileGrants,
	addFileGrant,
	removeFileGrant,
	markPrivateData,
	researchDisclosure,
	setResearchDisclosure,
};
