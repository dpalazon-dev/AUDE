#!/usr/bin/env node
/**
 * Migración de una sola vez: de la base de conocimiento y el almacén escritos con el KBOL en español (privado, anterior a
 * 0.13) al KBOL público (dpalazon-dev/KBOL 0.13 o posterior, en inglés). `kbol migrate` no sirve para esto: el glosario
 * (docs/glossary-es-en.md del KBOL público) dice qué se renombra, y este script lo aplica a lo que la app escribe.
 *
 *   node scripts/conocimiento/migrar-a-kbol-publico.mjs --conocimiento <carpeta> --almacen <carpeta> --kbol <checkout> \
 *        [--estudio <carpeta study de los datos de Estudio>] [--python <python>] [--uv <uv>]
 *
 *   --conocimiento  el repositorio de conocimiento (contiene `kb/`).
 *   --almacen       el almacén de Document Intelligence (contiene `sha256/` y `meta/`).
 *   --kbol          el checkout del KBOL público (`tools/di` debe estar sincronizado: `uv sync` en `tools/di`).
 *   --estudio       (opcional, recomendado) la carpeta `study` de los datos de Estudio: los documentos incorporados guardan
 *                   la huella de su estructura, que cambia, y los borradores pendientes y los nacimientos llevan ids de registros.
 *   --python        un intérprete con KBOL y Document Intelligence importables, en lugar de `uv run --no-sync`.
 *   --uv            el ejecutable de uv (por defecto `uv`).
 *
 * Qué hace, en este orden, y no toca nada hasta haber comprobado que puede hacerlo entero:
 *   1. Regenera con `python -m di structure <docling> --original <sha> --profile generic` (KBOL_STORE = el almacén; no ejecuta
 *      Docling) las estructuras que las fuentes derivadas citan: el formato `structure-v1` es otro y su huella cambia. Solo
 *      añade objetos al almacén; los antiguos se quedan.
 *   2. Traduce `meta/*.json` del almacén.
 *   3. Traduce los registros de `kb/`: claves, valores, prefijos de id (F→SRC, HE→FACT, ROL→ROLE, SIN→SYN), nombres de
 *      archivo, referencias entre registros y en el cuerpo, `almacen:`→`store:`, y reapunta `sha256`/`location` de las
 *      fuentes derivadas a las estructuras nuevas.
 *   4. Con --estudio, reapunta lo que los datos de la app guardan de esos dos mundos (huellas de estructura, ids de registro).
 *   5. Valida con `kbol validate` cada registro, y con `kbol citations` e `kbol integrity` toda la base.
 *
 * Idempotente: si no queda nada por migrar, lo dice y sale sin tocar nada. No hace commit: revisa `git diff` en el
 * repositorio de conocimiento y confírmalo tú. Pruébalo antes sobre copias.
 */
import childProcess from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const yaml = require('js-yaml');

// --- Tablas de renombrado (docs/glossary-es-en.md del KBOL público) ---------------------------------------------------

const TYPE = { fuente: 'source', hecho: 'fact', persona: 'person', rol: 'role', entidad: 'entity', pregunta: 'question', sintesis: 'synthesis' };
const ENGLISH_TYPES = new Set(Object.values(TYPE));
const ID_PREFIX = { F: 'SRC', HE: 'FACT', ROL: 'ROLE', SIN: 'SYN' };

/** Claves de cabecera. Las que no cambian no están: se dejan como están. */
const KEYS = {
  clase: 'class', ambito: 'scope', autor: 'author', eventos: 'events', estado: 'state', subtipo: 'subtype', origen: 'origin',
  ubicacion: 'location', formato: 'format', acceso: 'access', derivada_de: 'derived_from', procesador: 'processor',
  version_procesador: 'processor_version', configuracion_ref: 'configuration_ref', procesado_en: 'processed_at',
  procesamiento: 'processing', calidad: 'quality', afirmacion: 'claim', clase_evidencia: 'evidence_class', fecha: 'date',
  basada_en: 'based_on', afecta_a: 'affects', deja_obsoleta: 'supersedes', nombre: 'name', alias: 'aliases',
  clase_entidad: 'entity_class', condicion_cierre: 'closing_condition', responsable: 'owner', dependencias: 'dependencies',
  evaluaciones: 'evaluations', naturaleza: 'nature', identidad_ref: 'identity_ref', ocupa: 'holds', ambitos: 'scopes',
  capacidades: 'capabilities', regla_aprobacion: 'approval_rule',
};
const KNOWN_ENGLISH_KEYS = new Set([...Object.values(KEYS), 'id', 'type', 'title', 'description', 'sources', 'sha256', 'precision', 'status', 'generated', 'verified', 'stale_after']);
const SOURCE_KEYS = { representacion_id: 'representation_id', ancla: 'anchor', contexto: 'context' };
const ORDER = ['id', 'type', 'class', 'title', 'description', 'scope', 'author', 'events', 'sources', 'state'];

