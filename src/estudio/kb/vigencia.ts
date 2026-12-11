/**
 * Vigencia de los registros: qué sustituye a qué. Es el único sitio que lee `supersedes`; el servicio de conocimiento (al guardar),
 * el grafo (al dibujar) y, más adelante, la búsqueda y los avisos lo piden aquí en vez de releer la cabecera cada uno a su manera.
 *
 * Un registro está *sustituido* si otro lo declara en su `supersedes`; ese otro es su *sucesor*, y la *versión vigente* es el último
 * sucesor de la cadena. «Sustituido» no significa incorrecto: solo que quien estudia ya no sostiene esa afirmación.
 */
type Cabecera = Record<string, unknown>;

const sinAncla = (id: string): string => id.split('#')[0] ?? id;
const porId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Las ids que la cabecera declara sustituir, sin anclas de cláusula. */
export function sustituyeA(header: Cabecera): string[] {
  const v = header.supersedes;
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map(sinAncla) : [];
}

/** Para cada registro sustituido, sus sucesores ordenados por id. Un registro que se sustituye a sí mismo no cuenta. */
export function sucesoresPorAnterior(headers: Iterable<Cabecera>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const h of headers) {
    if (typeof h.id !== 'string') continue;
    const id = sinAncla(h.id);
    for (const viejo of sustituyeA(h)) {
      if (viejo === id) continue;
      out.set(viejo, [...(out.get(viejo) ?? []), id].sort(porId));
    }
  }
  return out;
}

/** La versión vigente de un registro: sigue el primer sucesor hasta que no queda ninguno; una cadena que vuelve sobre sí misma deja el registro donde está. */
export function versionVigente(id: string, sucesores: ReadonlyMap<string, readonly string[]>): string {
  const vistos = new Set([id]);
  let actual = id;
  for (;;) {
    const siguiente = sucesores.get(actual)?.[0];
    if (!siguiente) return actual;
    if (vistos.has(siguiente)) return id;
    vistos.add(siguiente);
    actual = siguiente;
  }
}

/** Un registro que ya no vale como lo que una tarea citó: *retirado* (ya no está en la base) o *sustituido* (tiene sucesor; `sustituidoEl` es el instante del commit de la Sustitución, o null si no se sabe). */
export interface RegistroSinVigencia { id: string; estado: 'retirado' | 'sustituido'; sustituidoEl: string | null }

/** De los registros que una tarea declaró, los que hoy están retirados o sustituidos, en el orden de la tarea. Se deriva cada vez: no se guarda nada.
 * `fechas` (el historial de git) solo se pide si algún registro está sustituido. */
export function registrosSinVigencia(ids: readonly string[], headers: Iterable<Cabecera>, fechas: () => ReadonlyMap<string, string>): RegistroSinVigencia[] {
  const todos = [...headers];
  const presentes = new Set(todos.flatMap(h => (typeof h.id === 'string' ? [sinAncla(h.id)] : [])));
  const sucesores = sucesoresPorAnterior(todos);
  let fecha: ReadonlyMap<string, string> | null = null;
  return ids.flatMap((id): RegistroSinVigencia[] => {
    if (!presentes.has(id)) return [{ id, estado: 'retirado', sustituidoEl: null }];
    if (!sucesores.has(id)) return [];
    return [{ id, estado: 'sustituido', sustituidoEl: (fecha ??= fechas()).get(id) ?? null }];
  });
}

/** Si un registro `nuevo` que sustituye a `anteriores` cerraría un ciclo: algún anterior lo es (o, por su propia cadena de sustituciones, depende de él). */
export function cierraCiclo(nuevo: string, anteriores: readonly string[], sustituyeDe: ReadonlyMap<string, readonly string[]>): boolean {
  const vistos = new Set<string>();
  const pendientes = [...anteriores];
  while (pendientes.length > 0) {
    const actual = pendientes.pop()!;
    if (actual === nuevo) return true;
    if (vistos.has(actual)) continue;
    vistos.add(actual);
    pendientes.push(...(sustituyeDe.get(actual) ?? []));
  }
  return false;
}
