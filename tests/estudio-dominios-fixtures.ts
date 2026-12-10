import childProcess from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { estructura } from './estudio-documents-fixtures.ts';
import { fakeKbol } from './estudio-kb-fixtures.ts';

/* The Domains the acceptance test walks through (ticket 45). Everything here is invented: the systems, the language and every word of
 * them exist only in these files. A Domain is data and nothing else: the procedure that runs over it is the same for all of them, which
 * is what the test proves. */

export const RAIZ = path.join(import.meta.dirname, 'fixtures', 'dominios');
const leer = (...partes: string[]) => fs.readFileSync(path.join(RAIZ, ...partes), 'utf8');
const sha = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');

export type Formato = 'pdf' | 'word' | 'hoja' | 'html' | 'codigo' | 'markdown';
/** Where a quote is: a physical page, or a range of lines of the text the reader numbers. */
export interface Sitio { page?: number; lines?: { start: number; end?: number } }
export interface Hecho extends Sitio { quote: string; afirmacion: string; entidad: { nombre: string; clase: string; /** The class as it is stored: lower case, no accents. */ guardada: string; alias?: string[] } }

export interface Fuente {
  formato: Formato;
  /** Name the file is incorporated under. */
  titulo: string;
  /** A fixture file read as is (a text, code or HTML file). A PDF, a Word file and a sheet are binary: they have a stand-in original instead. */
  archivo: string | null;
  /** The Markdown Document Intelligence leaves for an HTML page, a Word file or a sheet. */
  conversion: string | null;
  /** The structure Document Intelligence leaves for a PDF. */
  estructura: (() => unknown) | null;
  hecho: Hecho;
  /** A place where the quote of `hecho` is not. */
  fuera: Sitio;
}

export interface Dominio {
  nombre: string;
  objetivo: string;
  tema: string;
  unidad: { capability: string; criterion: string; kind: 'concepto' | 'procedimiento' | 'argumento' | 'modelo'; policy: 'recordar' | 'reconstruir' | 'ejecutar' | 'localizar' };
  /** A second unit, to declare a Requisito between the two. */
  otraUnidad: string;
  fuentes: Fuente[];
  /** A learner's written production of this Domain, judged by the model, or null. */
  produccion: string | null;
}

const estructuraDeArticulo = () => JSON.parse(leer('sistemas-distribuidos', 'articulo-arrendamientos.estructura.json'));

export const SISTEMAS_DISTRIBUIDOS: Dominio = {
  nombre: 'distributed systems',
  objetivo: 'Entender cómo un registro replicado evita dos líderes a la vez',
  tema: 'Arrendamientos de líder',
  unidad: {
    capability: 'Explicar por qué dos líderes nunca tienen un arrendamiento válido a la vez',
    criterion: 'Lo explico sin mirar, con la condición sobre los relojes',
    kind: 'modelo', policy: 'reconstruir',
  },
  otraUnidad: 'Reintentos de un cliente',
  produccion: null,
  fuentes: [
    {
      formato: 'pdf', titulo: 'Tidewater', archivo: null, conversion: null, estructura: estructuraDeArticulo,
      hecho: { page: 2, quote: 'Two leaders never hold a valid lease at the same time', afirmacion: 'Dos líderes nunca tienen un arrendamiento válido a la vez si los relojes difieren menos que el margen.', entidad: { nombre: 'Exclusión de líderes', clase: 'Propiedad', guardada: 'propiedad' } },
      fuera: { page: 1 },
    },
    {
      formato: 'html', titulo: 'Guía de replicación de Harbor', archivo: 'sistemas-distribuidos/documentacion-replicacion.html', conversion: 'sistemas-distribuidos/documentacion-replicacion.md', estructura: null,
      hecho: { lines: { start: 7 }, quote: 'acknowledged once a majority of replicas has stored it', afirmacion: 'Una escritura se confirma cuando una mayoría de réplicas la ha guardado.', entidad: { nombre: 'Quórum de escritura', clase: 'protocolo', guardada: 'protocolo' } },
      fuera: { lines: { start: 13 } },
    },
    {
      formato: 'hoja', titulo: 'Presupuesto de latencia', archivo: null, conversion: 'sistemas-distribuidos/presupuesto-de-latencia.md', estructura: null,
      hecho: { lines: { start: 6 }, quote: 'Follower read | 8 ms', afirmacion: 'Una lectura en un seguidor tiene un presupuesto de 8 ms.', entidad: { nombre: 'Presupuesto de lectura', clase: 'Métrica', guardada: 'metrica' } },
      fuera: { lines: { start: 7 } },
    },
    {
      formato: 'codigo', titulo: 'reintentos.py', archivo: 'sistemas-distribuidos/reintentos.py', conversion: null, estructura: null,
      hecho: { lines: { start: 8 }, quote: 'The wait doubles after every failed attempt and is capped at two seconds', afirmacion: 'La espera se duplica tras cada intento fallido y no pasa de dos segundos.', entidad: { nombre: 'Retroceso exponencial', clase: 'algoritmo', guardada: 'algoritmo', alias: ['backoff'] } },
      fuera: { lines: { start: 3, end: 4 } },
    },
  ],
};

