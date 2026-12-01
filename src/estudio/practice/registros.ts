import { MAX_REGISTROS } from '../study/schema.ts';

/** Un registro KBOL tal como se entrega al modelo. */
export interface Registro { id: string; texto: string }

/** Registros que se entregan al modelo en una llamada, y caracteres de cada uno. */
export const REGISTROS_MAX = 60;
const REGISTRO_TEXTO_MAX = 300;

/** La lista que ve el modelo y que valida los ids que devuelve: un id repetido cuenta una vez, con tope de registros y de texto. */
export function entregarRegistros(registros: readonly Registro[]): Registro[] {
  return [...new Map(registros.map(r => [r.id, r])).values()].slice(0, REGISTROS_MAX)
    .map(r => ({ id: r.id, texto: r.texto.replace(/\s+/g, ' ').trim().slice(0, REGISTRO_TEXTO_MAX) }));
}

/** El bloque de datos no fiables de la petición, o `false` si no hay registros; el cierre dentro de un texto se escapa. */
export function bloqueRegistros(entregados: readonly Registro[]): string | false {
  return entregados.length > 0 && `<registros>\n${entregados.map(r => `- ${r.id}: ${r.texto}`).join('\n').replace(/<\/registros/gi, '< /registros')}\n</registros>`;
}

/** Los ids que el modelo declara, sin repetidos y solo entre los entregados. */
export function idsDeclarados(ids: unknown, entregados: ReadonlySet<string>): string[] {
  return Array.isArray(ids) ? [...new Set(ids.filter((x): x is string => typeof x === 'string' && entregados.has(x)))].slice(0, MAX_REGISTROS) : [];
}
