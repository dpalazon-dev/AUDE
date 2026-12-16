import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, describe, it } from "node:test";
import { createCanvas } from "@napi-rs/canvas";
import { createFauxCore, fauxAssistantMessage, fauxText, fauxToolCall, type FauxResponseStep } from "@earendil-works/pi-ai";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { ChatStore, JobStore } from "../src/core/ports.ts";
import type { PiEngine } from "../src/agent/models.ts";

// Concesiones por conversacion (H1/H3): politica por defecto, concesiones de archivo y carpeta, contexto del chat
// en cada registro de herramientas y en el job del pdf. Todo sobre rutas sinteticas bajo un HOME temporal.
const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "lh-concesiones-chat-")));
const home = path.join(root, "home");
const data = path.join(root, "data");
const auth = path.join(root, "private", "keys.json");
const study = path.join(home, "Study");
const extra = path.join(home, "Extra", "dir");
const extraSibling = path.join(home, "Extra", "dir-otro");
const solo = path.join(home, "Solo");
const prior = Object.fromEntries(["HOME", "USERPROFILE", "LH_AUTH_FILE", "LH_DATA_DIR"].map((key) => [key, process.env[key]]));
Object.assign(process.env, { HOME: home, USERPROFILE: home, LH_AUTH_FILE: auth, LH_DATA_DIR: data });
async function write(file: string, content: string | Buffer): Promise<void> { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, content); }
const png = createCanvas(3, 3).toBuffer("image/png");
const pdfFixture = path.join(import.meta.dirname, "fixtures", "sample-3page.pdf");
await write(auth, "{}\n");
await write(path.join(study, "global.md"), "GLOBAL\n");
await write(path.join(solo, "uno.md"), "UNO\n");
await write(path.join(solo, "hermano.md"), "HERMANO\n");
await write(path.join(solo, "foto.png"), png);
await fs.copyFile(pdfFixture, path.join(solo, "apuntes.pdf"));
await write(path.join(extra, "a.md"), "EXTRA-A\n");
await write(path.join(extra, "deep", "b.md"), "EXTRA-B\n");
await write(path.join(extra, ".env"), "SECRETO=1\n");
await write(path.join(extraSibling, "c.md"), "EXTRA-C\n");
await write(path.join(home, "Other", "o.md"), "OTHER\n");
const junction = (target: string, alias: string) => fs.symlink(target, alias, process.platform === "win32" ? "junction" : "dir");

const { resolveSourcePath, sourceSearchRoots } = await import("../src/agent/tools/fs-shared.ts");
const { guardSourcePath, resolvePolicy, setConversationGrants, setFileAccessPolicy, fileAccessPolicy: agentPolicy } = await import("../src/agent/tools/file-access.ts");
const { chatDeLaLlamada, conConcesionesDelChat, enChat } = await import("../src/agent/tools/concesiones-chat.ts");
const { fileAccessPolicy: serverPolicy, conversationFileGrants } = await import("../src/server/file-access.ts");
const { chatStore } = await import("../src/store/chats.ts");
const { readTool, createReadTool } = await import("../src/agent/tools/read.ts");
const { createChatTools, createProberTools, createTeacherTools } = await import("../src/agent/tools.ts");
const { practiceTools } = await import("../src/agent/tools/practice.ts");
const { createTeacherAgent, createProberAgent, createPracticeAgent } = await import("../src/agent/teacher-agent.ts");
const { runPdfReaderAgent } = await import("../src/agent/subagents/pdf-reader.ts");
const { createJobRunner, pdfModelOverride } = await import("../src/agent/subagents/runner.ts");
const { jobStore } = await import("../src/store/jobs.ts");
const { SETTINGS_FILE, PATHS } = await import("../config.ts");

