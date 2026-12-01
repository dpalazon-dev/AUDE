/** Lo que el renderer y el servidor comparten sobre la lectura de PDF (Docling). Sin imports de Node: lo carga también el navegador. */
export type EstadoDocling = 'listo' | 'falta' | 'preparando' | 'error';

export interface DoclingEstado {
  estado: EstadoDocling;
  /** Qué hace ahora, en español («Descargando paquetes»), mientras prepara. */
  fase: string | null;
  /** La última línea que escribió uv, para que se vea que avanza. */
  linea: string | null;
  /** Por qué falló, o por qué todavía no se puede preparar. */
  mensaje: string | null;
  /** Si «Preparar la lectura de PDF» puede ejecutarse ahora (KBOL listo y Docling aún sin preparar). */
  puede: boolean;
}

/** El tema del aviso `estudio-changed` que anuncia un cambio de estado. */
export const DOCLING_TEMA = 'docling-estado';
/** Las operaciones de `/api/estudio`. */
export const OP_DOCLING_ESTADO = 'docling-estado';
export const OP_DOCLING_PREPARAR = 'docling-preparar';
export const OP_DOCLING_CANCELAR = 'docling-cancelar';
/** Empieza el error de un documento que no se pudo incorporar porque falta preparar la lectura de PDF; la Biblioteca ofrece entonces el botón. */
export const FALTA_DOCLING = 'Falta preparar la lectura de PDF.';
export const TAMANO_DOCLING = '≈1,3 GB';
