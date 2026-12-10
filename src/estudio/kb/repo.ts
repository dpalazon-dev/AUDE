import childProcess from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newKbId, parseRecord, recordPath, renderRecord } from './records.ts';
import { FOLDER, type KbPerson, type KbRole } from './types.ts';
import { KBOL_ULTIMO_RECURSO, comprobarKbol, errorDeGit, errorDeUv, gitAbsoluto } from '../kbol-requisitos.ts';
import { autorKbol, nombreEstudiante } from '../identidad.ts';
import { entornoDeHijo } from '../../core/entorno-hijo.ts';
import { ejecutableOPorNombre } from '../../core/ejecutable.ts';

export interface KbConfig {
  /** Git repository holding the knowledge base (`kb/` inside). */
  kbDir: string;
  /** KBOL checkout whose `kbol validate` checks every record before it is written. */
  kbolDir: string;
  uv: string;
  /** The `git` executable: the system's, or the portable one the installer ships (`ESTUDIO_GIT`). */
  git?: string;
  /** `estado.json` of the managed KBOL while the app is still preparing it. */
  kbolEstado?: string;
  /** The pre-commit hook installed in the repository (`ESTUDIO_GANCHO`); none, none installed. */
  gancho?: string;
}

export function kbConfig(env: NodeJS.ProcessEnv = process.env, home = env.USERPROFILE ?? env.HOME ?? '.'): KbConfig {
  return {
    kbDir: env.ESTUDIO_KB_DIR ?? path.join(/*turbopackIgnore: true*/ home, 'Learning'),
    kbolDir: env.ESTUDIO_KBOL_DIR ?? KBOL_ULTIMO_RECURSO(home),
    // Por ruta absoluta (H10): la que fija la carcasa o, si no, la del PATH. Sin ninguna queda el nombre, que no se lanza:
    // comprobarKbol y git() fallan con un mensaje claro.
    uv: ejecutableOPorNombre('uv', env.ESTUDIO_UV, env),
    git: ejecutableOPorNombre('git', env.ESTUDIO_GIT, env),
    ...(env.ESTUDIO_KBOL_ESTADO ? { kbolEstado: env.ESTUDIO_KBOL_ESTADO } : {}),
    ...(env.ESTUDIO_GANCHO ? { gancho: env.ESTUDIO_GANCHO } : {}),
  };
}

export const AMBITO = 'estudio';
export const AUTHOR = autorKbol();

interface Run { code: number | null; stdout: string; stderr: string }

function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, traducir: (error: NodeJS.ErrnoException) => string | null = error => errorDeUv(command, error)): Promise<Run> {
  return new Promise((resolve, reject) => {
    const child = childProcess.spawn(command, args, { cwd, env, windowsHide: true });
    let stdout = '', stderr = '';
    child.stdout?.setEncoding('utf8').on('data', c => { stdout += c; });
    child.stderr?.setEncoding('utf8').on('data', c => { stderr += c; });
    child.on('error', error => reject(new Error(traducir(error) ?? `No se pudo ejecutar ${command}: ${error.message}`)));
    child.on('close', code => resolve({ code, stdout, stderr }));
  });
}

/** git y el gancho pre-commit que lanza: el entorno de `git` (H4) más la identidad del lote y dónde están uv y KBOL para el gancho. */
async function git(exe: string, config: KbConfig, args: string[]): Promise<string> {
  const r = await run(gitAbsoluto(exe), ['-c', 'core.autocrlf=false', ...args], config.kbDir, entornoDeHijo('git', {
    ESTUDIO_UV: config.uv, ESTUDIO_KBOL_DIR: config.kbolDir,
    GIT_AUTHOR_NAME: nombreEstudiante(), GIT_AUTHOR_EMAIL: `${AUTHOR.slice('human:'.length)}@learning.local`, GIT_COMMITTER_NAME: 'Estudio', GIT_COMMITTER_EMAIL: 'estudio@learning.local',
  }), error => errorDeGit(exe, error));
  if (r.code !== 0) throw new Error(`git ${args[0]} falló: ${(r.stderr || r.stdout).trim().slice(-1000)}`);
  return r.stdout.trim();
}

