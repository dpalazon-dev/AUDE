import type { BigIntStats } from "node:fs";
import * as fs from "node:fs/promises";
import { comparisonPath, realSourcePath } from "./file-access.ts";

/**
 * Abrir el fichero que se COMPROBO, no otro (H3: TOCTOU / sustitucion).
 *
 * resolveSourcePath devuelve el realpath que paso la politica y la lista de denegacion. Entre esa comprobacion y
 * la apertura, alguien con acceso de escritura puede cambiar un componente por un enlace o una union (o el
 * propio fichero) y la apertura por ruta iria a otro sitio. Aqui se abre el descriptor y se comprueba que:
 *   1. el fichero abierto (fstat) es el mismo que `stat` de la ruta comprobada tomado ANTES de abrir (dev + ino y
 *      tipo regular), y tambien el de despues;
 *   2. el realpath de la ruta, recalculado DESPUES de abrir, sigue siendo ella misma (un enlace o una union
 *      puestos entre medias, en cualquier componente, la desvian).
 * Cualquier diferencia deniega. La lectura se hace por el descriptor, no volviendo a abrir la ruta.
 *
 * Los numeros se piden como bigint: Node expone en Windows el indice de fichero de NTFS (identidad fiable) y como
 * Number perderia precision por encima de 2^53. Algunos sistemas (FAT/exFAT, ciertas redes) devuelven ino 0, que no
 * identifica nada: entonces se exige ademas el mismo tamano y la misma fecha de modificacion, que es la comprobacion
 * mas fuerte disponible. No protege de un usuario del sistema hostil y concurrente con permisos para cambiar el
 * fichero a la vez que el descriptor (ver el comentario de resolveSourcePath).
 */

/** La identidad de un fichero tal como se vio al abrirlo. */
export interface FileIdentity {
	dev: bigint;
	ino: bigint;
	size: bigint;
	mtimeNs: bigint;
}

export function identityOf(stat: BigIntStats): FileIdentity {
	return { dev: stat.dev, ino: stat.ino, size: stat.size, mtimeNs: stat.mtimeNs };
}

function deniedChange(checked: string, why: string): Error {
	return new Error(`Access denied: ${checked} ${why}. Learner file tools only open the file that passed the access check.`);
}

function sameFile(a: BigIntStats, b: BigIntStats): boolean {
	if (!a.isFile() || !b.isFile()) return false;
	if (a.dev !== b.dev || a.ino !== b.ino) return false;
	return a.ino !== 0n || (a.size === b.size && a.mtimeNs === b.mtimeNs);
}

/** El camino sigue siendo el realpath comprobado: ningun componente se ha convertido en enlace o union. */
function assertStillCanonical(checked: string): void {
	let now: string;
	try { now = realSourcePath(checked); }
	catch { throw deniedChange(checked, "can no longer be resolved to the location that was checked"); }
	if (comparisonPath(now) !== comparisonPath(checked)) throw deniedChange(checked, "now resolves to a different location than the one that was checked");
}

/**
 * Abre `checked` (un realpath ya validado) para lectura y verifica que es el mismo fichero. El llamante lee de
 * `handle` y lo cierra. Un fichero ausente o ilegible lanza el error normal del sistema (ENOENT...).
 */
export async function openCheckedFile(checked: string): Promise<{ handle: fs.FileHandle; stat: BigIntStats }> {
	const before = await fs.stat(checked, { bigint: true });
	if (!before.isFile()) throw new Error(`Cannot read ${checked}: it is not a regular file`);
	const handle = await fs.open(checked, "r");
	try {
		const opened = await handle.stat({ bigint: true });
		if (!sameFile(before, opened)) throw deniedChange(checked, "changed between the access check and opening it");
		assertStillCanonical(checked);
		const after = await fs.stat(checked, { bigint: true });
		if (!sameFile(after, opened)) throw deniedChange(checked, "changed while it was being opened");
		return { handle, stat: opened };
	} catch (error) {
		await handle.close().catch(() => {});
		throw error;
	}
}

/**
 * Para lecturas repetidas por ruta de un fichero ya abierto y verificado (el lector de PDF abre el mismo fichero
 * varias veces durante el job): comprueba que la ruta sigue siendo ella misma y que el fichero sigue siendo el que se
 * vio al abrirlo (misma identidad, tamano y fecha). Se llama antes y despues de cada lectura.
 */
export async function assertSameFile(checked: string, identity: FileIdentity): Promise<void> {
	assertStillCanonical(checked);
	const now = await fs.stat(checked, { bigint: true });
	if (!now.isFile() || now.dev !== identity.dev || now.ino !== identity.ino || now.size !== identity.size || now.mtimeNs !== identity.mtimeNs) {
		throw deniedChange(checked, "changed while it was being read");
	}
}
