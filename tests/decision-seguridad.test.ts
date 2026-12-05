import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import { createRequire } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { ChatStore, JobStore } from "../src/core/ports.ts";

// E2: registro de decisiones de seguridad. Una linea `[seguridad] {json}` por decision, con la ruta etiquetada, solo el
// host de las URL y nunca contenido. Las herramientas, las rutas HTTP y las fichas son las reales, sobre un HOME temporal;
// lo unico que se captura es la salida estandar del servidor, que es por donde la carcasa recoge main.log.
const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "lh-decisiones-")));
const home = path.join(root, "home");
const data = path.join(root, "data");
const study = path.join(home, "Study");
const fuera = path.join(home, "Fuera");
const docs = path.join(home, "Docs", "apuntes.md");
const claves = ["HOME", "USERPROFILE", "LH_AUTH_FILE", "LH_DATA_DIR", "LH_DESKTOP_SERVER", "LH_DESKTOP_API_SECRET"];
const prior = Object.fromEntries(claves.map((key) => [key, process.env[key]]));
Object.assign(process.env, { HOME: home, USERPROFILE: home, LH_AUTH_FILE: path.join(root, "private", "keys.json"), LH_DATA_DIR: data });
await fs.mkdir(path.join(root, "private"), { recursive: true });
await fs.writeFile(path.join(root, "private", "keys.json"), "{}\n");
const CONTENIDO = "CONTENIDO-CONFIDENCIAL-DEL-ALUMNO";
for (const [file, texto] of [[path.join(study, "apuntes.md"), CONTENIDO], [path.join(fuera, "otro.md"), CONTENIDO], [docs, CONTENIDO]] as const) {
	await fs.mkdir(path.dirname(file), { recursive: true });
	await fs.writeFile(file, texto);
}

const require = createRequire(import.meta.url);
const { emitirConcesion } = require("../electron/concesiones.cjs") as { emitirConcesion(secreto: string, datos: Record<string, unknown>): string };
const { PREFIJO_SEGURIDAD, etiquetarRuta, registrarDecision, soloHost } = await import("../src/core/decision-seguridad.ts");
const { chatStore } = await import("../src/store/chats.ts");
const { SETTINGS_FILE } = await import("../config.ts");
const { setFileAccessPolicy, setConversationGrants } = await import("../src/agent/tools/file-access.ts");
const { setEstadoDeDivulgacion } = await import("../src/agent/tools/divulgacion.ts");
const { estadoDeDivulgacionDelChat } = await import("../src/server/divulgacion.ts");
const { createTeacherTools } = await import("../src/agent/tools.ts");
const { jobTools } = await import("../src/agent/tools/jobs.ts");
const { createWebTools } = await import("../src/agent/tools/web.ts");
const { ProcedenciaDeUrl } = await import("../src/agent/tools/url-provenance.ts");
const { safeFetch, safeFetchOverride } = await import("../src/agent/tools/safe-fetch.ts");
const { POST: concederChat, DELETE: revocarChat } = await import("../app/api/chats/[id]/concesiones/route.ts");
const { PUT: putSeccion } = await import("../app/api/settings/[section]/route.ts");

const secreto = "f".repeat(64);
const ficha = (kind: string, ruta?: string) => emitirConcesion(secreto, { kind, ...(ruta ? { path: ruta } : {}) });
const peticion = (metodo: string, cuerpo?: unknown) => new Request("http://127.0.0.1/api/x", { method: metodo, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo), headers: { "Content-Type": "application/json" } }) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

type Linea = Record<string, unknown>;

/** Ejecuta `fn` y devuelve las decisiones que escribio en la salida estandar; lo demas pasa a la salida de verdad. */
async function capturando(fn: () => Promise<unknown> | unknown): Promise<{ lineas: Linea[]; crudas: string[] }> {
	const original = process.stdout.write.bind(process.stdout);
	const crudas: string[] = [];
	process.stdout.write = ((trozo: string | Uint8Array, ...resto: unknown[]) => {
		if (typeof trozo === "string" && trozo.startsWith(PREFIJO_SEGURIDAD)) { crudas.push(trozo); return true; }
		return (original as (...a: unknown[]) => boolean)(trozo, ...resto);
	}) as typeof process.stdout.write;
	try { await fn(); } finally { process.stdout.write = original; }
	return { crudas, lineas: crudas.map((c) => JSON.parse(c.slice(PREFIJO_SEGURIDAD.length)) as Linea) };
}