export const GRAMATICA: Dominio = {
  nombre: 'the grammar of a language and its written production',
  objetivo: 'Escribir en pasado y en plural en una lengua inventada',
  tema: 'El pasado de los verbos',
  unidad: {
    capability: 'Formar el pasado de un verbo regular y reconocer los irregulares',
    criterion: 'Escribo cinco pasados sin consultar la referencia',
    kind: 'procedimiento', policy: 'ejecutar',
  },
  otraUnidad: 'El plural de los nombres',
  produccion: leer('gramatica', 'produccion-escrita.txt').trim(),
  fuentes: [
    {
      formato: 'markdown', titulo: 'Orvani reference grammar', archivo: 'gramatica/gramatica-de-referencia.md', conversion: null, estructura: null,
      hecho: { lines: { start: 11 }, quote: 'drop the final -ir of the infinitive and add -ek', afirmacion: 'El pasado se forma quitando -ir del infinitivo y añadiendo -ek.', entidad: { nombre: 'Formación del pasado', clase: 'Regla', guardada: 'regla' } },
      fuera: { lines: { start: 19 } },
    },
    {
      formato: 'word', titulo: 'Notas de clase', archivo: null, conversion: 'gramatica/notas-de-clase.md', estructura: null,
      hecho: { lines: { start: 5 }, quote: 'Write each new verb in its past form', afirmacion: 'Cada verbo nuevo se escribe en pasado antes de leer el siguiente.', entidad: { nombre: 'Rutina de práctica', clase: 'Hábito', guardada: 'habito' } },
      fuera: { lines: { start: 7 } },
    },
  ],
};

/** The Domain the app already served (technical and research): the old classes and a PDF with a structure, as before. */
export const TECNICO_E_INVESTIGACION: Dominio = {
  nombre: 'technical and research (the current one)',
  objetivo: 'Entender la predicción de tráfico con redes de grafos',
  tema: 'Predicción de tráfico',
  unidad: {
    capability: 'Explicar qué aporta un grafo a la predicción de tráfico',
    criterion: 'Lo explico sin mirar, con un ejemplo',
    kind: 'concepto', policy: 'reconstruir',
  },
  otraUnidad: 'Atención sobre sensores',
  produccion: null,
  fuentes: [
    {
      formato: 'pdf', titulo: 'Traffic paper', archivo: null, conversion: null, estructura: estructura,
      hecho: { page: 1, quote: 'road networks is hard', afirmacion: 'Predecir el tráfico en redes viales es difícil.', entidad: { nombre: 'AlphaSet', clase: 'dataset', guardada: 'dataset' } },
      fuera: { page: 2 },
    },
  ],
};

export const DOMINIOS: Dominio[] = [TECNICO_E_INVESTIGACION, SISTEMAS_DISTRIBUIDOS, GRAMATICA];

export interface Preparada { ruta: string; stdout: string | null }

