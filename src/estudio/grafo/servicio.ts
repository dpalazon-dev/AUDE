import { parsePdfAnchor } from '../documents/citas.ts';
import type { StoredRecord } from '../kb/repo.ts';
import { regulate } from '../practice/policy.ts';
import type { UnitStage } from '../practice/stage.ts';
import type { PracticeTask } from '../practice/types.ts';
import type { StudyStore } from '../study/store.ts';
import type { StudyUnit } from '../study/types.ts';
import { agruparAreas, type Area } from './areas.ts';
import { evidenciaUnidad, peldanoRegistro, type Prueba } from './evidencia.ts';
import { contextosParaAreas, resolutorPorCita, unidadesRelacionadas, type ContextoNacimiento } from './nacimiento.ts';
import { modeloGrafo, type AristaGrafo, type NodoGrafo } from './modelo.ts';

export type Peldano = 'capturado' | 'producido' | 'consolidado';
/** What a unit's practice says about an area: `registrosAqui` is how many of the area's members the unit relates to;
 * `pruebasSinRegistro` counts the unit's proofs that declare no record (attempts of tasks without `registros`,
 * reconstructions and dumps): evidence that exists only per unit. */
export interface EvidenciaUnidad { unidadId: string; titulo: string; registrosAqui: number; etapa: UnitStage; pruebasSinRegistro: number }
export interface AreaLectura extends Omit<Area, 'hijas'> {
  hijas: AreaLectura[];
  /** Counts the area's `miembros`, so it includes those of its sub-areas. */
  recuento: Record<Peldano, number>;
  unidades: EvidenciaUnidad[];
}
/** `unidades` son las unidades relacionadas con el registro y `cuadernoId` el cuaderno donde nació: lo que filtra la vista. */
export interface NodoLectura extends NodoGrafo { peldano: Peldano; unidades: string[]; cuadernoId: string | null }
export interface LecturaGrafo { nodos: NodoLectura[]; aristas: AristaGrafo[]; areas: AreaLectura[] }
/** Un hecho sustituido: lo que quien estudia ya no sostiene, no lo que sea falso. `sustituidoEl` es la fecha del commit de la Sustitución,
 * o null si ese commit no la dice (una Sustitución escrita a mano). */
export interface Sustituido { id: string; titulo: string; sustituidoEl: string | null }
export interface PreguntaDiscrepancia { id: string; titulo: string }
export interface DetalleNodo {
  nodo: NodoGrafo;
  /** Los hechos a los que este sustituye. */
  anteriores: Sustituido[];
  /** Los hechos sustituidos en que se apoya: un derivado por regla que no cambia el registro. */
  apoyaEn: Sustituido[];
  /** «Discutido» (derivado por regla): las preguntas de discrepancia abiertas que afectan al registro, y las que afectaban a un hecho al que sustituye. */
  discutidoPor: PreguntaDiscrepancia[];
  discutidoAntes: PreguntaDiscrepancia[];
  peldano: Peldano;
  pruebas: Prueba[];
  nacimiento: ContextoNacimiento | null;
  unidades: { id: string; titulo: string }[];
  /** La primera cita del registro a un documento de la app, con su página. */
  cita: { documentoId: string; pagina: number } | null;
  /** La fecha de repaso más temprana que da el regulador a las unidades practicadas con este registro. */
  siguiente: string | null;
}
export interface GrafoService { lectura(): LecturaGrafo; nodo(id: string): DetalleNodo | null; invalidate(): void }

export interface DepsGrafo {
  registros: () => StoredRecord[];
  /** Para cada hecho sustituido, la fecha del commit que lo sustituyó (`KbRepo.sustituciones`). */
  sustituciones: () => ReadonlyMap<string, string>;
  store: Pick<StudyStore, 'listUnits' | 'listDocuments' | 'listNacimientos' | 'listTasks' | 'listAttempts' | 'getExposures' | 'getHechos'>;
  now: () => string;
  timeZone: string;
}

/** Fuentes `original` de la base con su hash: lo que casa un documento incorporado con su fuente KBOL. */
export function fuentesOriginales(registros: readonly StoredRecord[]): { id: string; sha256: string }[] {
  return registros.flatMap(r => (r.header.type === 'source' && r.header.subtype === 'original' && typeof r.header.id === 'string' && typeof r.header.sha256 === 'string'
    ? [{ id: r.header.id, sha256: r.header.sha256 }] : []));
}