export interface KbFile { path: string; text: string }
export interface StoredRecord { path: string; header: Record<string, unknown>; body: string }

export interface KbRepo {
  readonly config: KbConfig;
  ensureInitialized(): Promise<void>;
  /** The person and role a `question` names as responsible; records only, no governance. */
  owner(): { persona: string; rol: string };
  list(): StoredRecord[];
  get(id: string): StoredRecord | null;
  /** For each fact a commit message says was replaced («Sustituye X por Y»), the commit date as an ISO instant. Empty when there is no history. */
  sustituciones(): Map<string, string>;
  validate(files: readonly KbFile[]): Promise<string[]>;
  commit(files: readonly KbFile[], message: string, alsoAdd?: readonly string[]): Promise<string>;
  /** Deletes one record file with a commit of its own; git keeps what it held. */
  remove(file: string, message: string): Promise<string>;
}

const README = `# Learning

Base de conocimiento de estudio de ${nombreEstudiante()}, en formato KBOL (registros en modo propuesta, validados con \`kbol validate\`).
Sin gobernanza: sin arranque, integración ni aprobaciones. Cada lote confirmado en la app Estudio es un commit.

- \`kb/fuentes\`: documentos (el original y, de un PDF, su estructura de Document Intelligence); los archivos están en el almacén, fuera de git.
- \`kb/hechos\`: lo que afirma una fuente, con cita literal verificada.
- \`kb/entidades\`: tareas, métodos, datasets, métricas, conceptos y familias de modelos.
- \`kb/preguntas\`, \`kb/hipotesis\`, \`kb/sintesis\`: interpretación propia.
- \`kb/personas\`: persona y rol de ${nombreEstudiante()}, solo como referencia de las preguntas.
`;

/** First line that marks a hook as this app's: only a hook that carries it is ever replaced. */
const MARCA_GANCHO = '# Gancho pre-commit del repositorio de conocimiento';

/** Installs the knowledge base's pre-commit hook (scripts/conocimiento/pre-commit, shipped in the package) in its repository.
 * A hook the user wrote is never touched; one of this app's older versions is brought up to date. Line endings are LF: the hook is a shell script. */
export function instalarGancho(kbDir: string, fuente: string): 'instalado' | 'actualizado' | 'igual' | 'ajeno' {
  const hooks = path.join(/*turbopackIgnore: true*/ kbDir, '.git', 'hooks');
  const destino = path.join(/*turbopackIgnore: true*/ hooks, 'pre-commit');
  const texto = fs.readFileSync(fuente, 'utf8').replace(/\r\n/g, '\n');
  const actual = fs.existsSync(destino) ? fs.readFileSync(destino, 'utf8').replace(/\r\n/g, '\n') : null;
  if (actual === texto) return 'igual';
  if (actual !== null && !actual.includes(MARCA_GANCHO)) return 'ajeno';
  fs.mkdirSync(hooks, { recursive: true });
  fs.writeFileSync(destino, texto, { encoding: 'utf8', mode: 0o755 });
  return actual === null ? 'instalado' : 'actualizado';
}

