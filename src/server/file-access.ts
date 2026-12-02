/** Current optional learner-source preferences, wired by the server
 * composition root into the #157 policy seam. Mandatory #421 protection
 * stays in fs-shared; do NOT add a whole data/userData denial here. */
import os from "node:os";
import path from "node:path";
import type { FileAccessPolicy, FileGrant } from "../agent/tools/file-access.ts";
import { chatStore } from "../store/chats.ts";
import { readFileAccessSettings } from "../store/settings.ts";

export function expandFolder(folder: string, home: string = os.homedir()): string {
	if (folder === "~") return home;
	if (folder.startsWith("~/")) return path.join(/*turbopackIgnore: true*/ home, folder.slice(2));
	if (!path.isAbsolute(folder)) throw new Error("Invalid file-access folder for this server filesystem");
	return path.resolve(/*turbopackIgnore: true*/ folder);
}

export function fileAccessPolicy(): FileAccessPolicy {
	const result = readFileAccessSettings();
	if (!result.ok) return { restricted: true, folders: [], error: result.error };
	return { restricted: result.settings.restricted, folders: result.settings.folders.map((folder) => expandFolder(folder)) };
}

/** Concesiones de lectura de una conversacion (el registro del chat), para la politica de cada llamada. */
export function conversationFileGrants(chatId: string): FileGrant[] {
	return chatStore.listFileGrants(chatId).map(({ ruta, tipo }) => ({ ruta, tipo }));
}

/** El usuario dejo guardado `restricted: false` de forma explicita: el agente lee todo el disco del usuario.
 *  La UI lo muestra como aviso permanente en Ajustes. Ausente o restringido = false; con la configuracion
 *  ilegible tambien (alli manda fileAccessConfigurationError y el acceso esta bloqueado). */
export function fileAccessUnrestricted(): boolean {
	const result = readFileAccessSettings();
	return result.ok && !result.settings.restricted;
}

/** Safe UI diagnostic, no raw JSON/file contents. A corrupt record must
 * not make the restriction toggle appear safely OFF while reads are blocked. */
export function fileAccessConfigurationError(): string | null {
	const result = readFileAccessSettings();
	return result.ok ? null : result.error;
}