after(async () => {
	setFileAccessPolicy(() => ({ restricted: false, folders: [] }));
	setConversationGrants(() => []);
	for (const [key, value] of Object.entries(prior)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
	await fs.rm(root, { recursive: true, force: true });
});

const denied = /Access denied/;
async function text(tool: AgentTool<any>, args: unknown): Promise<string> {
	const result = await tool.execute!("synthetic", args);
	return (result.content[0] as { text: string }).text;
}
const now = () => new Date().toISOString();
const chatA = chatStore.createChat("A").id;
const chatB = chatStore.createChat("B").id;

describe("politica por defecto: denegar", () => {
	// Va primero: aun no se ha instalado ningun proveedor de politica.
	it("sin proveedor configurado el agente no lee nada", () => {
		assert.deepEqual(agentPolicy(), { restricted: true, folders: [] });
		assert.throws(() => resolveSourcePath(path.join(study, "global.md")), denied);
	});

	it("con el proveedor del servidor y sin ajustes: restringido y sin carpetas", async () => {
		setFileAccessPolicy(serverPolicy);
		await fs.rm(SETTINGS_FILE, { force: true });
		assert.deepEqual(serverPolicy(), { restricted: true, folders: [] });
		assert.throws(() => resolveSourcePath(path.join(study, "global.md")), denied);
		await fs.mkdir(path.dirname(SETTINGS_FILE), { recursive: true });
		await fs.writeFile(SETTINGS_FILE, JSON.stringify({ version: 1, agent: { tools: { pdf: false } } }));
		assert.equal(serverPolicy().restricted, true);
		assert.throws(() => resolveSourcePath(path.join(study, "global.md")), denied);
	});

	it("un restricted:false explicito guardado se conserva (decision previa del usuario)", async () => {
		await fs.writeFile(SETTINGS_FILE, JSON.stringify({ version: 1, agent: { fileAccess: { restricted: false, folders: [] } } }));
		assert.equal(serverPolicy().restricted, false);
		assert.equal(resolveSourcePath(path.join(home, "Other", "o.md")), path.join(home, "Other", "o.md"));
		await fs.rm(SETTINGS_FILE, { force: true });
	});
});

describe("concesiones de la conversacion en el registro del chat", () => {
	it("anade sin duplicar, quita, y descarta entradas ilegibles sin ampliar nada", async () => {
		const id = chatStore.createChat("grants").id;
		assert.deepEqual(chatStore.listFileGrants(id), []);
		const uno = path.join(solo, "uno.md");
		chatStore.addFileGrant(id, { ruta: uno, tipo: "archivo", concedida: now() });
		chatStore.addFileGrant(id, { ruta: uno, tipo: "archivo", concedida: now() });
		assert.equal(chatStore.listFileGrants(id).length, 1, "misma ruta, misma concesion");
		chatStore.addFileGrant(id, { ruta: extra, tipo: "carpeta", concedida: now() });
		assert.deepEqual(chatStore.listFileGrants(id).map((g) => g.tipo), ["archivo", "carpeta"]);
		assert.equal(chatStore.getChat(id)?.messages.length, 0, "no toca el resto del registro");
		assert.deepEqual(conversationFileGrants(id), [{ ruta: uno, tipo: "archivo" }, { ruta: extra, tipo: "carpeta" }]);

		// Un registro con entradas manipuladas: solo sobreviven las bien formadas.
		const file = path.join(PATHS.chats, `${id}.json`);
		const record = JSON.parse(await fs.readFile(file, "utf8"));
		record.concesiones = [
			{ ruta: uno, tipo: "archivo", concedida: now() },
			{ ruta: "relativa/ruta", tipo: "archivo", concedida: now() },
			{ ruta: extra, tipo: "todo", concedida: now() },
			{ ruta: extra, tipo: "carpeta", concedida: "ayer" },
			{ ruta: 5, tipo: "archivo", concedida: now() },
			null,
			"cadena",
		];
		await fs.writeFile(file, JSON.stringify(record));
		assert.deepEqual(chatStore.listFileGrants(id).map((g) => g.ruta), [uno]);

		assert.deepEqual(chatStore.removeFileGrant(id, uno), []);
		assert.equal(JSON.parse(await fs.readFile(file, "utf8")).concesiones, undefined, "sin concesiones, el campo desaparece");
	});

	it("los registros antiguos cargan sin el campo, un chat desconocido no tiene concesiones y una rama no hereda", () => {
		const id = chatStore.createChat("viejo").id;
		assert.equal(chatStore.getChat(id)?.concesiones, undefined);
		assert.deepEqual(chatStore.listFileGrants(id), []);
		assert.deepEqual(chatStore.listFileGrants("chat_no_existe"), []);
		assert.throws(() => chatStore.addFileGrant("chat_no_existe", { ruta: solo, tipo: "carpeta", concedida: now() }), /not found/);
		chatStore.addFileGrant(id, { ruta: solo, tipo: "carpeta", concedida: now() });
		const rama = chatStore.forkChat(id, [], "m1");
		assert.deepEqual(chatStore.listFileGrants(rama.id), [], "la concesion es de UNA conversacion");
		assert.ok(!("concesiones" in chatStore.listChats().find((c) => c.id === id)!), "el resumen de la lista no lleva rutas");
	});
});

describe("politica efectiva: carpetas globales + concesiones de ESA conversacion", () => {
	const uno = path.join(solo, "uno.md");
	before(() => {
		setFileAccessPolicy(() => ({ restricted: true, folders: [study] }));
		setConversationGrants(conversationFileGrants);
		chatStore.addFileGrant(chatA, { ruta: uno, tipo: "archivo", concedida: now() });
		chatStore.addFileGrant(chatA, { ruta: extra, tipo: "carpeta", concedida: now() });
	});

	it("un archivo concedido permite exactamente ese archivo en ese chat", () => {
		assert.equal(enChat(chatA, () => resolveSourcePath(uno)), uno);
		assert.throws(() => enChat(chatA, () => resolveSourcePath(path.join(solo, "hermano.md"))), denied, "no los hermanos");
		assert.throws(() => enChat(chatA, () => resolveSourcePath(solo)), denied, "ni la carpeta que lo contiene");
	});

	it("no vale en otro chat ni fuera de cualquier chat, y las carpetas globales siguen valiendo en todos", () => {
		assert.throws(() => enChat(chatB, () => resolveSourcePath(uno)), denied);
		assert.throws(() => resolveSourcePath(uno), denied);
		assert.equal(chatDeLaLlamada(), undefined);
		for (const chat of [chatA, chatB]) assert.equal(enChat(chat, () => resolveSourcePath(path.join(study, "global.md"))), path.join(study, "global.md"));
		assert.equal(resolveSourcePath(path.join(study, "global.md")), path.join(study, "global.md"));
	});

	it("una carpeta concedida cubre su subarbol, no sus vecinas de nombre parecido ni su padre", () => {
		assert.equal(enChat(chatA, () => resolveSourcePath(path.join(extra, "a.md"))), path.join(extra, "a.md"));
		assert.equal(enChat(chatA, () => resolveSourcePath(path.join(extra, "deep", "b.md"))), path.join(extra, "deep", "b.md"));
		assert.throws(() => enChat(chatA, () => resolveSourcePath(path.join(extraSibling, "c.md"))), denied);
		assert.throws(() => enChat(chatA, () => resolveSourcePath(path.dirname(extra))), denied);
		assert.throws(() => enChat(chatB, () => resolveSourcePath(path.join(extra, "a.md"))), denied);
	});

	it("la lista de denegacion gana dentro de una carpeta concedida", () => {
		assert.throws(() => enChat(chatA, () => resolveSourcePath(path.join(extra, ".env"))), /protected location/);
	});

	it("la politica de la llamada suma las concesiones; sin chat solo las globales", () => {
		const dentro = enChat(chatA, () => resolvePolicy());
		assert.deepEqual([...dentro.folders].sort(), [extra, study].sort());
		assert.deepEqual(dentro.files, [uno]);
		const fuera = resolvePolicy();
		assert.deepEqual(fuera.folders, [study]);
		assert.deepEqual(fuera.files, []);
		assert.deepEqual(enChat(chatB, () => resolvePolicy().folders), [study]);
		assert.deepEqual(enChat(chatA, () => sourceSearchRoots(undefined).roots.sort()), [extra, study].sort(), "ls sin ruta lista tambien las carpetas del chat");
	});

	it("un fallo al leer las concesiones falla cerrado (solo la politica global)", () => {
		setConversationGrants(() => { throw new Error("registro ilegible"); });
		try { assert.throws(() => enChat(chatA, () => resolveSourcePath(uno)), denied); }
		finally { setConversationGrants(conversationFileGrants); }
	});

	it("un alias de la ruta concedida no la amplia ni la estrecha: se compara el realpath actual", async () => {
		const alias = path.join(root, "alias-solo");
		await junction(solo, alias);
		assert.equal(enChat(chatA, () => resolveSourcePath(path.join(alias, "uno.md"))), uno, "mismo realpath: permitido");
		assert.throws(() => enChat(chatA, () => resolveSourcePath(path.join(alias, "hermano.md"))), denied);
		await fs.rm(alias, { recursive: true, force: true });
	});

	it("sustituir una carpeta concedida por un enlace a otro sitio deja la concesion sin efecto", async () => {
		const id = chatStore.createChat("sustitucion").id;
		const carpeta = path.join(home, "Sustituida");
		await write(path.join(carpeta, "orig.md"), "ORIGINAL\n");
		chatStore.addFileGrant(id, { ruta: carpeta, tipo: "carpeta", concedida: now() });
		assert.equal(enChat(id, () => resolveSourcePath(path.join(carpeta, "orig.md"))), path.join(carpeta, "orig.md"));
		// Cambio de manos: la carpeta se aparta y en su sitio queda una union hacia Other.
		await fs.rename(carpeta, `${carpeta}.bak`);
		await junction(path.join(home, "Other"), carpeta);
		try {
			assert.throws(() => enChat(id, () => resolveSourcePath(path.join(carpeta, "o.md"))), denied, "el destino nuevo no se adopta");
			assert.ok(enChat(id, () => resolvePolicy().unavailable.some((line) => line.includes("Sustituida"))));
		} finally {
			await fs.rm(carpeta, { recursive: true, force: true });
			await fs.rename(`${carpeta}.bak`, carpeta);
		}
	});

	it("guardSourcePath compara el realpath con la politica resuelta", () => {
		const politica = { restricted: true, folders: [], files: [uno], unavailable: [] };
		assert.equal(guardSourcePath(uno, politica), uno);
		assert.throws(() => guardSourcePath(path.join(solo, "hermano.md"), politica), denied);
	});
});

describe("el contexto del chat se fija al construir cada registro", () => {
	const uno = path.join(solo, "uno.md");
	const chatStoreFake = (id: string) => ({ chatId: id, chatStore: { getChat: () => null, saveImageSnapshot: () => {} } as unknown as ChatStore, jobStore: {} as JobStore, spawn: () => {}, deliver: () => {} });
	const builders: Array<[string, (id: string) => Record<string, AgentTool<any>>]> = [
		["chat", (id) => createChatTools(chatStoreFake(id))],
		["prober", (id) => createProberTools(chatStoreFake(id))],
		["teacher", (id) => createTeacherTools(chatStoreFake(id))],
		["practice", (id) => practiceTools(chatStoreFake(id))],
	];

	for (const [name, build] of builders) {
		it(`${name}: read, ls, find y grep leen lo concedido a SU chat y nada mas`, async () => {
			const propias = build(chatA);
			const ajenas = build(chatB);
			assert.match(await text(propias.read!, { path: uno }), /UNO/);
			assert.match(await text(propias.ls!, { path: extra }), /a\.md/);
			assert.match(await text(propias.find!, { path: extra, pattern: "*.md" }), /b\.md/);
			assert.match(await text(propias.grep!, { path: extra, pattern: "EXTRA-B" }), /EXTRA-B/);
			for (const [tool, args] of [["read", { path: uno }], ["ls", { path: extra }], ["find", { path: extra, pattern: "*.md" }], ["grep", { path: extra, pattern: "EXTRA" }]] as const) {
				await assert.rejects(ajenas[tool]!.execute!("s", args), denied, `${name}.${tool} en otro chat`);
			}
			assert.equal(chatDeLaLlamada(), undefined, "el contexto no se filtra fuera de la llamada");
		});
	}

	it("la herramienta envuelta fija el contexto aunque se invoque desde fuera del bucle del agente (puente de Claude Code)", async () => {
		const tools = createTeacherTools(chatStoreFake(chatA));
		const resultado = await new Promise<string>((resolve, reject) => {
			setImmediate(() => { text(tools.read!, { path: uno }).then(resolve, reject); });
		});
		assert.match(resultado, /UNO/);
		// Y solo las herramientas de ficheros se envuelven.
		const crudo = { read: readTool, otra: { ...readTool, name: "otra" } } as Record<string, AgentTool<any>>;
		const envuelto = conConcesionesDelChat(crudo, chatA);
		assert.notEqual(envuelto.read!.execute, readTool.execute);
		assert.equal(envuelto.otra!.execute, crudo.otra!.execute);
	});

	it("la lectura enlazada al modelo del agente conserva la conversacion", async () => {
		const faux = createFauxCore({ tokenSize: { min: 64, max: 64 } });
		const engine: PiEngine = { model: faux.getModel(), streamFn: faux.streamSimple };
		for (const [id, permitido] of [[chatA, true], [chatB, false]] as const) {
			const agentes = [
				createTeacherAgent(chatStoreFake(id), { engine, chatId: id }),
				createProberAgent(chatStoreFake(id), { engine, chatId: id }),
				createPracticeAgent(chatStoreFake(id), { engine, chatId: id }),
			];
			for (const agent of agentes) {
				const read = agent.state.tools.find((tool) => tool.name === "read")!;
				assert.notEqual(read.execute, readTool.execute, "se sustituyo por la lectura del modelo");
				if (permitido) assert.match((await read.execute("s", { path: uno }) as { content: Array<{ text: string }> }).content[0]!.text, /UNO/);
				else await assert.rejects(read.execute("s", { path: uno }), denied);
			}
		}
		// Fuera de un registro, la lectura sin contexto sigue fallando.
		await assert.rejects(createReadTool(faux.getModel()).execute!("s", { path: uno }), denied);
	});

	it("show_image del registro del profesor muestra un archivo concedido a su chat y no el de otro", async () => {
		const foto = path.join(solo, "foto.png");
		chatStore.addFileGrant(chatA, { ruta: foto, tipo: "archivo", concedida: now() });
		const propias = createTeacherTools(chatStoreFake(chatA));
		const ajenas = createTeacherTools(chatStoreFake(chatB));
		assert.match(await text(propias.show_image!, { path: foto }), /Shown to the learner/);
		await assert.rejects(ajenas.show_image!.execute!("s", { path: foto }), denied);
	});

	it("pdf y visual validan la ruta al despachar con la politica de su chat", async () => {
		const apuntes = path.join(solo, "apuntes.pdf");
		const foto = path.join(solo, "foto.png");
		chatStore.addFileGrant(chatA, { ruta: apuntes, tipo: "archivo", concedida: now() });
		const creados: string[] = [];
		const jobs = {
			findJobByToolCallId: () => undefined,
			createJob: (spec: { kind: string }) => { creados.push(spec.kind); return { id: `job_${creados.length}` }; },
		} as unknown as JobStore;
		const contexto = (id: string) => ({ ...chatStoreFake(id), jobStore: jobs });
		const propias = createTeacherTools(contexto(chatA));
		const ajenas = createTeacherTools(contexto(chatB));
		assert.match(await text(propias.pdf!, { path: apuntes, question: "q" }), /Dispatched/);
		assert.match(await text(propias.visual!, { brief: "marca", image: foto }), /Dispatched/);
		await assert.rejects(ajenas.pdf!.execute!("s2", { path: apuntes, question: "q" }), denied);
		await assert.rejects(ajenas.visual!.execute!("s3", { brief: "marca", image: foto }), denied);
		assert.deepEqual(creados, ["pdf", "visual"], "el rechazo no crea ningun job");
	});
});

describe("el lector de pdf en segundo plano usa la conversacion del job", () => {
	const apuntes = path.join(solo, "apuntes.pdf");
	function engine(steps: FauxResponseStep[]): PiEngine {
		const faux = createFauxCore({ tokenSize: { min: 64, max: 64 } });
		faux.setResponses(steps);
		return { model: faux.getModel(), streamFn: faux.streamSimple };
	}
	const brief = () => engine([
		fauxAssistantMessage([fauxToolCall("pdf_extract", { pages: "1" }, { id: "e1" })], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxText("Resumen de la pagina 1 (p. 1).")]),
	]);
	const headless = {} as never;

	it("lee el pdf concedido a su chat y rechaza el de otro chat o sin chat, antes de llamar al modelo", async () => {
		chatStore.addFileGrant(chatA, { ruta: apuntes, tipo: "archivo", concedida: now() });
		const bien = await runPdfReaderAgent({ path: apuntes, question: "q" }, { engine: brief(), headless, chatId: chatA });
		assert.match(bien.brief, /Resumen/);
		assert.deepEqual(bien.pagesRead, [1]);
		for (const chatId of [chatB, undefined]) {
			let llamadas = 0;
			const motor = engine([]);
			motor.streamFn = () => { llamadas++; throw new Error("no debe llamarse al modelo"); };
			const mal = await runPdfReaderAgent({ path: apuntes, question: "q" }, { engine: motor, headless, chatId });
			assert.match(mal.brief, /^PDF failed: Access denied/);
			assert.equal(llamadas, 0);
		}
	});

	it("runJob (la misma entrada que la recuperacion tras reiniciar) lleva el chatId del job", async () => {
		const ok = chatStore.createChat("job con concesion").id;
		const sin = chatStore.createChat("job sin concesion").id;
		chatStore.addFileGrant(ok, { ruta: apuntes, tipo: "archivo", concedida: now() });
		const runner = createJobRunner({ chatStore, jobStore, deliver: async () => {} });
		const resultados: Record<string, { status: string; error?: string }> = {};
		for (const [etiqueta, chatId] of [["ok", ok], ["sin", sin]] as const) {
			const job = jobStore.createJob({ kind: "pdf", chatId, toolCallId: `call-${etiqueta}`, input: { path: apuntes, question: "q" } });
			pdfModelOverride.current = brief();
			try { await runner.runJob(job.id); } finally { pdfModelOverride.current = undefined; }
			resultados[etiqueta] = jobStore.getJob(job.id)!;
		}
		assert.equal(resultados.ok!.status, "done");
		assert.equal(resultados.sin!.status, "error");
		assert.match(resultados.sin!.error ?? "", /Access denied/);
	});
});
