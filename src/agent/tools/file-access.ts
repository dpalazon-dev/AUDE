import * as fs from "node:fs";
import * as path from "node:path";
import { chatDeLaLlamada } from "./concesiones-chat.ts";

/** Learner-source policy seam, based on lickbot's #157. The server supplies
 * current preferences per operation; agents never import the settings store.
 * Mandatory sensitive/credential denials remain in fs-shared, independently
 * of this OPTIONAL boundary. Empty is closed only when restricted is true. */
export interface FileAccessPolicy {
	restricted: boolean;
	folders: readonly string[];
	error?: string;
	/** Concesiones de la conversacion de ESTA llamada (las pone fileAccessPolicy, no el proveedor global). */
	grants?: readonly FileGrant[];
}
/** Por que se nego una ruta: codigo estable para el registro de decisiones (core/decision-seguridad.ts). */
export type MotivoDeDenegacion = "ruta-no-valida" | "red-o-dispositivo" | "nombre-reservado" | "ubicacion-protegida" | "destino-de-red" | "fuera-de-las-carpetas" | "sin-carpetas";

/** Una ruta que las herramientas de ficheros no abren. El mensaje es el de siempre; `motivo` y `ruta` son para el registro. */
export class AccesoDenegado extends Error {
	constructor(readonly motivo: MotivoDeDenegacion, readonly ruta: string, mensaje: string) {
		super(mensaje);
		this.name = "AccesoDenegado";
	}
}

/** Una concesion de conversacion tal como la ve la politica: ruta = realpath al conceder. */
export interface FileGrant {
	ruta: string;
	tipo: "archivo" | "carpeta";
}
export interface ResolvedFileAccessPolicy {
	restricted: boolean;
	/** Carpetas globales mas carpetas concedidas a la conversacion, ya como realpath actual. */
	folders: readonly string[];
	/** Ficheros concedidos a la conversacion (realpath). Ausente = ninguno. */
	files?: readonly string[];
	unavailable: readonly string[];
}

// Sin proveedor configurado se deniega: lo abierto solo existe si el usuario lo dejo explicito en Ajustes.
const CLOSED_POLICY: FileAccessPolicy = { restricted: true, folders: [] };
let currentPolicy: () => FileAccessPolicy = () => CLOSED_POLICY;
let currentGrants: (chatId: string) => readonly FileGrant[] = () => [];

export function setFileAccessPolicy(provider: () => FileAccessPolicy): void { currentPolicy = provider; }
/** Concesiones por conversacion, que aporta la composicion del servidor (el registro del chat). */
export function setConversationGrants(provider: (chatId: string) => readonly FileGrant[]): void { currentGrants = provider; }

/** Las concesiones de la conversacion en curso; sin conversacion, o si no se pueden leer, ninguna. */
function conversationGrants(): readonly FileGrant[] {
	const chatId = chatDeLaLlamada();
	if (!chatId) return [];
	try {
		return currentGrants(chatId).filter((grant) => grant && (grant.tipo === "archivo" || grant.tipo === "carpeta") && typeof grant.ruta === "string" && path.isAbsolute(grant.ruta) && !grant.ruta.includes("\0"));
	} catch { return []; }
}

export function fileAccessPolicy(): FileAccessPolicy {
	let policy: FileAccessPolicy;
	try { policy = currentPolicy(); }
	catch { throw new Error("File-access configuration error: preferences cannot be read. Repair File access in Settings → Agent → Tools."); }
	if (policy?.error) throw new Error(policy.error);
	if (!policy || typeof policy.restricted !== "boolean" || !Array.isArray(policy.folders) || policy.folders.some((folder) => typeof folder !== "string" || !path.isAbsolute(folder) || folder.includes("\0"))) {
		throw new Error("File-access configuration error: invalid policy. Repair File access in Settings → Agent → Tools.");
	}
	const grants = conversationGrants();
	return grants.length > 0 ? { ...policy, grants } : policy;
}

/** Comparison only: preserve the accepted #421 Windows namespace/ADS
 * semantics. The returned spelling is never used for opening a file. */
export function comparisonPath(absolute: string): string {
	let normalized = path.resolve(absolute);
	if (process.platform === "win32") {
		if (normalized.startsWith("\\\\?\\UNC\\")) normalized = `\\\\${normalized.slice(8)}`;
		else if (normalized.startsWith("\\\\?\\")) normalized = normalized.slice(4);
		const base = path.basename(normalized);
		const stream = base.indexOf(":");
		if (stream !== -1) normalized = path.join(path.dirname(normalized), base.slice(0, stream));
	}
	return normalized;
}

/** Windows reserved device names, with or without extension (CON, NUL, COM1, ...). */
const RESERVED_DEVICE_NAME = /^(?:con|prn|aux|nul|conin\$|conout\$|com[1-9\u00b9\u00b2\u00b3]|lpt[1-9\u00b9\u00b2\u00b3])$/i;
const VERBATIM_DRIVE = /^[\\/]{2}\?[\\/]([A-Za-z]:)(?:[\\/]([\s\S]*))?$/;

/** A network share (\\host\share) once Windows canonicalises it; false elsewhere. */
export function isUncPath(absolute: string): boolean {
	return process.platform === "win32" && comparisonPath(absolute).startsWith("\\\\");
}

/**
 * Purely lexical gate for a path typed or produced by the agent, to run BEFORE any filesystem call.
 * Even realpath/stat on \\attacker\share makes Windows open an SMB session and send the user's
 * NTLM hash (CWE-73/CWE-522). Rejected: NUL bytes, UNC (\\host\share, //host/share), \\?\UNC\,
 * the \\.\ device namespace, any \\?\ form other than \\?\X:\ (normalised to X:\) and, on
 * Windows, reserved DOS device names as any component (also with extension, trailing dots or
 * spaces). A plain UNC path is accepted only inside a network folder the learner added in Settings
 * (`networkFolders`, compared as text). Returns the path to use from here on.
 */