export function openKbRepo(config: KbConfig, now: () => string): KbRepo {
  const kbRoot = path.join(/*turbopackIgnore: true*/ config.kbDir, 'kb');
  // Sin git en la configuración (no la pasó la carcasa), el del PATH por ruta absoluta; si no hay, el nombre, que gitAbsoluto rechaza (H10).
  const gitEnBase = (args: string[]) => git(config.git ?? ejecutableOPorNombre('git', undefined), config, args);

  function readAll(): StoredRecord[] {
    if (!fs.existsSync(kbRoot)) return [];
    const out: StoredRecord[] = [];
    for (const folder of new Set(Object.values(FOLDER))) {
      const dir = path.join(/*turbopackIgnore: true*/ kbRoot, folder);
      if (!fs.existsSync(dir)) continue;
      for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.md')).sort()) {
        try {
          const { header, body } = parseRecord(fs.readFileSync(path.join(/*turbopackIgnore: true*/ dir, name), 'utf8'));
          out.push({ path: `kb/${folder}/${name}`, header, body });
        } catch { /* an unreadable file is skipped here; kbol validate reports it */ }
      }
    }
    return out;
  }

  function owner(): { persona: string; rol: string } {
    const records = readAll();
    const persona = records.find(r => r.header.type === 'person')?.header.id;
    const rol = records.find(r => r.header.type === 'role')?.header.id;
    if (typeof persona !== 'string' || typeof rol !== 'string') throw new Error('La base no está inicializada: faltan la persona y el rol de quien estudia');
    return { persona, rol };
  }

  async function validate(files: readonly KbFile[]): Promise<string[]> {
    if (files.length > 0) comprobarKbol('Guardar en la base de conocimiento', config);
    const dir = fs.mkdtempSync(path.join(/*turbopackIgnore: true*/ os.tmpdir(), 'estudio-kbval-'));
    try {
      const errors: string[] = [];
      for (const [i, file] of files.entries()) {
        const target = path.join(/*turbopackIgnore: true*/ dir, `${i}-${path.basename(file.path)}`);
        fs.writeFileSync(target, file.text, 'utf8');
        const r = await run(config.uv, ['run', '--no-sync', 'kbol', 'validate', '--mode', 'proposal', target], config.kbolDir, entornoDeHijo('kbol', { PYTHONIOENCODING: 'utf-8' }));
        let result: { state?: string; errors?: unknown[]; code?: string; reason?: string } | undefined;
        try { result = JSON.parse(r.stdout).result; } catch { /* reported below */ }
        if (!result) errors.push(`${file.path}: kbol validate no devolvió un resultado (${(r.stderr || r.stdout).trim().slice(-300)})`);
        else if (result.state !== 'completed' || (result.errors ?? []).length > 0) {
          // A `failed` result without `errors` carries `code` and `reason` instead.
          const detail = (result.errors ?? []).map(e => typeof e === 'string' ? e : JSON.stringify(e)).join('; ') || [result.code, result.reason].filter(Boolean).join(': ') || result.state;
          errors.push(`${file.path}: ${detail}`);
        }
      }
      return errors;
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }

  async function commit(files: readonly KbFile[], message: string, alsoAdd: readonly string[] = []): Promise<string> {
    const errors = await validate(files);
    if (errors.length > 0) throw new Error(`KBOL rechaza el lote, no se ha escrito nada:\n${errors.join('\n')}`);
    // What each path held before, so a failed batch restores files already in the repository instead of deleting them.
    const previous = new Map<string, string | null>();
    try {
      for (const file of files) {
        const target = path.join(/*turbopackIgnore: true*/ config.kbDir, file.path);
        previous.set(file.path, fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, file.text, 'utf8');
      }
      const paths = [...previous.keys(), ...alsoAdd];
      await gitEnBase(['add', '--', ...paths]);
      // Only this batch: whatever else the learner has staged in the repository stays out of the commit.
      await gitEnBase(['commit', '-q', '-m', message, '--', ...paths]);
      return await gitEnBase(['rev-parse', 'HEAD']);
    } catch (error) {
      await gitEnBase(['reset', '-q', '--', ...previous.keys()]).catch(() => {});
      for (const [p, text] of previous) {
        if (text === null) fs.rmSync(path.join(/*turbopackIgnore: true*/ config.kbDir, p), { force: true });
        else fs.writeFileSync(path.join(/*turbopackIgnore: true*/ config.kbDir, p), text, 'utf8');
      }
      throw error;
    }
  }

  async function remove(file: string, message: string): Promise<string> {
    const target = path.join(/*turbopackIgnore: true*/ config.kbDir, file);
    const previous = fs.readFileSync(target, 'utf8');
    try {
      fs.rmSync(target);
      await gitEnBase(['add', '--', file]);
      await gitEnBase(['commit', '-q', '-m', message, '--', file]);
      return await gitEnBase(['rev-parse', 'HEAD']);
    } catch (error) {
      // A commit that the hook or git refused leaves the record where it was.
      await gitEnBase(['reset', '-q', '--', file]).catch(() => {});
      fs.writeFileSync(target, previous, 'utf8');
      throw error;
    }
  }

  return {
    config,
    owner,
    list: readAll,
    get: id => readAll().find(r => r.header.id === id) ?? null,
    sustituciones() {
      const out = new Map<string, string>();
      let log: string;
      try {
        log = childProcess.execFileSync(gitAbsoluto(config.git ?? ejecutableOPorNombre('git', undefined)), ['-c', 'core.autocrlf=false', 'log', '--format=%cI%x1f%B%x1e'], {
          cwd: config.kbDir, env: entornoDeHijo('git'), encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
        });
      } catch { return out; } // no repository or no commits yet: nothing was replaced
      // Newest first, so the latest commit that names a fact wins.
      for (const entry of log.split('\x1e')) {
        const [date, message = ''] = entry.trim().split('\x1f');
        if (!date) continue;
        for (const m of message.matchAll(/^Sustituye (\S+) por (\S+)$/gm)) if (!out.has(m[1]!)) out.set(m[1]!, date);
      }
      return out;
    },
    validate,
    commit,
    remove,

    async ensureInitialized() {
      fs.mkdirSync(config.kbDir, { recursive: true });
      if (!fs.existsSync(path.join(/*turbopackIgnore: true*/ config.kbDir, '.git'))) await gitEnBase(['init', '-q', '-b', 'main']);
      // Before the first commit, so that it too goes through KBOL's guarantees.
      if (config.gancho && fs.existsSync(path.join(/*turbopackIgnore: true*/ config.kbDir, '.git', 'config'))) instalarGancho(config.kbDir, config.gancho);
      if (readAll().some(r => r.header.type === 'person')) return;
      for (const folder of new Set(Object.values(FOLDER))) fs.mkdirSync(path.join(/*turbopackIgnore: true*/ kbRoot, folder), { recursive: true });
      const rolId = newKbId('role'), personaId = newKbId('person');
      const common = { class: 'record' as const, scope: AMBITO, author: AUTHOR, events: [] as [], sources: [] };
      const rol: KbRole = { ...common, id: rolId, type: 'role', title: 'Responsable del estudio', description: 'Rol de referencia para las preguntas de la base de estudio; sin gobernanza.', state: 'proposed', scopes: [AMBITO], capabilities: ['ratify'], approval_rule: 'one' };
      const persona: KbPerson = { ...common, id: personaId, type: 'person', title: nombreEstudiante(), description: 'Autor y lector único de la base de estudio.', state: 'proposed', nature: 'human', identity_ref: `declarada:${AUTHOR.slice('human:'.length)}`, holds: [{ role: rolId, from: now() }] };
      // An existing repository keeps its own README and attributes.
      const extra: string[] = [];
      for (const [name, text] of [['README.md', README], ['.gitattributes', '* text eol=lf\n']] as const) {
        const target = path.join(/*turbopackIgnore: true*/ config.kbDir, name);
        if (fs.existsSync(/*turbopackIgnore: true*/ target)) continue;
        fs.writeFileSync(target, text, 'utf8');
        extra.push(name);
      }
      await commit([
        { path: recordPath(rol), text: renderRecord(rol, '# Responsable del estudio\n\nRol de referencia; la base no usa la gobernanza de KBOL.') },
        { path: recordPath(persona), text: renderRecord(persona, `# ${nombreEstudiante()}\n\nAutor y lector único de la base de estudio.`) },
      ], 'Inicia la base de conocimiento de estudio', extra);
    },
  };
}
