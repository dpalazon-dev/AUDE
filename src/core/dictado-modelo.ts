/** Lo que el renderer, el servidor y los scripts comparten sobre el modelo de dictado (Parakeet). Sin imports de Node: lo carga también el navegador. */

/** Un modelo descargable: de dónde, con qué huella y cuánto pesa. */
export interface ModeloDictado {
	/** Nombre de la carpeta donde vive, bajo `%LOCALAPPDATA%\HarnessAcademico\dictado`. Un modelo distinto, otra carpeta. */
	version: string;
	file: string;
	url: string;
	sha256: string;
	size: number;
}

/** Parakeet TDT 0.6B v3, 8 bits (NVIDIA, CC-BY-4.0; conversión GGUF de ggml-org, MIT). No viene en el instalador: se descarga a petición.
 *  La URL fija una revisión (commit) del repositorio de Hugging Face, no `main`, para que el fichero y su SHA-256 no cambien con el tiempo:
 *  es el commit que subió este fichero (`X-Repo-Commit` de su URL `resolve`). */
export const DICTADO_MODELO: ModeloDictado = {
	version: "parakeet-tdt-0.6b-v3-q8_0",
	file: "ggml-parakeet-tdt-0.6b-v3-q8_0.bin",
	url: "https://huggingface.co/ggml-org/parakeet-GGUF/resolve/1a5397ea24a11208f2169d7bd133f4bfe52ae057/ggml-parakeet-tdt-0.6b-v3-q8_0.bin",
	sha256: "4d64e9e96c2792186d072fde0034df0ad670cf680a2f53069052ead827fd600e",
	size: 668757119,
};

export type EstadoDictado = "listo" | "falta" | "preparando" | "error";

export interface DictadoEstado {
	estado: EstadoDictado;
	/** Qué hace ahora, en español, mientras prepara («Descargando», «Comprobando»). */
	fase: string | null;
	/** Bytes ya descargados (también en «falta», si una descarga anterior quedó a medias y se retomará). */
	descargado: number;
	total: number;
	/** 0-100, entero; solo mientras prepara. */
	porcentaje: number | null;
	/** Por qué falló. */
	mensaje: string | null;
}

/** El tema del aviso `estudio-changed` que anuncia un cambio de estado. */
export const DICTADO_TEMA = "dictado-estado";
/** La operación de `/api/stt/model` (POST). */
export type OperacionDictado = "preparar" | "cancelar";
export const TAMANO_DICTADO = "≈670 MB";
/** Lo que dice el dictado cuando se intenta usar sin el modelo; la interfaz ofrece entonces preparar el dictado. */
export const FALTA_DICTADO = "Falta preparar el dictado.";