before(() => {
	process.env.LH_DESKTOP_SERVER = "1";
	process.env.LH_DESKTOP_API_SECRET = secreto;
	setFileAccessPolicy(() => ({ restricted: true, folders: [study] }));
	setConversationGrants(() => []);
	setEstadoDeDivulgacion({ leer: estadoDeDivulgacionDelChat, marcar: (id) => chatStore.markPrivateData(id) });
});
afterEach(() => { safeFetchOverride.current = undefined; });
after(async () => {
	setFileAccessPolicy(() => ({ restricted: false, folders: [] }));
	setEstadoDeDivulgacion({ leer: () => ({ datosPrivados: false, investigacionConcedida: false }), marcar: () => {} });
	for (const [key, value] of Object.entries(prior)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
	await fs.rm(root, { recursive: true, force: true });
});

describe("el formato: ruta etiquetada, URL reducida a su host, una linea", () => {
	it("etiqueta el HOME, las carpetas de datos y lo desconocido; lo relativo queda igual", () => {
		assert.equal(etiquetarRuta(path.join(home, "Study", "a.md")), "~/Study/a.md");
		assert.equal(etiquetarRuta(home), "~");
		assert.equal(etiquetarRuta(path.join(data, "chats", "c.json")), "<datos>/chats/c.json");
		assert.equal(etiquetarRuta(path.join(os.tmpdir(), "otro-sitio", "secreto.txt")), "<externa>/secreto.txt");
		assert.equal(etiquetarRuta("notas/a.md"), "notas/a.md");
		assert.equal(etiquetarRuta(`${home}-vecino${path.sep}x`), "<externa>/x", "un prefijo de texto no es una carpeta contenida");
		assert.ok(etiquetarRuta(`${path.join(home, "x")}${"a".repeat(1000)}`).length < 400, "recortada");
	});

	it("de una URL solo sale el host: ni credenciales, ni ruta, ni consulta", () => {
		assert.equal(soloHost("https://usuario:clave@ejemplo.org:8443/ruta/secreta?token=abc#frag"), "ejemplo.org:8443");
		assert.equal(soloHost("no es una url"), "<url-invalida>");
	});

	it("registrarDecision escribe una sola linea JSON y no admite contenido", async () => {
		const { crudas, lineas } = await capturando(() => registrarDecision({
			area: "url", decision: "denegada", motivo: "sin-procedencia", herramienta: "web_fetch",
			url: "https://ejemplo.org/privado/notas?q=lo-que-leyo", ruta: path.join(home, "Study", "a.md"),
		}));
		assert.equal(crudas.length, 1);
		assert.ok(crudas[0]!.endsWith("\n") && crudas[0]!.indexOf("\n") === crudas[0]!.length - 1, "una linea");
		assert.deepEqual(lineas[0], { evento: "decision", area: "url", decision: "denegada", motivo: "sin-procedencia", herramienta: "web_fetch", host: "ejemplo.org", ruta: "~/Study/a.md" });
		assert.doesNotMatch(crudas[0]!, /privado|lo-que-leyo|notas/);
	});
});

describe("herramientas de ficheros: cada llamada deja su decision", () => {
	const chat = () => chatStore.createChat("c").id;
	const herramientas = (id: string) => createTeacherTools({ chatId: id, chatStore: { getChat: () => null, saveImageSnapshot: () => {} } as unknown as ChatStore, jobStore: {} as JobStore, spawn: () => {} });
	const llamar = (tool: AgentTool<any>, args: unknown) => tool.execute!("call", args);

	it("una lectura permitida: herramienta, ruta etiquetada y ni una palabra del contenido", async () => {
		const tools = herramientas(chat());
		const { lineas, crudas } = await capturando(() => llamar(tools.read!, { path: path.join(study, "apuntes.md") }));
		assert.equal(lineas.length, 1);
		assert.deepEqual({ ...lineas[0], chat: undefined }, { evento: "decision", area: "ficheros", decision: "permitida", motivo: "dentro-de-la-politica", herramienta: "read", ruta: "~/Study/apuntes.md", chat: undefined });
		assert.doesNotMatch(crudas.join(""), /CONFIDENCIAL|CONTENIDO/);
	});

	it("una lectura fuera de las carpetas: denegada con su motivo y la ruta etiquetada, sin contenido", async () => {
		const tools = herramientas(chat());
		const { lineas, crudas } = await capturando(() => assert.rejects(llamar(tools.read!, { path: path.join(fuera, "otro.md") }), /Access denied/));
		assert.equal(lineas.length, 1);
		assert.equal(lineas[0]!.decision, "denegada");
		assert.equal(lineas[0]!.motivo, "fuera-de-las-carpetas");
		assert.equal(lineas[0]!.herramienta, "read");
		assert.equal(lineas[0]!.ruta, "~/Fuera/otro.md");
		assert.doesNotMatch(crudas.join(""), /CONFIDENCIAL|CONTENIDO/);
		assert.doesNotMatch(crudas.join(""), new RegExp(root.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")), "la ruta absoluta del equipo no sale");
	});

	it("ubicacion protegida, ruta de red y dispositivo: cada una con su motivo", async () => {
		const tools = herramientas(chat());
		const casos: [string, string, string][] = [
			[path.join(home, ".ssh", "id_demo"), "ubicacion-protegida", "~/.ssh/id_demo"],
			["//atacante/recurso/x.txt", "red-o-dispositivo", "<externa>/x.txt"],
		];
		if (process.platform === "win32") casos.push([path.join(study, "NUL.txt"), "nombre-reservado", "~/Study/NUL.txt"]);
		for (const [ruta, motivo, etiqueta] of casos) {
			const { lineas } = await capturando(() => assert.rejects(llamar(tools.read!, { path: ruta }), /Access denied/));
			assert.deepEqual(lineas.map((l) => [l.decision, l.motivo, l.ruta]), [["denegada", motivo, etiqueta]], ruta);
		}
	});

	it("un fallo que no es de seguridad (el fichero no existe) no deja decision", async () => {
		const tools = herramientas(chat());
		const { lineas } = await capturando(() => assert.rejects(llamar(tools.read!, { path: path.join(study, "no-existe.md") })));
		assert.deepEqual(lineas, []);
	});

	it("ls sin ruta (carpetas permitidas) se registra sin ruta", async () => {
		const tools = herramientas(chat());
		const { lineas } = await capturando(() => llamar(tools.ls!, {}));
		assert.equal(lineas.length, 1);
		assert.equal(lineas[0]!.herramienta, "ls");
		assert.equal("ruta" in lineas[0]!, false);
	});
});

describe("URL: procedencia y saltos de redireccion, solo el host", () => {
	const SECRETA = "https://sitio-remoto.example/privado/lo-que-leyo?token=abc123";

	it("una URL sin procedencia se rechaza y la linea lleva el host, no la ruta ni la consulta", async () => {
		const web = createWebTools(() => null, new ProcedenciaDeUrl());
		const { lineas, crudas } = await capturando(async () => {
			const texto = await web.web_fetch!.execute!("c", { url: SECRETA });
			assert.match((texto.content[0] as { text: string }).text, /refused/);
		});
		assert.deepEqual(lineas, [{ evento: "decision", area: "url", decision: "denegada", motivo: "sin-procedencia", herramienta: "web_fetch", host: "sitio-remoto.example" }]);
		assert.doesNotMatch(crudas.join(""), /privado|lo-que-leyo|abc123|token/);
	});

	it("una URL con procedencia se permite, tambien solo con su host", async () => {
		const procedencia = new ProcedenciaDeUrl([SECRETA]);
		safeFetchOverride.current = async () => new Response("<html><body>hola</body></html>", { headers: { "content-type": "text/html" } });
		const web = createWebTools(() => null, procedencia);
		const { lineas, crudas } = await capturando(() => web.web_fetch!.execute!("c", { url: SECRETA }));
		assert.equal(lineas[0]!.decision, "permitida");
		assert.equal(lineas[0]!.motivo, "con-procedencia");
		assert.equal(lineas[0]!.host, "sitio-remoto.example");
		assert.doesNotMatch(crudas.join(""), /privado|lo-que-leyo|abc123/);
	});

	it("cada salto de redireccion deja una linea con el host de origen y el de destino", async () => {
		const respuestas = [
			new Response(null, { status: 302, headers: { location: "https://b.example/ruta/privada?q=secreto" } }),
			new Response("ok"),
		];
		safeFetchOverride.current = async () => respuestas.shift()!;
		const { lineas, crudas } = await capturando(() => safeFetch("https://a.example/inicio?x=1"));
		assert.deepEqual(lineas, [{ evento: "decision", area: "url", decision: "permitida", motivo: "redireccion", salto: 1, host: "a.example", hostDestino: "b.example" }]);
		assert.doesNotMatch(crudas.join(""), /privada|secreto|inicio|x=1/);
	});

	it("una redireccion a un esquema que no es http(s) se niega y se registra", async () => {
		safeFetchOverride.current = async () => new Response(null, { status: 302, headers: { location: "file:///C:/secreto.txt" } });
		const { lineas, crudas } = await capturando(() => assert.rejects(safeFetch("https://a.example/x"), /non-http/));
		assert.deepEqual(lineas.map((l) => [l.decision, l.motivo, l.host]), [["denegada", "redireccion-no-http", "a.example"]]);
		assert.doesNotMatch(crudas.join(""), /secreto/);
	});
});

describe("research: bloqueada o permitida por la divulgacion", () => {
	function jobs(chatId: string) {
		const jobStore = { findJobByToolCallId: () => undefined, createJob: () => ({ id: "job_1" }) } as unknown as JobStore;
		return jobTools({ chatId, jobStore, spawn: () => {} });
	}

	it("con datos privados y sin permiso se bloquea; con permiso se permite; sin datos privados, tambien", async () => {
		const id = chatStore.createChat("c").id;
		const research = jobs(id).research!;
		const limpio = await capturando(() => research.execute!("r0", { question: "q" }));
		assert.deepEqual(limpio.lineas.map((l) => [l.decision, l.motivo]), [["permitida", "sin-datos-privados"]]);

		chatStore.markPrivateData(id);
		const bloqueada = await capturando(() => assert.rejects(research.execute!("r1", { question: "q" }), /private files/));
		assert.deepEqual(bloqueada.lineas.map((l) => [l.area, l.decision, l.motivo, l.herramienta]), [["research", "denegada", "datos-privados-sin-permiso", "research"]]);

		chatStore.setResearchDisclosure(id, new Date().toISOString());
		const permitida = await capturando(() => research.execute!("r2", { question: "q" }));
		assert.deepEqual(permitida.lineas.map((l) => [l.decision, l.motivo]), [["permitida", "permiso-del-alumno"]]);
	});
});

describe("concesiones y ajustes: canje, revocacion y ampliaciones rechazadas", () => {
	it("canjear una ficha deja una linea con el tipo y la ruta etiquetada; reutilizarla, otra de rechazo", async () => {
		const id = chatStore.createChat("c").id;
		const unica = ficha("chat-path", docs);
		const canje = await capturando(async () => { assert.equal((await concederChat(peticion("POST", { tokens: [unica] }), ctx(id))).status, 200); });
		assert.deepEqual(canje.lineas.map((l) => [l.area, l.decision, l.motivo, l.tipo, l.ruta]), [["concesion", "concedida", "ficha-canjeada", "chat-path", "~/Docs/apuntes.md"]]);
		assert.doesNotMatch(canje.crudas.join(""), /CONFIDENCIAL|CONTENIDO|nonce|eyJ/);

		const reuso = await capturando(async () => { assert.equal((await concederChat(peticion("POST", { tokens: [unica] }), ctx(id))).status, 403); });
		assert.deepEqual(reuso.lineas.map((l) => [l.decision, l.motivo, l.tipo]), [["denegada", "reutilizada", "chat-path"]]);

		const revocada = await capturando(async () => { assert.equal((await revocarChat(peticion("DELETE", { ruta: docs }), ctx(id))).status, 200); });
		assert.deepEqual(revocada.lineas.map((l) => [l.decision, l.tipo, l.ruta]), [["revocada", "chat-path", "~/Docs/apuntes.md"]]);
	});

	it("ampliar el acceso por la escritura generica de Ajustes se rechaza y se registra", async () => {
		await fs.mkdir(path.dirname(SETTINGS_FILE), { recursive: true });
		await fs.writeFile(SETTINGS_FILE, JSON.stringify({ version: 1, agent: { fileAccess: { restricted: true, folders: [] } } }));
		const { lineas } = await capturando(async () => {
			const respuesta = await putSeccion(peticion("PUT", { fileAccess: { restricted: false, folders: [] } }), { params: Promise.resolve({ section: "agent" }) });
			assert.equal(respuesta.status, 403);
		});
		assert.deepEqual(lineas.map((l) => [l.area, l.decision, l.motivo, l.tipo]), [["ajustes", "denegada", "ampliacion-por-ajustes", "unrestrict"]]);
	});
});
