import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import { createRequire } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { after, afterEach, before, describe, it, mock } from "node:test";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { ChatStore, JobStore } from "../src/core/ports.ts";

// Leer no es divulgar (H1): la marca de datos privados la pone una herramienta de ficheros que sale bien, el job
// `research` se niega en una conversacion marcada sin permiso, y el permiso se concede con una ficha nativa por chat.
// Sin red ni dialogos reales: las herramientas leen archivos sinteticos bajo un HOME temporal.
const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "lh-divulgacion-")));
const home = path.join(root, "home");
const data = path.join(root, "data");
const study = path.join(home, "Study");
const fuera = path.join(home, "Fuera");
const claves = ["HOME", "USERPROFILE", "LH_AUTH_FILE", "LH_DATA_DIR", "LH_DESKTOP_SERVER", "LH_DESKTOP_API_SECRET"];
const prior = Object.fromEntries(claves.map((key) => [key, process.env[key]]));
Object.assign(process.env, { HOME: home, USERPROFILE: home, LH_AUTH_FILE: path.join(root, "private", "keys.json"), LH_DATA_DIR: data });
await fs.mkdir(path.join(root, "private"), { recursive: true });
await fs.writeFile(path.join(root, "private", "keys.json"), "{}\n");
for (const [file, contenido] of [[path.join(study, "apuntes.md"), "APUNTES\n"], [path.join(fuera, "otro.md"), "OTRO\n"]] as const) {
	await fs.mkdir(path.dirname(file), { recursive: true });
	await fs.writeFile(file, contenido);
}
await fs.copyFile(path.join(import.meta.dirname, "fixtures", "sample-3page.pdf"), path.join(study, "apuntes.pdf"));

const require = createRequire(import.meta.url);
const { emitirConcesion } = require("../electron/concesiones.cjs") as { emitirConcesion(secreto: string, datos: Record<string, unknown>): string };
const { chatStore } = await import("../src/store/chats.ts");
const { PATHS } = await import("../config.ts");
const { setFileAccessPolicy, setConversationGrants } = await import("../src/agent/tools/file-access.ts");
const { setEstadoDeDivulgacion, estadoDeDivulgacion, INVESTIGACION_BLOQUEADA } = await import("../src/agent/tools/divulgacion.ts");
const { conConcesionesDelChat } = await import("../src/agent/tools/concesiones-chat.ts");
const { estadoDeDivulgacionDelChat } = await import("../src/server/divulgacion.ts");
const { createProberTools, createTeacherTools } = await import("../src/agent/tools.ts");
const { practiceTools } = await import("../src/agent/tools/practice.ts");
const { jobTools } = await import("../src/agent/tools/jobs.ts");
const { GET: estado, POST: conceder, DELETE: revocar } = await import("../app/api/chats/[id]/divulgacion/route.ts");

const secreto = "d".repeat(64);
const escritorio = () => { process.env.LH_DESKTOP_SERVER = "1"; process.env.LH_DESKTOP_API_SECRET = secreto; };
const navegador = () => { delete process.env.LH_DESKTOP_SERVER; delete process.env.LH_DESKTOP_API_SECRET; };
const ficha = (kind: string, datos: Record<string, unknown> = {}) => emitirConcesion(secreto, { kind, ...datos });