const VALUES = {
  class: { registro: 'record', fuente: 'source', fijo: 'fixed', vista: 'view', archivo: 'archive' },
  state: {
    propuesta: 'proposed', propuesto: 'proposed', aceptada: 'accepted', rechazada: 'rejected', abierta: 'open', resuelta: 'resolved',
    descartada: 'discarded', validada: 'validated', refutada: 'refuted', retirada: 'retired', retirado: 'retired', activo: 'active',
    activa: 'active', registrada: 'registered', borrador: 'draft', vigente: 'current',
  },
  subtype: { derivada: 'derived', incognita: 'unknown', discrepancia: 'discrepancy', incidente: 'incident' },
  processing: { pendiente: 'pending', procesado: 'processed', parcial: 'partial', fallido: 'failed' },
  evidence_class: { observado: 'observed', calculado: 'computed', declarado: 'declared', modelado: 'modeled', predicho: 'predicted', supuesto: 'assumed' },
  precision: { instante: 'instant', dia: 'day', mes: 'month', anio: 'year' },
  nature: { humana: 'human' },
  approval_rule: { uno: 'one', todos: 'all' },
  capabilities: { ratificar: 'ratify', gobernar_politica: 'govern_policy' },
  result: { conforme: 'conforming', no_conforme: 'non_conforming', parcial: 'partial', no_evaluado: 'not_evaluated' },
};
const QUALITY_CRITERIA = { contraste_con_pypdf: 'crosscheck_with_pypdf', orden_lectura: 'reading_order' };
const META_KEYS = { ruta: 'path', medio: 'media_type', origenes: 'origins', capturado_en: 'captured_at' };

/** Textos que la app escribía en las fuentes derivadas y que ahora escribe de otra forma (src/estudio/kb/builder.ts). */
const DERIVED_TEXT = [
  ['Representación estructura-v1 (perfil genérico de kbol-di) contra la que se resuelven las citas.', 'Representación structure-v1 (perfil generic de kbol-di) contra la que se resuelven las citas.'],
  ['kbol-di/generica', 'kbol-di/generic'],
  ['tools/di de KBOL, perfil generica, orden de lectura corregido', 'tools/di de KBOL, perfil generic, orden de lectura corregido'],
  ['kbol-di contraste:', 'kbol-di crosscheck:'],
];

// --- Utilidades ---------------------------------------------------------------------------------------------------------

class Abortar extends Error {}
const fallar = mensaje => { throw new Abortar(mensaje); };
const sha256Valido = s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const sinAncla = id => id.split('#')[0];

function nuevoId(id) {
  if (typeof id !== 'string') return id;
  const [ancla, ...resto] = id.split('#');
  const i = ancla.indexOf('-');
  const prefijo = i < 0 ? '' : ancla.slice(0, i);
  const mapeado = Object.hasOwn(ID_PREFIX, prefijo) ? `${ID_PREFIX[prefijo]}${ancla.slice(i)}` : ancla;
  return [mapeado, ...resto].join('#');
}

function listarMarkdown(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? listarMarkdown(p) : e.name.endsWith('.md') ? [p] : [];
  });
}

function dividirRegistro(texto) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(texto.replace(/\r\n/g, '\n'));
  if (!m) fallar('un archivo de kb/ no tiene cabecera YAML entre ---');
  const header = yaml.load(m[1], { schema: yaml.JSON_SCHEMA });
  if (!header || typeof header !== 'object' || Array.isArray(header)) fallar('una cabecera YAML no es un mapa');
  return { header, body: m[2] };
}