/**
 * What `di add` leaves in the store for a source, and the file to incorporate. A text or a code file needs no Document Intelligence: it is
 * incorporated as it is. A PDF is a stand-in original whose structure the fake process reports; an HTML page is the fixture, with the Markdown
 * its conversion would leave. The files are written into `carpeta` and the store `almacen`.
 */
export function prepararFuente(f: Fuente, carpeta: string, almacen: string): Preparada {
  const poner = (bytes: Buffer | string) => { const b = Buffer.from(bytes); fs.mkdirSync(path.join(almacen, 'sha256'), { recursive: true }); fs.writeFileSync(path.join(almacen, 'sha256', sha(b)), b); return sha(b); };
  if (f.formato === 'pdf') {
    const original = Buffer.from(`%PDF-1.7 stand-in original of ${f.titulo}`);
    const ruta = path.join(carpeta, `${f.titulo}.pdf`);
    fs.writeFileSync(ruta, original);
    const estructuraSha = poner(JSON.stringify({ ...(f.estructura!() as object), original_sha256: sha(original) }));
    poner(original);
    return { ruta, stdout: JSON.stringify({
      original: { sha256: sha(original), bytes: original.length }, docling: { sha256: 'b'.repeat(64), pages: 2 }, structure: { sha256: estructuraSha },
      crosscheck: { summary: { document_recall: 0.99, document_support: 0.99, pages_without_text_layer: [] } }, review: [],
    }) };
  }
  if (f.formato !== 'html' && f.formato !== 'word' && f.formato !== 'hoja') return { ruta: path.join(RAIZ, f.archivo!), stdout: null };
  // HTML is its own original and brings only its Markdown; Word and a sheet are stand-in originals that also went through Docling.
  const ruta = f.formato === 'html' ? path.join(RAIZ, f.archivo!) : path.join(carpeta, `${f.titulo}.${f.formato === 'word' ? 'docx' : 'xlsx'}`);
  if (f.formato !== 'html') fs.writeFileSync(ruta, `stand-in original of ${f.titulo}`);
  const markdown = leer(f.conversion!);
  const original = fs.readFileSync(ruta);
  return { ruta, stdout: JSON.stringify({
    original: { sha256: poner(original), bytes: original.length },
    markdown: { sha256: poner(markdown), derived_from: f.formato === 'html' ? sha(original) : 'b'.repeat(64), format: 'text/markdown', lines: markdown.split('\n').length },
    review: [f.formato === 'html' ? 'HTML converted with MarkItDown: no structure or folder; cited by lines of the Markdown' : 'no second reading to crosscheck against; review what you cite by eye'],
    ...(f.formato === 'html' ? { processed: { sha256: null, processor: 'markitdown' } } : { docling: { sha256: 'b'.repeat(64), pages: 1 }, structure: { sha256: 'c'.repeat(64) } }),
  }) };
}

/**
 * The external processes, faked at their boundary: KBOL's validator and git as in `fakeKbol`, and `di add`, whose output depends on the file
 * it is given. `fakeKbol` and `fakeDi` each replace `spawn` outright, so this one routes between them.
 */
export function fakeExternos(t: TestContext, conversion: (file: string) => string | undefined): void {
  fakeKbol(t);
  const siguiente = childProcess.spawn;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-fakedi-dominios-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const fake = (command: string, args: string[], options: childProcess.SpawnOptions) => {
    if (args.includes('di') && args.includes('add')) {
      const stdout = conversion(args.at(-1)!);
      if (stdout === undefined) return siguiente(process.execPath, ['-e', 'process.stderr.write("no conversion for this file"); process.exit(1)'], options);
      const script = path.join(dir, `${sha(args.at(-1)!)}.mjs`);
      fs.writeFileSync(script, `process.stdout.write(${JSON.stringify(stdout)});`);
      return siguiente(process.execPath, [script], { ...options, cwd: dir });
    }
    return siguiente(command, args, options);
  };
  t.mock.method(childProcess, 'spawn', fake as never);
}