before(() => {
	setFileAccessPolicy(() => ({ restricted: true, folders: [study] }));
	setConversationGrants(() => []);
	setEstadoDeDivulgacion({ leer: estadoDeDivulgacionDelChat, marcar: (id) => chatStore.markPrivateData(id) });
});
afterEach(() => {
	mock.restoreAll();
	escritorio();
});
after(async () => {
	setFileAccessPolicy(() => ({ restricted: false, folders: [] }));
	setEstadoDeDivulgacion({ leer: () => ({ datosPrivados: false, investigacionConcedida: false }), marcar: () => {} });
	for (const [key, value] of Object.entries(prior)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
	await fs.rm(root, { recursive: true, force: true });
});

const nuevoChat = () => chatStore.createChat("c").id;
const marcado = (id: string) => chatStore.researchDisclosure(id).privateData;
async function llamar(tool: AgentTool<any>, args: unknown, id = "call"): Promise<string> {
	const result = await tool.execute!(id, args);
	return (result.content[0] as { text: string }).text;
}

/** Almacen de jobs en memoria: lo que importa es si se crea algun job. */
function almacenDeJobs() {
	const creados: Array<{ kind: string; chatId: string; toolCallId: string }> = [];
	const porLlamada = new Map<string, { id: string }>();
	const jobStore = {
		findJobByToolCallId: (_chat: string, toolCallId: string) => porLlamada.get(toolCallId),
		createJob: (spec: { kind: string; chatId: string; toolCallId: string }) => {
			creados.push(spec);
			const job = { id: `job_${creados.length}` };
			porLlamada.set(spec.toolCallId, job);
			return job;
		},
	} as unknown as JobStore;
	const spawned: string[] = [];
	return { jobStore, creados, porLlamada, spawned, spawn: (job: { id: string }) => { spawned.push(job.id); } };
}

function contexto(chatId: string, jobs = almacenDeJobs()) {
	return {
		jobs,
		ctx: { chatId, chatStore: { getChat: () => null, saveImageSnapshot: () => {} } as unknown as ChatStore, jobStore: jobs.jobStore, spawn: jobs.spawn, deliver: () => {} },
	};
}

describe("el registro del chat: marca pegajosa y permiso de investigar", () => {
	it("un chat nuevo no tiene marca ni permiso; los registros viejos cargan sin los campos", async () => {
		const id = nuevoChat();
		assert.deepEqual(chatStore.researchDisclosure(id), { privateData: false });
		const file = path.join(PATHS.chats, `${id}.json`);
		const registro = JSON.parse(await fs.readFile(file, "utf8"));
		assert.equal("datosPrivados" in registro, false);
		assert.equal("divulgacionInvestigacion" in registro, false);
		assert.deepEqual(chatStore.researchDisclosure("chat_no_existe"), { privateData: false });
		chatStore.markPrivateData("chat_no_existe"); // borrado a mitad de turno: nada que marcar, sin error
	});

	it("la marca es pegajosa: sobrevive a guardar mensajes, renombrar y volver a marcar; el permiso se pone y se quita", () => {
		const id = nuevoChat();
		chatStore.markPrivateData(id);
		chatStore.markPrivateData(id);
		chatStore.saveMessages(id, []);
		chatStore.renameChat(id, "otro");
		assert.equal(marcado(id), true);
		const antes = chatStore.getChat(id)!.updatedAt;
		chatStore.setResearchDisclosure(id, "2026-12-05T10:00:00.000Z");
		assert.deepEqual(chatStore.researchDisclosure(id), { privateData: true, granted: "2026-12-05T10:00:00.000Z" });
		assert.equal(chatStore.getChat(id)!.updatedAt, antes, "no es actividad");
		chatStore.setResearchDisclosure(id, null);
		assert.deepEqual(chatStore.researchDisclosure(id), { privateData: true }, "quitar el permiso no quita la marca");
		assert.throws(() => chatStore.setResearchDisclosure("chat_no_existe", "2026-12-05T10:00:00.000Z"), /not found/);
	});

	it("un permiso ilegible se lee como ausente; una rama hereda la marca pero no el permiso; la lista no los expone", async () => {
		const id = nuevoChat();
		chatStore.markPrivateData(id);
		const file = path.join(PATHS.chats, `${id}.json`);
		const registro = JSON.parse(await fs.readFile(file, "utf8"));
		registro.divulgacionInvestigacion = "ayer";
		await fs.writeFile(file, JSON.stringify(registro));
		assert.deepEqual(chatStore.researchDisclosure(id), { privateData: true });
		chatStore.setResearchDisclosure(id, "2026-12-05T10:00:00.000Z");
		const rama = chatStore.forkChat(id, [], "m1");
		assert.deepEqual(chatStore.researchDisclosure(rama.id), { privateData: true });
		const resumen = chatStore.listChats().find((c) => c.id === id)!;
		assert.equal("datosPrivados" in resumen, false);
		assert.equal("divulgacionInvestigacion" in resumen, false);
	});
});

describe("la marca de datos privados la pone una herramienta de ficheros que sale bien", () => {
	const registros: Array<[string, (c: ReturnType<typeof contexto>["ctx"]) => Record<string, AgentTool<any>>]> = [
		["profesor", (c) => createTeacherTools(c)],
		["sondeo", (c) => createProberTools(c)],
		["practica", (c) => practiceTools(c)],
	];
	for (const [nombre, construir] of registros) {
		it(`${nombre}: read, ls, find y grep marcan al salir bien, y la marca persiste entre turnos`, async () => {
			for (const [herramienta, args] of [
				["read", { path: path.join(study, "apuntes.md") }],
				["ls", { path: study }],
				["find", { path: study, pattern: "*.md" }],
				["grep", { path: study, pattern: "APUNTES" }],
			] as const) {
				const id = nuevoChat();
				const tools = construir(contexto(id).ctx);
				assert.equal(marcado(id), false);
				await llamar(tools[herramienta]!, args);
				assert.equal(marcado(id), true, `${nombre}.${herramienta}`);
				// Otro turno = otro registro: la marca sigue y nada la quita.
				construir(contexto(id).ctx);
				assert.equal(marcado(id), true);
			}
		});

		it(`${nombre}: una lectura denegada o fallida no marca`, async () => {
			const id = nuevoChat();
			const tools = construir(contexto(id).ctx);
			await assert.rejects(tools.read!.execute!("c1", { path: path.join(fuera, "otro.md") }), /Access denied/);
			await assert.rejects(tools.ls!.execute!("c2", { path: fuera }), /Access denied/);
			await assert.rejects(tools.read!.execute!("c3", { path: path.join(study, "no-existe.md") }));
			assert.equal(marcado(id), false);
		});
	}

	it("un resultado isError (aunque no lance) no marca; uno correcto si", async () => {
		const id = nuevoChat();
		const falso = (isError: boolean) => ({ name: "read", label: "read", description: "", parameters: {}, execute: async () => ({ content: [{ type: "text", text: "x" }], details: "x", isError }) }) as unknown as AgentTool<any>;
		await conConcesionesDelChat({ read: falso(true) }, id).read!.execute!("c", {});
		assert.equal(marcado(id), false);
		await conConcesionesDelChat({ read: falso(false) }, id).read!.execute!("c", {});
		assert.equal(marcado(id), true);
	});

	it("show_image marca, y pdf marca cuando el despacho valida la ruta; denegado no marca", async () => {
		const png = path.join(study, "foto.png");
		const { createCanvas } = await import("@napi-rs/canvas");
		await fs.writeFile(png, createCanvas(3, 3).toBuffer("image/png"));
		const a = nuevoChat();
		await llamar(createTeacherTools(contexto(a).ctx).show_image!, { path: png });
		assert.equal(marcado(a), true, "show_image");

		const b = nuevoChat();
		const tools = createTeacherTools(contexto(b).ctx);
		await assert.rejects(tools.pdf!.execute!("p0", { path: path.join(fuera, "otro.pdf"), question: "q" }), /Access denied/);
		assert.equal(marcado(b), false);
		assert.match(await llamar(tools.pdf!, { path: path.join(study, "apuntes.pdf"), question: "q" }, "p1"), /Dispatched/);
		assert.equal(marcado(b), true, "pdf");
	});

	it("visual solo marca cuando lleva una imagen del alumno", async () => {
		const png = path.join(study, "foto2.png");
		const { createCanvas } = await import("@napi-rs/canvas");
		await fs.writeFile(png, createCanvas(3, 3).toBuffer("image/png"));
		const id = nuevoChat();
		const tools = createTeacherTools(contexto(id).ctx);
		assert.match(await llamar(tools.visual!, { brief: "una parabola" }, "v1"), /Dispatched/);
		assert.equal(marcado(id), false, "sin imagen no se lee ningun archivo");
		assert.match(await llamar(tools.visual!, { brief: "marca", image: png }, "v2"), /Dispatched/);
		assert.equal(marcado(id), true);
	});

	it("los registros anteriores a la marca se marcan si su historial tiene una lectura correcta", () => {
		const id = nuevoChat();
		const lectura = (isError: boolean, toolName = "read") => ({ id: "r", role: "toolResult", toolCallId: "t", toolName, content: [{ type: "text", text: "x" }], isError, timestamp: 1 }) as never;
		chatStore.saveMessages(id, [lectura(true), lectura(false, "research")]);
		assert.equal(estadoDeDivulgacionDelChat(id).datosPrivados, false, "ni el error ni otra herramienta");
		chatStore.saveMessages(id, [lectura(true), lectura(false, "grep")]);
		assert.deepEqual(estadoDeDivulgacionDelChat(id), { datosPrivados: true, investigacionConcedida: false });
		assert.equal(marcado(id), true, "queda marcada");
	});
});

describe("research se niega en una conversacion con datos privados sin permiso", () => {
	const pregunta = { question: "Que dice la norma X?", context: "leccion" };

	it("sin marca: se despacha como siempre", async () => {
		const id = nuevoChat();
		const jobs = almacenDeJobs();
		assert.match(await llamar(jobTools({ chatId: id, jobStore: jobs.jobStore, spawn: jobs.spawn }).research!, pregunta), /Dispatched \(job job_1\)/);
		assert.equal(jobs.creados.length, 1);
		assert.deepEqual(jobs.spawned, ["job_1"]);
	});

	it("marcada y sin permiso: error de herramienta, ningun job creado ni lanzado", async () => {
		const id = nuevoChat();
		chatStore.markPrivateData(id);
		const jobs = almacenDeJobs();
		await assert.rejects(jobTools({ chatId: id, jobStore: jobs.jobStore, spawn: jobs.spawn }).research!.execute!("r1", pregunta), (error: Error) => {
			assert.equal(error.message, INVESTIGACION_BLOQUEADA);
			assert.match(error.message, /private files/);
			assert.match(error.message, /learner has to allow/);
			return true;
		});
		assert.equal(jobs.creados.length, 0);
		assert.equal(jobs.spawned.length, 0);
	});

	it("con permiso se despacha; al quitarlo vuelve a bloquearse; los demas jobs no dependen de la marca", async () => {
		const id = nuevoChat();
		chatStore.markPrivateData(id);
		const jobs = almacenDeJobs();
		const tools = jobTools({ chatId: id, jobStore: jobs.jobStore, spawn: jobs.spawn });
		chatStore.setResearchDisclosure(id, new Date().toISOString());
		assert.match(await llamar(tools.research!, pregunta, "r1"), /Dispatched/);
		chatStore.setResearchDisclosure(id, null);
		await assert.rejects(tools.research!.execute!("r2", pregunta), /private files/);
		assert.match(await llamar(tools.demo!, { title: "t", brief: "b" }, "d1"), /Dispatched/);
		assert.deepEqual(jobs.creados.map((j) => j.kind), ["research", "demo"]);
	});

	it("la repeticion de una llamada ya despachada no se bloquea (el job ya existia)", async () => {
		const id = nuevoChat();
		const jobs = almacenDeJobs();
		const tools = jobTools({ chatId: id, jobStore: jobs.jobStore, spawn: jobs.spawn });
		await llamar(tools.research!, pregunta, "r1");
		chatStore.markPrivateData(id);
		assert.match(await llamar(tools.research!, pregunta, "r1"), /Dispatched \(job job_1\)/);
		assert.equal(jobs.creados.length, 1);
	});

	for (const [nombre, construir] of [
		["profesor", (c: ReturnType<typeof contexto>["ctx"]) => createTeacherTools(c)],
		["sondeo", (c: ReturnType<typeof contexto>["ctx"]) => createProberTools(c)],
		["practica", (c: ReturnType<typeof contexto>["ctx"]) => practiceTools({ ...c, jobs: { chatId: c.chatId, jobStore: c.jobStore, spawn: c.spawn } } as never)],
	] as const) {
		it(`${nombre}: leer un archivo y luego investigar se rechaza; con permiso se despacha`, async () => {
			const id = nuevoChat();
			const { jobs, ctx } = contexto(id);
			const tools = construir(ctx);
			assert.ok(tools.research, "el registro lleva research");
			await llamar(tools.read!, { path: path.join(study, "apuntes.md") });
			await assert.rejects(tools.research!.execute!("r1", pregunta), /private files/);
			assert.equal(jobs.creados.length, 0);
			chatStore.setResearchDisclosure(id, new Date().toISOString());
			assert.match(await llamar(tools.research!, pregunta, "r2"), /Dispatched/);
			assert.deepEqual(jobs.creados.map((j) => j.kind), ["research"]);
		});
	}

	it("la descripcion de research dice, sin doctrina, que hace falta el permiso del alumno", () => {
		const descripcion = jobTools({ chatId: "c", jobStore: almacenDeJobs().jobStore, spawn: () => {} }).research!.description;
		assert.match(descripcion, /learner's files were read, research needs the learner's permission/);
		assert.match(descripcion, /ask the learner to allow it/);
	});

	it("sin composicion instalada research se rechaza (falla cerrado) y no crea ningun job", async () => {
		const guardado = (globalThis as Record<symbol, unknown>)[Symbol.for("learnharness.divulgacion.proveedor")];
		delete (globalThis as Record<symbol, unknown>)[Symbol.for("learnharness.divulgacion.proveedor")];
		try {
			assert.deepEqual(estadoDeDivulgacion("c"), { datosPrivados: true, investigacionConcedida: false });
			const jobs = almacenDeJobs();
			await assert.rejects(jobTools({ chatId: "c", jobStore: jobs.jobStore, spawn: jobs.spawn }).research!.execute!("r1", { question: "q" }), /private files/);
			assert.equal(jobs.creados.length, 0);
		} finally {
			(globalThis as Record<symbol, unknown>)[Symbol.for("learnharness.divulgacion.proveedor")] = guardado;
		}
	});

	it("si el estado no se puede leer falla cerrado", () => {
		setEstadoDeDivulgacion({ leer: () => { throw new Error("registro ilegible"); }, marcar: () => {} });
		try { assert.deepEqual(estadoDeDivulgacion("c"), { datosPrivados: true, investigacionConcedida: false }); }
		finally { setEstadoDeDivulgacion({ leer: estadoDeDivulgacionDelChat, marcar: (id) => chatStore.markPrivateData(id) }); }
	});
});

const peticion = (metodo: string, cuerpo?: unknown) => new Request("http://127.0.0.1/api/x", { method: metodo, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo), headers: { "Content-Type": "application/json" } }) });
const ctxRuta = (id: string) => ({ params: Promise.resolve({ id }) });