export function lexicalSourcePath(raw: string, networkFolders: () => readonly string[]): string {
	const refuse = (motivo: MotivoDeDenegacion, why: string): never => {
		const shown = raw.length > 200 ? `${raw.slice(0, 200)}…` : raw;
		throw new AccesoDenegado(motivo, raw, `Access denied: ${shown} is ${why}. Learner file tools only open local paths.`);
	};
	if (raw.includes("\0")) refuse("ruta-no-valida", "not a valid path");
	let text = raw;
	const verbatim = VERBATIM_DRIVE.exec(raw);
	if (verbatim) text = `${verbatim[1]}\\${verbatim[2] ?? ""}`;
	else if (/^[\\/]{2}/.test(raw)) {
		const device = /^[\\/]{2}[?.](?:[\\/]|$)/.test(raw);
		if (device || !networkFolders().some((folder) => isUncPath(folder) && isWithin(raw, folder))) refuse("red-o-dispositivo", "a network or device path");
	}
	if (process.platform === "win32") {
		for (const component of text.split(/[\\/]/)) {
			// "NUL.txt", "nul .txt", "CON...", "aux:stream" all open the device.
			const base = component.split(/[.:]/)[0]!.trimEnd();
			if (RESERVED_DEVICE_NAME.test(base)) refuse("nombre-reservado", "a reserved device name");
		}
	}
	return text;
}

/** Segment-aware containment; ignoreCase is ONLY for the existing home
 * denylist. Do not globally casefold configured allowed folders. */
export function isWithin(absolute: string, root: string, ignoreCase = false): boolean {
	let child = comparisonPath(absolute);
	let parent = comparisonPath(root);
	if (ignoreCase) { child = child.toLowerCase(); parent = parent.toLowerCase(); }
	const rel = path.relative(parent, child);
	return rel === "" || (rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

/** The accepted strict canonical resolver, including missing descendants.
 * Loops/permissions must not turn a source into an unchecked lexical path. */
export function realSourcePath(absolute: string): string {
	try { return fs.realpathSync.native(/* turbopackIgnore: true */ absolute); }
	catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
		const parent = path.dirname(absolute);
		return parent === absolute ? absolute : path.join(/* turbopackIgnore: true */ realSourcePath(parent), path.basename(absolute));
	}
}

/** One snapshot per tool call, shared by every root in a multi-root search.
 * Unmounted/unreadable roots never become a default-home fallback. */
export function resolvePolicy(policy: FileAccessPolicy = fileAccessPolicy()): ResolvedFileAccessPolicy {
	if (policy.error) throw new Error(policy.error);
	if (!policy.restricted) return { restricted: false, folders: [], unavailable: [] };
	const folders: string[] = [];
	const files: string[] = [];
	const unavailable: string[] = [];
	const addFolder = (real: string) => {
		if (folders.some((root) => isWithin(real, root))) return;
		for (let i = folders.length - 1; i >= 0; i--) if (isWithin(folders[i]!, real)) folders.splice(i, 1);
		folders.push(real);
	};
	for (const folder of policy.folders) {
		try {
			const real = fs.realpathSync.native(/* turbopackIgnore: true */ folder);
			if (!fs.statSync(/* turbopackIgnore: true */ real).isDirectory()) throw new Error("not a directory");
			fs.accessSync(/* turbopackIgnore: true */ real, fs.constants.R_OK | fs.constants.X_OK);
			addFolder(real);
		} catch { unavailable.push(`Unavailable allowed folder: ${folder}`); }
	}
	for (const grant of policy.grants ?? []) {
		if (grant.tipo === "archivo") { files.push(grant.ruta); continue; }
		try {
			// Una concesion guarda el realpath del momento. Si ahora resuelve a otro sitio (enlace o union
			// puestos despues) NO se adopta el destino nuevo: la concesion queda sin efecto.
			const real = fs.realpathSync.native(/* turbopackIgnore: true */ grant.ruta);
			if (comparisonPath(real) !== comparisonPath(grant.ruta)) throw new Error("moved");
			if (!fs.statSync(/* turbopackIgnore: true */ real).isDirectory()) throw new Error("not a directory");
			fs.accessSync(/* turbopackIgnore: true */ real, fs.constants.R_OK | fs.constants.X_OK);
			addFolder(real);
		} catch { unavailable.push(`Unavailable attached folder: ${grant.ruta}`); }
	}
	return { restricted: true, folders, files, unavailable };
}

/** Accept only canonical source locations contained by the snapshot. Source
 * symlinks resolve before containment; a link cannot escape the chosen roots.
 * fs-shared runs its mandatory named AND canonical denials before this gate. */
export function guardSourcePath(absolute: string, policy: ResolvedFileAccessPolicy = resolvePolicy()): string {
	const real = realSourcePath(absolute);
	// Un fichero concedido cubre exactamente ese realpath; una carpeta, su subarbol. Siempre sobre el realpath ACTUAL.
	if (policy.restricted && !policy.folders.some((folder) => isWithin(real, folder)) && !(policy.files ?? []).some((file) => comparisonPath(real) === comparisonPath(file))) {
		throw new AccesoDenegado("fuera-de-las-carpetas", absolute,
			`Access denied: ${absolute} is outside the allowed folders, or no allowed folders are available. ` +
			"Use ls without a path to list allowed folders, or ask the learner to adjust File access in Settings → Agent → Tools.",
		);
	}
	return real;
}
