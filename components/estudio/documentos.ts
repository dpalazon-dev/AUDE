/**
 * Lo que el armazón lee de las operaciones de documentos del Estudio
 * (`src/estudio/documents/`) y la subida por trozos que antes hacía su
 * vista de Biblioteca (`library-view.ts`). El núcleo no importa el código del
 * Estudio: estos tipos copian la forma que devuelven sus operaciones.
 */
import { llamarEstudio } from "./llamar";

export type EstadoDocumento = "procesando" | "listo" | "error";

/** `StudyDocument`: un PDF incorporado con Document Intelligence de KBOL, o un texto, un Markdown o un programa, que se lee y se cita por líneas. */
export interface DocumentoEstudio {
	id: string;
	revision: number;
	title: string;
	path: string;
	status: EstadoDocumento;
	error: string | null;
	startedAt: string;
	finishedAt: string | null;
	paginas: number | null;
	contraste: { recuerdo: number; respaldo: number; paginasSinTexto: number[] } | null;
	revisar: string[];
	areaId: string | null;
	/** Presente si el documento se lee por líneas (`texto` de Estudio); ausente en un PDF. */
	texto?: { markdown: boolean; lineas: number } | null;
}

/** `DocumentDetail`: la estructura extraída del documento. */
export interface DetalleDocumento {
	document: DocumentoEstudio;
	secciones: { clave: string; titulo: string | null; numero: string | null; tipo: string | null; paginas: number[] }[];
	tablas: { clave: string; leyenda: string | null; paginas: number[] }[];
	figuras: { clave: string; leyenda: string | null; paginas: number[] }[];
	referencias: { clave: string; texto: string }[];
	avisos: string[];
}

/** `PageView`: una página tal como la pinta el lector. */
export interface BloquePagina { clave: string; kind: "seccion" | "tabla" | "figura"; heading: string | null; text: string }
export interface PaginaDocumento { documentId: string; title: string; page: number; total: number; blocks: BloquePagina[] }

/** `LinesView`: un texto tal como lo pinta el lector, línea a línea; la línea `n` es `lines[n - 1]`. El índice sale de los títulos de un Markdown. */
export interface LineasDocumento {
	documentId: string;
	title: string;
	total: number;
	lines: string[];
	indice: { titulo: string; nivel: number; linea: number }[];
	/** El texto es una conversión del original (Word, hoja, HTML), cuya fidelidad no se contrasta con él. */
	convertida: boolean;
}

/** Un rango de líneas, ambas incluidas y contadas desde 1; una sola línea tiene `inicio === fin`. */
export interface RangoDeLineas { inicio: number; fin: number }
/** Dónde está un pasaje: un número es una página (de un PDF) y un rango son líneas (de un texto). */
export type Ubicacion = number | RangoDeLineas;

/** `QuoteCheck`: si una cita literal está en la página, o en las líneas, del documento. */
export interface ComprobacionCita { estado: "resuelta" | "rota" | "no_comprobable"; motivo: string; convertida?: true }

export const ESTADO_DOCUMENTO: Record<EstadoDocumento, string> = { procesando: "Incorporando", listo: "Listo", error: "Error" };
export const ESTADO_CITA: Record<ComprobacionCita["estado"], string> = { resuelta: "Cita verificada", rota: "Cita rota", no_comprobable: "No comprobable" };

/** La cautela de una cita contra una conversión a texto (Word, hoja, HTML): se dice junto a cada «Cita verificada», nunca se oculta. */
export const CAUTELA_DE_CONVERSION = "verificada en la conversión a texto, sin contraste con el original";

/** Lo que se dice de una cita comprobada: su estado y el motivo y, si es «Cita verificada» contra una conversión, la cautela. */
export function lineaDeCita(c: ComprobacionCita): string {
	return `${ESTADO_CITA[c.estado]}: ${c.motivo}${c.estado === "resuelta" && c.convertida ? ` (${CAUTELA_DE_CONVERSION})` : ""}`;
}

/** Lo que se lee de un rango de líneas: «l. 12–18», o «l. 12» si es una. Paralelo a «p. 4». */
export function localizadorDeLineas({ inicio, fin }: RangoDeLineas): string {
	return inicio === fin ? `l. ${inicio}` : `l. ${inicio}–${fin}`;
}

/** El rango de un localizador escrito «l. 12–18», «l. 12-18» o «l. 12»; null si no lo es o el rango está vacío o al revés. */
export function lineasDeLocalizador(localizador: string): RangoDeLineas | null {
	const m = /^l\.\s*(\d+)(?:\s*[-–—]\s*(\d+))?$/i.exec(localizador.trim());
	if (!m) return null;
	const inicio = Number(m[1]), fin = m[2] === undefined ? inicio : Number(m[2]);
	return inicio >= 1 && fin >= inicio ? { inicio, fin } : null;
}