function agrupar<T>(items: readonly T[], clave: (item: T) => string): Map<string, T[]> {
  const grupos = new Map<string, T[]>();
  for (const item of items) {
    const k = clave(item);
    const grupo = grupos.get(k);
    if (grupo) grupo.push(item); else grupos.set(k, [item]);
  }
  return grupos;
}

export function createGrafoService(deps: DepsGrafo): GrafoService {
  interface Estado { lectura: LecturaGrafo; detalle: (id: string) => DetalleNodo | null }
  let cache: Estado | null = null;

  const construir = (): Estado => {
    const registros = deps.registros();
    const { nodos, aristas } = modeloGrafo(registros);
    const now = deps.now();
    const unidades = deps.store.listUnits();
    const documentos = deps.store.listDocuments();
    const fuentes = fuentesOriginales(registros);
    // Un nacimiento de un id que no está en la base (un borrador descartado) no llega: solo se consultan los nodos.
    const nacimientos = new Map(deps.store.listNacimientos().map(n => [n.id, n]));
    const tareas = deps.store.listTasks();
    const intentos = deps.store.listAttempts();
    const unidadPorId = new Map(unidades.map(u => [u.id, u]));
    const intentosDeTarea = agrupar(intentos, a => a.taskId);
    const tareasDeRegistro = new Map<string, PracticeTask[]>();
    for (const t of tareas) for (const r of new Set(t.registros ?? [])) {
      const grupo = tareasDeRegistro.get(r);
      if (grupo) grupo.push(t); else tareasDeRegistro.set(r, [t]);
    }
    const exposiciones = new Map<string, readonly string[]>();
    const exposicionesDe = (unidadId: string) => {
      if (!exposiciones.has(unidadId)) exposiciones.set(unidadId, deps.store.getExposures(unidadId)?.instants ?? []);
      return exposiciones.get(unidadId)!;
    };

    // Solo las tareas e intentos que declaran el registro (o uno de sus anteriores) entran en el cálculo de su nodo.
    const evidencia = new Map<string, { peldano: Peldano; pruebas: Prueba[] }>();
    for (const n of nodos) {
      const ts = [n.id, ...n.anteriores].flatMap(r => tareasDeRegistro.get(r) ?? []);
      if (ts.length === 0) { evidencia.set(n.id, { peldano: 'capturado', pruebas: [] }); continue; }
      const its = ts.flatMap(t => intentosDeTarea.get(t.id) ?? []);
      const conIntentos = new Set(its.map(a => a.unitId));
      evidencia.set(n.id, peldanoRegistro(n.id, {
        tareas: ts, intentos: its, unidades: unidades.filter(u => conIntentos.has(u.id)), anteriores: n.anteriores,
        exposiciones: exposicionesDe, now, timeZone: deps.timeZone,
      }));
    }

    const porCita = resolutorPorCita({ fuentes, unidades, documentos });
    const relacionadas = new Map(nodos.map(n => [n.id, unidadesRelacionadas(n.id, {
      porCita, nacimiento: nacimientos.get(n.id) ?? null, citas: n.citas,
    }).filter(u => unidadPorId.has(u))]));
    const tareaDeIntento = new Map(intentos.map(a => [a.id, a.taskId]));
    const tareaPorId = new Map(tareas.map(t => [t.id, t]));
    const evidenciasUnidad = new Map<string, { etapa: UnitStage; pruebasSinRegistro: number }>();
    const evidenciaDe = (unidad: StudyUnit) => {
      if (!evidenciasUnidad.has(unidad.id)) {
        const { etapa, pruebas } = evidenciaUnidad(unidad.id, {
          tareas, intentos: intentos.filter(a => a.unitId === unidad.id), unidades: [unidad], exposiciones: exposicionesDe,
          hechos: deps.store.getHechos(unidad.id)?.hechos ?? [], now, timeZone: deps.timeZone,
        });
        const sinRegistro = pruebas.filter(p => p.tipo !== 'intento' || (tareaPorId.get(tareaDeIntento.get(p.attemptId ?? '') ?? '')?.registros ?? []).length === 0);
        evidenciasUnidad.set(unidad.id, { etapa, pruebasSinRegistro: sinRegistro.length });
      }
      return evidenciasUnidad.get(unidad.id)!;
    };

    // Una unidad aparece en todas las áreas con algún miembro relacionado: no se reparte, se repite donde aplica.
    const leerArea = (area: Area): AreaLectura => {
      const recuento: Record<Peldano, number> = { capturado: 0, producido: 0, consolidado: 0 };
      const registrosAqui = new Map<string, number>();
      for (const id of area.miembros) {
        recuento[evidencia.get(id)?.peldano ?? 'capturado']++;
        for (const u of relacionadas.get(id) ?? []) registrosAqui.set(u, (registrosAqui.get(u) ?? 0) + 1);
      }
      const evidencias = [...registrosAqui].map(([unidadId, cuantos]): EvidenciaUnidad => {
        const unidad = unidadPorId.get(unidadId)!;
        return { unidadId, titulo: unidad.title, registrosAqui: cuantos, ...evidenciaDe(unidad) };
      }).sort((a, b) => b.registrosAqui - a.registrosAqui || (a.unidadId < b.unidadId ? -1 : 1));
      return { ...area, hijas: area.hijas.map(leerArea), recuento, unidades: evidencias };
    };

    const contextos = contextosParaAreas(nodos, { nacimientos, fuentes, unidades, documentos, porCita });
    const lectura: LecturaGrafo = {
      nodos: nodos.map(n => ({
        ...n, peldano: evidencia.get(n.id)!.peldano, unidades: relacionadas.get(n.id) ?? [], cuadernoId: nacimientos.get(n.id)?.contexto.cuadernoId ?? null,
      })),
      aristas,
      areas: agruparAreas(nodos, aristas, { contextos }).map(leerArea),
    };

    const citaDe = (id: string): DetalleNodo['cita'] => {
      const registro = registros.find(r => typeof r.header.id === 'string' && r.header.id.split('#')[0] === id);
      const citas: unknown[] = Array.isArray(registro?.header.sources) ? registro.header.sources : [];
      for (const c of citas) {
        const { hash, anchor } = (c ?? {}) as { hash?: unknown; anchor?: unknown };
        const documento = typeof hash === 'string' ? documentos.find(d => d.original?.sha256 === hash) : undefined;
        const pagina = typeof anchor === 'string' ? parsePdfAnchor(anchor)?.p : undefined;
        if (documento && pagina !== undefined) return { documentoId: documento.id, pagina };
      }
      return null;
    };
    // El regulador con el estado real de cada unidad (una archivada o `localizar` no tiene repaso) y solo con los intentos que declaran el registro.
    const siguienteDe = (id: string): string | null => {
      const propios = (tareasDeRegistro.get(id) ?? []).flatMap(t => intentosDeTarea.get(t.id) ?? []);
      const fechas = [...new Set(propios.map(a => a.unitId))].flatMap(unidadId => {
        const unidad = unidadPorId.get(unidadId);
        const due = unidad ? regulate(unidad, propios.filter(a => a.unitId === unidadId), exposicionesDe(unidadId), now, deps.timeZone).dueDate : null;
        return due === null ? [] : [due];
      });
      return fechas.sort()[0] ?? null;
    };
    // Un hecho sustituido se dice «sustituido el …» con la fecha del commit de la Sustitución; el historial se lee solo si se pide un detalle.
    let fechas: ReadonlyMap<string, string> | null = null;
    const titulos = new Map(registros.flatMap(r => (typeof r.header.id === 'string' ? [[r.header.id, typeof r.header.title === 'string' ? r.header.title : r.header.id] as const] : [])));
    const sustituido = (id: string): Sustituido => ({ id, titulo: titulos.get(id) ?? id, sustituidoEl: (fechas ??= deps.sustituciones()).get(id) ?? null });
    const pregunta = (id: string): PreguntaDiscrepancia => ({ id, titulo: titulos.get(id) ?? id });
    const detalle = (id: string): DetalleNodo | null => {
      const nodo = nodos.find(n => n.id === id);
      if (!nodo) return null;
      const { peldano, pruebas } = evidencia.get(id)!;
      return {
        nodo, anteriores: nodo.anteriores.map(sustituido), apoyaEn: nodo.apoyaEn.map(sustituido),
        discutidoPor: nodo.discutidoPor.map(pregunta), discutidoAntes: nodo.discutidoAntes.map(pregunta),
        peldano, pruebas, nacimiento: nacimientos.get(id)?.contexto ?? null,
        unidades: (relacionadas.get(id) ?? []).map(u => ({ id: u, titulo: unidadPorId.get(u)!.title })),
        cita: citaDe(id), siguiente: siguienteDe(id),
      };
    };
    return { lectura, detalle };
  };

  const estado = () => (cache ??= construir());
  return {
    lectura: () => estado().lectura,
    nodo: id => estado().detalle(id),
    invalidate() { cache = null; },
  };
}