function renderizarRegistro(header, body) {
  const entradas = Object.entries(header);
  entradas.sort(([a], [b]) => {
    const ia = ORDER.indexOf(a), ib = ORDER.indexOf(b);
    return (ia === -1 ? ORDER.length : ia) - (ib === -1 ? ORDER.length : ib);
  });
  const yamlTexto = yaml.dump(Object.fromEntries(entradas), { lineWidth: -1, noRefs: true, quotingType: "'", forceQuotes: false, sortKeys: false });
  return `---\n${yamlTexto}---\n${body.trimEnd()}\n`;
}

/** Un registro está en el formato antiguo si lleva `clase` o un tipo en español. */
const esAntiguo = header => 'clase' in header || Object.hasOwn(TYPE, String(header.type));

// --- Traducción de un registro -------------------------------------------------------------------------------------------

function traducirTexto(texto, ids) {
  let t = texto;
  // Los ids de este mismo repositorio, enteros (nunca «F-score»): el más largo primero.
  for (const viejo of [...ids].sort((a, b) => b.length - a.length)) {
    t = t.replace(new RegExp(`(?<![A-Za-z0-9_-])${viejo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_-])`, 'g'), nuevoId(viejo));
  }
  return t.replace(/<(\/?)clausula\b/g, '<$1clause').replace(/<(\/?)hecho\b/g, '<$1fact');
}

function traducirCalidad(calidad, ctx) {
  const salida = {};
  for (const [criterio, valor] of Object.entries(calidad ?? {})) {
    const clave = QUALITY_CRITERIA[criterio] ?? criterio;
    if (typeof valor === 'string') salida[clave] = VALUES.result[valor] ?? valor;
    else {
      salida[clave] = {};
      for (const [k, v] of Object.entries(valor)) {
        if (k === 'metodo') salida[clave].method = traducirDerivado(v);
        else if (k === 'resultado') salida[clave].result = VALUES.result[v] ?? v;
        else if (k === 'limites') salida[clave].limits = v;
        else { salida[clave][k] = v; ctx.avisos.push(`${ctx.id}: clave desconocida en calidad: ${k}`); }
      }
    }
  }
  return salida;
}

function traducirDerivado(texto) {
  return typeof texto === 'string' ? DERIVED_TEXT.reduce((t, [de, a]) => t.split(de).join(a), texto) : texto;
}

function traducirCabecera(header, ctx) {
  if (!Object.hasOwn(TYPE, String(header.type))) fallar(`${ctx.id}: tipo «${header.type}» que la app no escribe; no se migra automáticamente`);
  if (Array.isArray(header.eventos) && header.eventos.length > 0) fallar(`${ctx.id}: tiene eventos; su migración cambia resúmenes y huellas y no es automática`);
  const derivada = header.type === 'fuente' && header.subtipo === 'derivada';
  const salida = {};
  for (const [clave, valor] of Object.entries(header)) {
    const k = KEYS[clave] ?? clave;
    if (!(clave in KEYS) && !KNOWN_ENGLISH_KEYS.has(clave) && !['type', 'id', 'title', 'description', 'sources', 'sha256', 'precision'].includes(clave)) {
      ctx.avisos.push(`${ctx.id}: clave sin traducción conocida, se deja como está: ${clave}`);
    }
    let v = valor;
    switch (k) {
      case 'id': v = nuevoId(valor); break;
      case 'type': v = TYPE[valor]; break;
      case 'class': case 'state': case 'processing': case 'evidence_class': case 'precision': case 'nature': case 'approval_rule': v = VALUES[k][valor] ?? valor; break;
      case 'subtype': v = header.type === 'fuente' && valor === 'original' ? 'original' : VALUES.subtype[valor] ?? valor; break;
      case 'capabilities': v = valor.map(x => VALUES.capabilities[x] ?? x); break;
      case 'derived_from': case 'based_on': case 'affects': case 'supersedes': case 'dependencies': v = valor.map(nuevoId); break;
      case 'owner': v = nuevoId(valor); break;
      case 'holds': v = valor.map(o => Object.fromEntries(Object.entries(o).map(([a, b]) => (a === 'rol' ? ['role', nuevoId(b)] : a === 'desde' ? ['from', b] : a === 'hasta' ? ['until', b] : [a, b])))); break;
      case 'sources': v = valor.map(s => Object.fromEntries(Object.entries(s).map(([a, b]) => [SOURCE_KEYS[a] ?? a, a === 'resource' || a === 'representacion_id' ? nuevoId(b) : b]))); break;
      case 'quality': v = traducirCalidad(valor, ctx); break;
      case 'location': v = typeof valor === 'string' ? valor.replace(/^almacen:/, 'store:') : valor; break;
      case 'description': case 'processor': case 'configuration_ref': v = derivada ? traducirDerivado(valor) : valor; break;
      default: break;
    }
    salida[k] = v;
  }
  // Una fuente derivada apunta a la estructura regenerada.
  if (derivada) {
    const nueva = ctx.estructuras.get(header.sha256);
    if (!nueva) fallar(`${ctx.id}: la estructura ${header.sha256} no se ha podido regenerar`);
    salida.sha256 = nueva;
    salida.location = `store:sha256/${nueva}`;
    salida.processed_at = ctx.ahora;
  }
  return salida;
}