/** El localizador de una ubicación: «p. 41» o «l. 12–18». */
export const localizadorDe = (u: Ubicacion): string => (typeof u === "number" ? `p. ${u}` : localizadorDeLineas(u));

/** La ubicación como la piden las operaciones de Estudio: `page` o `lines`. */
export const entradaDeUbicacion = (u: Ubicacion): { page: number } | { lines: { start: number; end: number } } =>
	typeof u === "number" ? { page: u } : { lines: { start: u.inicio, end: u.fin } };

/** El rótulo de una sección: número y título sin repetir (`sectionLabel` de Estudio). */
export function rotuloSeccion(numero: string | null | undefined, titulo: string | null | undefined): string {
	const t = (titulo ?? "").trim();
	const n = (numero ?? "").trim();
	if (!n) return t;
	if (!t) return n;
	return t === n || t.startsWith(`${n} `) || t.startsWith(`${n}.`) ? t : `${n} ${t}`;
}

export const RUTA_BIBLIOTECA = "/biblioteca";
/** El ancla de la zona de subir de Biblioteca: «Añadir material» del inicio salta ahí con el botón de elegir archivos enfocado. */
export const ANCLA_SUBIR = "subir";

/** El lector de un documento; abierto desde una unidad, lleva la unidad para vincular lo que se capture. */
export function rutaLector(documentId: string, opciones: { unidad?: string; pagina?: number; lineas?: RangoDeLineas } = {}): string {
	const q = new URLSearchParams();
	if (opciones.unidad) q.set("unidad", opciones.unidad);
	if (opciones.pagina) q.set("pagina", String(opciones.pagina));
	if (opciones.lineas) q.set("lineas", `${opciones.lineas.inicio}-${opciones.lineas.fin}`);
	const consulta = q.toString();
	return `${RUTA_BIBLIOTECA}/${encodeURIComponent(documentId)}${consulta ? `?${consulta}` : ""}`;
}

/** La última página leída de cada documento se recuerda en este navegador. */
const clavePagina = (documentId: string) => `estudio:lector:${documentId}:pagina`;
export function paginaRecordada(documentId: string): number | null {
	try {
		const n = Number(window.localStorage.getItem(clavePagina(documentId)));
		return Number.isSafeInteger(n) && n >= 1 ? n : null;
	} catch { return null; }
}
export function recordarPagina(documentId: string, pagina: number): void {
	try { window.localStorage.setItem(clavePagina(documentId), String(pagina)); } catch { /* sin almacenamiento, no se recuerda */ }
}

/** Lo que hace falta de un archivo para subirlo: un `File` del navegador sirve. */
export interface ArchivoSubida { name: string; size: number; slice(start: number, end: number): { arrayBuffer(): Promise<ArrayBuffer> } }
export interface ProgresoSubida { name: string; sent: number; total: number }

function aBase64(bytes: Uint8Array): string {
	let binario = "";
	for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(binario);
}

/** Envía un archivo por trozos (las llamadas a Estudio son JSON con tope de tamaño): un PDF pasa a Document Intelligence y un texto se incorpora tal cual. */
export async function subirArchivo(archivo: ArchivoSubida, alAvanzar: (p: ProgresoSubida) => void): Promise<DocumentoEstudio> {
	const { uploadId, chunkBytes } = await llamarEstudio<{ uploadId: string; chunkBytes: number }>("subir-inicio", { name: archivo.name, bytes: archivo.size });
	try {
		for (let index = 0, offset = 0; offset < archivo.size; index++, offset += chunkBytes) {
			const bytes = new Uint8Array(await archivo.slice(offset, Math.min(offset + chunkBytes, archivo.size)).arrayBuffer());
			await llamarEstudio("subir-trozo", { uploadId, index, data: aBase64(bytes) });
			alAvanzar({ name: archivo.name, sent: Math.min(offset + chunkBytes, archivo.size), total: archivo.size });
		}
		return await llamarEstudio<DocumentoEstudio>("subir-fin", { uploadId });
	} catch (error) {
		await llamarEstudio("subir-cancelar", { uploadId }).catch(() => {});
		throw error;
	}
}

/** Las entidades de una captura, una por línea: `dataset: AlphaSet` (`parseEntityLines` de Estudio). */
export function entidadesDe(texto: string): { nombre: string; clase_entidad?: string }[] {
	return texto.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(linea => {
		const m = /^([\p{L}\p{N}_-]+)\s*:\s*(.+)$/u.exec(linea);
		if (!m) return { nombre: linea };
		return { nombre: m[2]!.trim(), clase_entidad: m[1]!.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "") };
	});
}