describe("ruta /api/chats/[id]/divulgacion (escritorio)", () => {
	it("GET informa de la marca, el permiso y si hay gesto nativo; sin cache; chat desconocido 404", async () => {
		const id = nuevoChat();
		let respuesta = await estado(peticion("GET"), ctxRuta(id));
		assert.equal(respuesta.headers.get("Cache-Control"), "no-store");
		assert.deepEqual(await respuesta.json(), { datosPrivados: false, gestoNativo: true });
		chatStore.markPrivateData(id);
		assert.deepEqual(await (await estado(peticion("GET"), ctxRuta(id))).json(), { datosPrivados: true, gestoNativo: true });
		assert.equal((await estado(peticion("GET"), ctxRuta("chat_no_existe"))).status, 404);
		assert.equal((await estado(peticion("GET"), ctxRuta("../x"))).status, 404);
		respuesta = await conceder(peticion("POST", { token: ficha("research-disclosure", { chatId: id }) }), ctxRuta(id));
		const cuerpo = await respuesta.json();
		assert.equal(cuerpo.datosPrivados, true);
		assert.ok(!Number.isNaN(Date.parse(cuerpo.concedida)));
	});

	it("una ficha valida del chat de la ruta concede; la ficha no se reutiliza", async () => {
		const id = nuevoChat();
		const token = ficha("research-disclosure", { chatId: id });
		const buena = await conceder(peticion("POST", { token }), ctxRuta(id));
		assert.equal(buena.status, 200);
		assert.ok(chatStore.researchDisclosure(id).granted);
		chatStore.setResearchDisclosure(id, null);
		const reutilizada = await conceder(peticion("POST", { token }), ctxRuta(id));
		assert.equal(reutilizada.status, 403);
		assert.equal((await reutilizada.json()).code, "reutilizada");
		assert.equal(chatStore.researchDisclosure(id).granted, undefined);
	});

	it("tipo equivocado, chat que no coincide, caducada, sin ficha o mal formada: 4xx y no concede", async () => {
		const id = nuevoChat();
		const otro = nuevoChat();
		const casos: Array<[string, unknown, number, string?]> = [
			["tipo", { token: ficha("chat-path", { path: path.join(study, "apuntes.md") }) }, 403, "tipo"],
			["unrestrict", { token: ficha("unrestrict") }, 403, "tipo"],
			["otro chat", { token: ficha("research-disclosure", { chatId: otro }) }, 403],
			["sin cuerpo util", {}, 400],
			["ficha vacia", { token: "" }, 400],
			["ficha no texto", { token: 7 }, 400],
			["ficha inventada", { token: "abc.def" }, 403, "invalida"],
			["firmada con otro secreto", { token: emitirConcesion("c".repeat(64), { kind: "research-disclosure", chatId: id }) }, 403, "invalida"],
		];
		for (const [nombre, cuerpo, status, code] of casos) {
			const respuesta = await conceder(peticion("POST", cuerpo), ctxRuta(id));
			assert.equal(respuesta.status, status, nombre);
			if (code) assert.equal((await respuesta.json()).code, code, nombre);
		}
		assert.equal(chatStore.researchDisclosure(id).granted, undefined);
		assert.equal(chatStore.researchDisclosure(otro).granted, undefined);

		const vieja = ficha("research-disclosure", { chatId: id });
		const ahora = Date.now();
		mock.method(Date, "now", () => ahora + 6 * 60 * 1000);
		const caducada = await conceder(peticion("POST", { token: vieja }), ctxRuta(id));
		assert.equal(caducada.status, 403);
		assert.equal((await caducada.json()).code, "caducada");
		assert.equal(chatStore.researchDisclosure(id).granted, undefined);
	});

	it("una ficha de OTRA conversacion no vale en esta aunque sea valida (y no concede en ninguna)", async () => {
		const id = nuevoChat();
		const otro = nuevoChat();
		const respuesta = await conceder(peticion("POST", { token: ficha("research-disclosure", { chatId: otro }) }), ctxRuta(id));
		assert.equal(respuesta.status, 403);
		assert.equal(chatStore.researchDisclosure(otro).granted, undefined);
	});

	it("chat desconocido: 404 y la ficha no se quema", async () => {
		const token = ficha("research-disclosure", { chatId: "chat_no_existe" });
		assert.equal((await conceder(peticion("POST", { token }), ctxRuta("chat_no_existe"))).status, 404);
	});

	it("DELETE quita el permiso sin ficha, conserva la marca y research vuelve a bloquearse", async () => {
		const id = nuevoChat();
		chatStore.markPrivateData(id);
		await conceder(peticion("POST", { token: ficha("research-disclosure", { chatId: id }) }), ctxRuta(id));
		assert.equal(estadoDeDivulgacionDelChat(id).investigacionConcedida, true);
		const respuesta = await revocar(peticion("DELETE"), ctxRuta(id));
		assert.equal(respuesta.status, 200);
		assert.deepEqual(await respuesta.json(), { datosPrivados: true, gestoNativo: true });
		assert.deepEqual(estadoDeDivulgacionDelChat(id), { datosPrivados: true, investigacionConcedida: false });
		assert.equal((await revocar(peticion("DELETE"), ctxRuta("chat_no_existe"))).status, 404);
	});
});