// --- Almacén --------------------------------------------------------------------------------------------------------------

function leerObjetoJson(almacen, sha) {
  const archivo = path.join(almacen, 'sha256', sha);
  if (!fs.existsSync(archivo)) return null;
  try { return JSON.parse(fs.readFileSync(archivo, 'utf8')); } catch { return null; }
}

function ejecutar(orden, args, cwd, env) {
  const r = childProcess.spawnSync(orden, args, { cwd, env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1', ...env }, encoding: 'utf8', windowsHide: true, maxBuffer: 256 * 1024 * 1024 });
  if (r.error) fallar(`no pude ejecutar ${orden}: ${r.error.message}`);
  return { codigo: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

/** Lanza `di` o `kbol` con `--python`, o con `uv run --no-sync` en la carpeta que toca. */
function herramientas(opciones) {
  const di = (args, env) => (opciones.python
    ? ejecutar(opciones.python, ['-m', 'di', ...args], path.join(opciones.kbol, 'tools', 'di'), env)
    : ejecutar(opciones.uv, ['run', '--no-sync', 'python', '-m', 'di', ...args], path.join(opciones.kbol, 'tools', 'di'), env));
  const kbol = args => (opciones.python
    ? ejecutar(opciones.python, ['-m', 'kbol.cli', ...args], opciones.kbol, {})
    : ejecutar(opciones.uv, ['run', '--no-sync', 'kbol', ...args], opciones.kbol, {}));
  return { di, kbol };
}

function jsonDeSalida(stdout) {
  try { return JSON.parse(stdout); } catch {
    const inicio = stdout.search(/^\{\s*$/m);
    if (inicio === -1) fallar('la salida no trae JSON');
    return JSON.parse(stdout.slice(inicio));
  }
}

// --- Datos de Estudio (--estudio) ------------------------------------------------------------------------------------------

function recorrerJson(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? recorrerJson(p) : e.name.endsWith('.json') ? [p] : [];
  });
}

/** Cambia en un valor JSON toda cadena que sea una huella o un id viejo. Devuelve si cambió algo. */
function reapuntar(valor, huellas, ids) {
  if (typeof valor === 'string') {
    if (huellas.has(valor)) return [huellas.get(valor), true];
    const ancla = sinAncla(valor);
    if (ids.has(ancla)) return [`${ids.get(ancla)}${valor.slice(ancla.length)}`, true];
    return [valor, false];
  }
  if (Array.isArray(valor)) {
    let cambio = false;
    const salida = valor.map(x => { const [n, c] = reapuntar(x, huellas, ids); cambio ||= c; return n; });
    return [salida, cambio];
  }
  if (valor && typeof valor === 'object') {
    let cambio = false;
    const salida = {};
    for (const [k, x] of Object.entries(valor)) { const [n, c] = reapuntar(x, huellas, ids); cambio ||= c; salida[k] = n; }
    return [salida, cambio];
  }
  return [valor, false];
}

// --- Programa -------------------------------------------------------------------------------------------------------------

function argumentos(argv) {
  const o = { uv: 'uv' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const valor = () => { const v = argv[++i]; if (v === undefined) fallar(`${a} necesita un valor`); return v; };
    if (a === '--conocimiento') o.conocimiento = path.resolve(valor());
    else if (a === '--almacen') o.almacen = path.resolve(valor());
    else if (a === '--kbol') o.kbol = path.resolve(valor());
    else if (a === '--estudio') o.estudio = path.resolve(valor());
    else if (a === '--python') o.python = valor();
    else if (a === '--uv') o.uv = valor();
    else fallar(`argumento desconocido: ${a}`);
  }
  for (const [nombre, v] of [['--conocimiento', o.conocimiento], ['--almacen', o.almacen], ['--kbol', o.kbol]]) if (!v) fallar(`falta ${nombre}`);
  if (!fs.existsSync(path.join(o.conocimiento, 'kb'))) fallar(`${o.conocimiento} no tiene carpeta kb/`);
  if (!fs.existsSync(path.join(o.almacen, 'sha256'))) fallar(`${o.almacen} no es un almacén (falta sha256/)`);
  if (!fs.existsSync(path.join(o.kbol, 'tools', 'di'))) fallar(`${o.kbol} no es un checkout de KBOL con tools/di`);
  if (o.estudio && !fs.existsSync(o.estudio)) fallar(`no existe ${o.estudio}`);
  return o;
}

export function migrar(argv, log = console.log) {
  const o = argumentos(argv);
  const { di, kbol } = herramientas(o);
  const ahora = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const avisos = [];

  // 1. Lo que hay.
  const kbRoot = path.join(o.conocimiento, 'kb');
  const registros = listarMarkdown(kbRoot).map(archivo => ({ archivo, ...dividirRegistro(fs.readFileSync(archivo, 'utf8')) }));
  const antiguos = registros.filter(r => esAntiguo(r.header));
  const metaDir = path.join(o.almacen, 'meta');
  const metasAntiguas = fs.existsSync(metaDir) ? fs.readdirSync(metaDir).filter(n => n.endsWith('.json')).filter(n => {
    try { return 'ruta' in JSON.parse(fs.readFileSync(path.join(metaDir, n), 'utf8')); } catch { return false; }
  }) : [];
  const archivosEstudio = o.estudio ? recorrerJson(o.estudio) : [];
  const documentos = archivosEstudio.filter(f => path.basename(path.dirname(f)) === 'documents').map(f => ({ archivo: f, json: JSON.parse(fs.readFileSync(f, 'utf8')) }));

  // Borradores pendientes de Estudio con registros en el formato antiguo: llevan los mismos ids y las mismas estructuras.
  const borradores = archivosEstudio.filter(f => path.basename(path.dirname(f)) === 'kbDrafts').map(f => ({ archivo: f, json: JSON.parse(fs.readFileSync(f, 'utf8')) }));
  const registrosDeBorradores = borradores.flatMap(b => (Array.isArray(b.json.records) ? b.json.records : []).map(x => x?.record).filter(r => r && typeof r === 'object' && esAntiguo(r)));

  // Estructuras antiguas que alguien usa: las derivadas de los registros viejos y los documentos de Estudio.
  const esEstructuraAntigua = sha => { const j = sha256Valido(sha) ? leerObjetoJson(o.almacen, sha) : null; return j && j.perfil === 'estructura-v1' ? j : null; };
  const necesarias = new Set();
  for (const h of [...antiguos.map(r => r.header), ...registrosDeBorradores]) if (h.type === 'fuente' && h.subtipo === 'derivada') necesarias.add(h.sha256);
  for (const d of documentos) if (esEstructuraAntigua(d.json.estructuraSha256)) necesarias.add(d.json.estructuraSha256);

  if (antiguos.length === 0 && registrosDeBorradores.length === 0 && metasAntiguas.length === 0 && necesarias.size === 0) {
    log('Nada que migrar: los registros, el almacén y los datos de Estudio ya están en el formato del KBOL público.');
    return 0;
  }

  // 2. Comprobaciones previas: no se toca nada si algo no se puede migrar.
  const ids = new Map(); // id viejo → id nuevo
  for (const h of [...antiguos.map(r => r.header), ...registrosDeBorradores]) {
    if (typeof h.id !== 'string') fallar('un registro antiguo no tiene id');
    ids.set(h.id, nuevoId(h.id));
  }
  const estructuras = new Map(); // huella vieja → huella nueva
  const plan = [];
  for (const sha of necesarias) {
    const vieja = esEstructuraAntigua(sha);
    if (!vieja) fallar(`la estructura ${sha} no está en el almacén o no es una estructura-v1 del formato antiguo`);
    if (vieja.claves !== 'generica-v1') fallar(`la estructura ${sha} es de un perfil que este script no regenera (${vieja.claves}); solo el genérico`);
    if (!sha256Valido(vieja.docling_sha256) || !fs.existsSync(path.join(o.almacen, 'sha256', vieja.docling_sha256))) fallar(`la estructura ${sha} deriva de un objeto Docling que no está en el almacén (${vieja.docling_sha256}): no se puede regenerar`);
    if (!sha256Valido(vieja.original_sha256)) fallar(`la estructura ${sha} no dice de qué original deriva`);
    plan.push({ sha, docling: vieja.docling_sha256, original: vieja.original_sha256 });
  }
  // Ensayo en seco de la traducción de todo, con las huellas viejas como si fueran las nuevas: si algo no se puede traducir, se sabe ahora.
  const ensayo = { avisos: [], ahora, estructuras: new Map(plan.map(p => [p.sha, p.sha])) };
  for (const h of [...antiguos.map(r => r.header), ...registrosDeBorradores]) traducirCabecera(h, { ...ensayo, id: h.id });
  const trazas = { avisos, ahora, estructuras };
  log(`Por migrar: ${antiguos.length} registros, ${metasAntiguas.length} metadatos del almacén, ${necesarias.size} estructuras${o.estudio ? `, ${documentos.length} documentos de Estudio` : ''}.`);

  // 3. Estructuras nuevas (solo añade objetos al almacén).
  for (const p of plan) {
    const r = di(['structure', p.docling, '--original', p.original, '--profile', 'generic'], { KBOL_STORE: o.almacen });
    if (r.codigo !== 0) fallar(`di structure falló con la estructura ${p.sha} (código ${r.codigo}):\n${r.stderr.trim().split('\n').slice(-8).join('\n')}`);
    const salida = jsonDeSalida(r.stdout);
    const nueva = leerObjetoJson(o.almacen, salida.sha256);
    if (!sha256Valido(salida.sha256) || !nueva || nueva.profile !== 'structure-v1' || nueva.original_sha256 !== p.original) fallar(`di structure no produjo una structure-v1 del original ${p.original}`);
    estructuras.set(p.sha, salida.sha256);
    log(`  estructura ${p.sha.slice(0, 12)}… → ${salida.sha256.slice(0, 12)}…`);
  }

  // 4. Metadatos del almacén.
  for (const nombre of metasAntiguas) {
    const archivo = path.join(metaDir, nombre);
    const meta = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    fs.writeFileSync(archivo, JSON.stringify(Object.fromEntries(Object.entries(meta).map(([k, v]) => [META_KEYS[k] ?? k, v])), null, 1), 'utf8');
  }

  // 5. Registros.
  let escritos = 0;
  for (const r of antiguos) {
    const nuevo = traducirCabecera(r.header, { ...trazas, id: r.header.id });
    const cuerpo = traducirTexto(r.body, [...ids.keys()]);
    const destino = path.join(path.dirname(r.archivo), `${nuevo.id}.md`);
    fs.writeFileSync(destino, renderizarRegistro(nuevo, cuerpo), 'utf8');
    if (destino !== r.archivo) fs.rmSync(r.archivo);
    escritos++;
  }
  log(`  ${escritos} registros reescritos.`);

  // 6. Datos de Estudio.
  let tocados = 0;
  for (const archivo of archivosEstudio) {
    const original = fs.readFileSync(archivo, 'utf8');
    let json = JSON.parse(original);
    let cambio = false;
    if (path.basename(path.dirname(archivo)) === 'kbDrafts' && Array.isArray(json.records)) {
      json.records = json.records.map(x => {
        if (!x?.record || !esAntiguo(x.record)) return x;
        cambio = true;
        return { record: traducirCabecera(x.record, { ...trazas, id: x.record.id }), body: traducirTexto(String(x.body ?? ''), [...ids.keys()]) };
      });
    }
    const [reapuntado, c] = reapuntar(json, estructuras, ids);
    json = reapuntado; cambio ||= c;
    if (!cambio) continue;
    // Un nacimiento se llama como el registro al que se refiere.
    const base = path.basename(archivo, '.json');
    const destino = ids.has(base) ? path.join(path.dirname(archivo), `${ids.get(base)}.json`) : archivo;
    fs.writeFileSync(destino, JSON.stringify(json, null, 2) + '\n', 'utf8');
    if (destino !== archivo) fs.rmSync(archivo);
    tocados++;
  }
  if (o.estudio) log(`  ${tocados} archivos de datos de Estudio reapuntados.`);

  // 7. Validación con KBOL.
  let malos = 0;
  const finales = listarMarkdown(kbRoot);
  let validados = 0;
  for (const archivo of finales) {
    const r = kbol(['validate', '--mode', 'proposal', archivo]);
    let resultado;
    try { resultado = JSON.parse(r.stdout).result; } catch { /* abajo */ }
    if (r.codigo === 0 && resultado?.state === 'completed' && (resultado.errors ?? []).length === 0) validados++;
    else { malos++; log(`  NO VALIDA ${path.relative(o.conocimiento, archivo)}: ${resultado ? JSON.stringify(resultado.errors ?? resultado) : r.stdout.slice(0, 300) || r.stderr.slice(0, 300)}`); }
  }
  log(`validate: ${validados}/${finales.length} completed.`);
  const cuenta = (operacion) => {
    const r = kbol([operacion, o.conocimiento, '--folder', 'kb', '--store', o.almacen]);
    let sobre; try { sobre = JSON.parse(r.stdout); } catch { sobre = null; }
    return { codigo: r.codigo, sobre };
  };
  const citas = cuenta('citations');
  const integridad = cuenta('integrity');
  const cc = citas.sobre?.result?.count, ci = integridad.sobre?.result?.count;
  log(`citations: ${cc ? Object.entries(cc).map(([k, v]) => `${k} ${v}`).join(', ') : `sin resultado (código ${citas.codigo})`}.`);
  log(`integrity: ${ci ? Object.entries(ci).map(([k, v]) => `${k} ${v}`).join(', ') : `sin resultado (código ${integridad.codigo})`}.`);
  if (cc && (cc.broken || cc.inconsistent || cc.ambiguous || cc.uncheckable)) malos++;
  if (ci && (ci.altered || ci.missing || ci.unchecked)) malos++;
  if (!cc || !ci) malos++;
  for (const a of avisos) log(`aviso: ${a}`);
  // El gancho instalado en el repositorio de conocimiento es una copia: si es la antigua, rechazaría el árbol migrado.
  const gancho = path.join(o.conocimiento, '.git', 'hooks', 'pre-commit');
  if (fs.existsSync(gancho) && /kbol validar|--carpeta/.test(fs.readFileSync(gancho, 'utf8'))) {
    log(`aviso: el gancho instalado (${gancho}) es el antiguo, con los comandos en español: sustitúyelo por scripts/conocimiento/pre-commit antes de hacer el commit.`);
  }
  log(malos === 0
    ? 'Migración completa. Revisa `git diff` en el repositorio de conocimiento y haz el commit tú; el script no lo hace.'
    : 'La migración se aplicó, pero KBOL no da por buena la base: revisa lo anterior (git checkout en conocimiento deshace los registros; el almacén solo ha ganado objetos y metadatos traducidos).');
  return malos === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exit(migrar(process.argv.slice(2))); }
  catch (error) {
    if (error instanceof Abortar) { console.error(`No se ha tocado nada: ${error.message}`); process.exit(2); }
    throw error;
  }
}