describe("ruta /api/chats/[id]/divulgacion (modo navegador)", () => {
	it("sin secreto de escritorio el permiso se concede con un POST sin ficha (modelo de confianza del modo navegador)", async () => {
		navegador();
		const id = nuevoChat();
		chatStore.markPrivateData(id);
		assert.deepEqual(await (await estado(peticion("GET"), ctxRuta(id))).json(), { datosPrivados: true, gestoNativo: false });
		const respuesta = await conceder(peticion("POST"), ctxRuta(id));
		assert.equal(respuesta.status, 200);
		assert.ok((await respuesta.json()).concedida);
		assert.equal(estadoDeDivulgacionDelChat(id).investigacionConcedida, true);
		assert.equal((await revocar(peticion("DELETE"), ctxRuta(id))).status, 200);
		assert.equal(estadoDeDivulgacionDelChat(id).investigacionConcedida, false);
		// Con un cuerpo cualquiera tambien: no hay ficha que comprobar.
		assert.equal((await conceder(peticion("POST", { token: "x" }), ctxRuta(id))).status, 200);
	});

	it("en modo navegador research sigue bloqueado hasta ese POST", async () => {
		navegador();
		const id = nuevoChat();
		chatStore.markPrivateData(id);
		const jobs = almacenDeJobs();
		const research = jobTools({ chatId: id, jobStore: jobs.jobStore, spawn: jobs.spawn }).research!;
		await assert.rejects(research.execute!("r1", { question: "q" }), /private files/);
		await conceder(peticion("POST"), ctxRuta(id));
		assert.match(await llamar(research, { question: "q" }, "r2"), /Dispatched/);
	});

	it("servidor de escritorio sin secreto (servidor externo de desarrollo): no disponible", async () => {
		delete process.env.LH_DESKTOP_API_SECRET;
		process.env.LH_DESKTOP_SERVER = "1";
		const id = nuevoChat();
		assert.equal((await conceder(peticion("POST"), ctxRuta(id))).status, 404);
		assert.equal(chatStore.researchDisclosure(id).granted, undefined);
	});
});
