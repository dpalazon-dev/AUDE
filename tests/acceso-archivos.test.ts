import assert from "node:assert/strict";
import fsDefault from "node:fs";
import * as fs from "node:fs/promises";
import { syncBuiltinESMExports, createRequire } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { after, afterEach, beforeEach, describe, it, mock } from "node:test";

// H1/H3: lo que AMPLIA el acceso a ficheros exige una ficha de un gesto nativo; lo que lo estrecha no. Rutas HTTP
// de concesion, escritura generica de Ajustes y modo navegador, sobre rutas sinteticas bajo un HOME temporal.
const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "lh-acceso-archivos-")));
const home = path.join(root, "home");
const data = path.join(root, "data");
const prior = Object.fromEntries(["HOME", "USERPROFILE", "LH_AUTH_FILE", "LH_DATA_DIR", "LH_DESKTOP_SERVER", "LH_DESKTOP_API_SECRET"].map((key) => [key, process.env[key]]));
Object.assign(process.env, { HOME: home, USERPROFILE: home, LH_AUTH_FILE: path.join(root, "private", "keys.json"), LH_DATA_DIR: data });
const study = path.join(home, "Study");
const otra = path.join(home, "Otra");
const apuntes = path.join(home, "Docs", "apuntes.md");
for (const [file, text] of [[path.join(study, "n.md"), "n"], [path.join(otra, "o.md"), "o"], [apuntes, "apuntes"], [path.join(home, ".ssh", "id_demo"), "k"]] as const) {
	await fs.mkdir(path.dirname(file), { recursive: true });
	await fs.writeFile(file, text);
}

const require = createRequire(import.meta.url);
const { emitirConcesion } = require("../electron/concesiones.cjs") as { emitirConcesion(secreto: string, datos: Record<string, unknown>): string };
const { SETTINGS_FILE } = await import("../config.ts");
const { chatStore } = await import("../src/store/chats.ts");
const { readFileAccessSettings } = await import("../src/store/settings.ts");
const { GET: listarChat, POST: concederChat, DELETE: revocarChat } = await import("../app/api/chats/[id]/concesiones/route.ts");
const { GET: estado } = await import("../app/api/acceso-archivos/route.ts");
const { POST: anadirCarpeta, DELETE: quitarCarpeta } = await import("../app/api/acceso-archivos/carpetas/route.ts");
const { POST: amplio } = await import("../app/api/acceso-archivos/amplio/route.ts");
const { POST: restringir } = await import("../app/api/acceso-archivos/restringir/route.ts");
const { PUT: putSeccion } = await import("../app/api/settings/[section]/route.ts");
const { GET: getAjustes } = await import("../app/api/settings/route.ts");

const secreto = "e".repeat(64);
const escritorio = () => { process.env.LH_DESKTOP_SERVER = "1"; process.env.LH_DESKTOP_API_SECRET = secreto; };
const navegador = () => { delete process.env.LH_DESKTOP_SERVER; delete process.env.LH_DESKTOP_API_SECRET; };
const ficha = (kind: string, ruta?: string) => emitirConcesion(secreto, { kind, ...(ruta ? { path: ruta } : {}) });

const peticion = (metodo: string, cuerpo?: unknown) => new Request("http://127.0.0.1/api/x", { method: metodo, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo), headers: { "Content-Type": "application/json" } }) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const nuevoChat = () => chatStore.createChat("c").id;
const enAjustes = async (valor: unknown) => { await fs.mkdir(path.dirname(SETTINGS_FILE), { recursive: true }); await fs.writeFile(SETTINGS_FILE, JSON.stringify(valor)); };
const ajustesEnDisco = () => fsDefault.existsSync(SETTINGS_FILE) ? fsDefault.readFileSync(SETTINGS_FILE, "utf8") : "";
const putAgent = (agent: unknown) => putSeccion(peticion("PUT", agent), { params: Promise.resolve({ section: "agent" }) });

beforeEach(async () => { escritorio(); await fs.rm(SETTINGS_FILE, { force: true }); });
afterEach(() => { mock.restoreAll(); syncBuiltinESMExports(); });
after(async () => {
	for (const [key, value] of Object.entries(prior)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
	await fs.rm(root, { recursive: true, force: true });
});

describe("concesiones de un chat: POST exige ficha", () => {
	it("una ficha chat-path valida adjunta el realpath con su tipo; GET lo lista y la respuesta no se cachea", async () => {
		const id = nuevoChat();
		const respuesta = await concederChat(peticion("POST", { tokens: [ficha("chat-path", apuntes), ficha("chat-path", study)] }), ctx(id));
		assert.equal(respuesta.status, 200);
		assert.equal(respuesta.headers.get("Cache-Control"), "no-store");
		const { concesiones } = await respuesta.json();
		assert.deepEqual(concesiones.map((c: { ruta: string; tipo: string }) => [c.ruta, c.tipo]), [[apuntes, "archivo"], [study, "carpeta"]]);
		assert.ok(!Number.isNaN(Date.parse(concesiones[0].concedida)));
		assert.deepEqual(chatStore.listFileGrants(id).map((c) => c.ruta), [apuntes, study]);
		assert.deepEqual((await (await listarChat(peticion("GET"), ctx(id))).json()).concesiones, concesiones);
	});

	it("sin ficha, con ficha invalida o con cuerpo mal formado: 4xx y no se guarda nada", async () => {
		const id = nuevoChat();
		for (const [cuerpo, estadoEsperado] of [
			[{}, 400], [{ tokens: [] }, 400], [{ tokens: "abc" }, 400], [{ tokens: [42] }, 400], [{ tokens: [""] }, 400],
			[{ tokens: Array.from({ length: 21 }, () => "x") }, 400],
			[{ tokens: ["no.es.una.ficha"] }, 403], [{ tokens: [`${ficha("chat-path", apuntes)}x`] }, 403],
			[{ ruta: apuntes }, 400], // la ruta como texto NO concede nada
		] as const) {
			const respuesta = await concederChat(peticion("POST", cuerpo), ctx(id));
			assert.equal(respuesta.status, estadoEsperado, JSON.stringify(cuerpo).slice(0, 60));
		}
		assert.equal((await concederChat(new Request("http://127.0.0.1/api/x", { method: "POST", body: "no json" }), ctx(id))).status, 400);
		assert.deepEqual(chatStore.listFileGrants(id), []);
	});

	it("una ficha de otro tipo o ya canjeada no vale, tampoco en otro chat", async () => {
		const a = nuevoChat();
		const b = nuevoChat();
		assert.equal((await concederChat(peticion("POST", { tokens: [ficha("settings-folder", study)] }), ctx(a))).status, 403);
		assert.equal((await concederChat(peticion("POST", { tokens: [ficha("unrestrict")] }), ctx(a))).status, 403);
		const unica = ficha("chat-path", apuntes);
		assert.equal((await concederChat(peticion("POST", { tokens: [unica] }), ctx(a))).status, 200);
		const reutilizada = await concederChat(peticion("POST", { tokens: [unica] }), ctx(b));
		assert.equal(reutilizada.status, 403);
		assert.equal((await reutilizada.json()).code, "reutilizada");
		assert.deepEqual(chatStore.listFileGrants(b), []);
		assert.equal(chatStore.listFileGrants(a).length, 1);
	});

	it("una ficha caducada no vale", async () => {
		const id = nuevoChat();
		const vieja = ficha("chat-path", apuntes);
		const ahora = Date.now();
		mock.method(Date, "now", () => ahora + 31 * 60 * 1000);
		const respuesta = await concederChat(peticion("POST", { tokens: [vieja] }), ctx(id));
		assert.equal(respuesta.status, 403);
		assert.equal((await respuesta.json()).code, "caducada");
		assert.deepEqual(chatStore.listFileGrants(id), []);
	});

	it("todo o nada: una ruta invalida entre varias no deja guardar ninguna", async () => {
		const id = nuevoChat();
		const respuesta = await concederChat(peticion("POST", { tokens: [ficha("chat-path", apuntes), ficha("chat-path", path.join(home, "no-existe.md"))] }), ctx(id));
		assert.equal(respuesta.status, 400);
		assert.deepEqual(chatStore.listFileGrants(id), []);
	});

	it("una ruta protegida no se concede aunque la ficha sea valida", async () => {
		const id = nuevoChat();
		const respuesta = await concederChat(peticion("POST", { tokens: [ficha("chat-path", path.join(home, ".ssh", "id_demo"))] }), ctx(id));
		assert.equal(respuesta.status, 403);
		assert.match((await respuesta.json()).error, /protected location/);
		assert.deepEqual(chatStore.listFileGrants(id), []);
	});

	it("rutas de red o de dispositivo se rechazan sin tocar el sistema de ficheros", async () => {
		const id = nuevoChat();
		const formas = ["//atacante/recurso/x.txt", ...(process.platform === "win32" ? ["\\\\atacante\\recurso\\x.txt", "\\\\.\\pipe\\atacante", "\\\\?\\UNC\\atacante\\recurso\\x", path.join(home, "NUL.txt")] : [])];
		const tocados: string[] = [];
		const anotar = (nombre: string, args: unknown[]) => { tocados.push(`${nombre}:${String(args[0])}`); };
		for (const nombre of ["realpathSync", "statSync", "lstatSync", "openSync", "readdirSync", "accessSync", "existsSync"] as const) {
			mock.method(fsDefault, nombre as "statSync", ((...args: unknown[]) => { anotar(nombre, args); return (fsDefault as any)[nombre].mock.original(...args); }) as never);
		}
		const nativo = fsDefault.realpathSync.native;
		mock.method(fsDefault.realpathSync, "native", ((entrada: string, ...resto: unknown[]) => { anotar("native", [entrada]); return (nativo as (...a: unknown[]) => string)(entrada, ...resto); }) as never);
		syncBuiltinESMExports();
		for (const forma of formas) {
			const respuesta = await concederChat(peticion("POST", { tokens: [ficha("chat-path", forma)] }), ctx(id));
			assert.equal(respuesta.status, 403, forma);
		}
		assert.deepEqual(tocados.filter((llamada) => /atacante|pipe|NUL/i.test(llamada)), [], "ninguna llamada al disco menciono la ruta prohibida");
		assert.deepEqual(chatStore.listFileGrants(id), []);
	});

	it("chat desconocido o id invalido: 404", async () => {
		assert.equal((await concederChat(peticion("POST", { tokens: [ficha("chat-path", apuntes)] }), ctx("chat_no_existe"))).status, 404);
		assert.equal((await listarChat(peticion("GET"), ctx("../x"))).status, 404);
	});
});

describe("concesiones de un chat: revocar no necesita ficha", () => {
	it("DELETE quita la concesion, 404 si no existe, 400 sin ruta", async () => {
		const id = nuevoChat();
		await concederChat(peticion("POST", { tokens: [ficha("chat-path", apuntes), ficha("chat-path", study)] }), ctx(id));
		const respuesta = await revocarChat(peticion("DELETE", { ruta: apuntes }), ctx(id));
		assert.equal(respuesta.status, 200);
		assert.deepEqual((await respuesta.json()).concesiones.map((c: { ruta: string }) => c.ruta), [study]);
		assert.equal((await revocarChat(peticion("DELETE", { ruta: apuntes }), ctx(id))).status, 404);
		assert.equal((await revocarChat(peticion("DELETE", {}), ctx(id))).status, 400);
		assert.equal((await revocarChat(peticion("DELETE", { ruta: study }), ctx("chat_no_existe"))).status, 404);
		assert.deepEqual(chatStore.listFileGrants(id), [{ ...chatStore.listFileGrants(id)[0]!, ruta: study }]);
		await revocarChat(peticion("DELETE", { ruta: study }), ctx(id));
		assert.deepEqual(chatStore.listFileGrants(id), []);
	});
});

describe("carpetas globales y restriccion de Ajustes", () => {
	it("POST carpetas con ficha anade el realpath y deja restricted como estaba", async () => {
		const respuesta = await anadirCarpeta(peticion("POST", { token: ficha("settings-folder", study) }));
		assert.equal(respuesta.status, 200);
		const cuerpo = await respuesta.json();
		assert.deepEqual(cuerpo.folders, [study]);
		assert.equal(cuerpo.restricted, true);
		assert.equal(cuerpo.sinRestriccion, false);
		assert.deepEqual(readFileAccessSettings(), { ok: true, settings: { restricted: true, folders: [study] } });
		// Repetir la misma carpeta con otra ficha no la duplica.
		assert.deepEqual((await (await anadirCarpeta(peticion("POST", { token: ficha("settings-folder", study) }))).json()).folders, [study]);
	});

	it("POST carpetas sin ficha, invalida, reutilizada, de otro tipo o de un archivo: 4xx y nada guardado", async () => {
		for (const cuerpo of [{}, { token: "" }, { token: "x.y" }, { token: ficha("chat-path", study) }, { token: ficha("unrestrict") }]) {
			assert.ok([400, 403].includes((await anadirCarpeta(peticion("POST", cuerpo))).status), JSON.stringify(cuerpo).slice(0, 40));
		}
		const unica = ficha("settings-folder", study);
		assert.equal((await anadirCarpeta(peticion("POST", { token: unica }))).status, 200);
		assert.equal((await anadirCarpeta(peticion("POST", { token: unica }))).status, 403);
		assert.equal((await anadirCarpeta(peticion("POST", { token: ficha("settings-folder", apuntes) }))).status, 400, "un archivo no es una carpeta");
		assert.equal((await anadirCarpeta(peticion("POST", { token: ficha("settings-folder", path.join(home, ".ssh")) }))).status, 403, "ni una carpeta protegida");
		assert.deepEqual(readFileAccessSettings(), { ok: true, settings: { restricted: true, folders: [study] } });
	});

	it("DELETE carpetas quita sin ficha; 404 si no esta; 400 sin carpeta", async () => {
		await enAjustes({ version: 1, agent: { fileAccess: { restricted: true, folders: [study, otra] } } });
		const respuesta = await quitarCarpeta(peticion("DELETE", { carpeta: study }));
		assert.equal(respuesta.status, 200);
		assert.deepEqual((await respuesta.json()).folders, [otra]);
		assert.equal((await quitarCarpeta(peticion("DELETE", { carpeta: study }))).status, 404);
		assert.equal((await quitarCarpeta(peticion("DELETE", {}))).status, 400);
	});

	it("POST amplio exige la ficha unrestrict: sin ella la restriccion sigue; con ella se quita y se avisa", async () => {
		await enAjustes({ version: 1, agent: { fileAccess: { restricted: true, folders: [study] } } });
		for (const cuerpo of [{}, { token: "x.y" }, { token: ficha("settings-folder", study) }]) {
			assert.ok([400, 403].includes((await amplio(peticion("POST", cuerpo))).status));
		}
		assert.equal(readFileAccessSettings().ok && (readFileAccessSettings() as { settings: { restricted: boolean } }).settings.restricted, true);
		const unica = ficha("unrestrict");
		const respuesta = await amplio(peticion("POST", { token: unica }));
		assert.equal(respuesta.status, 200);
		const cuerpo = await respuesta.json();
		assert.equal(cuerpo.restricted, false);
		assert.equal(cuerpo.sinRestriccion, true);
		assert.deepEqual(cuerpo.folders, [study], "conserva la lista");
		assert.equal((await amplio(peticion("POST", { token: unica }))).status, 403, "reutilizada");
		assert.equal((await (await getAjustes()).json()).fileAccessUnrestricted, true);
		assert.equal((await (await estado()).json()).sinRestriccion, true);
	});

	it("POST restringir estrecha sin ficha, y GET informa del estado", async () => {
		await enAjustes({ version: 1, agent: { fileAccess: { restricted: false, folders: [study] } } });
		const respuesta = await restringir();
		assert.equal(respuesta.status, 200);
		assert.deepEqual(await respuesta.json(), { restricted: true, folders: [study], sinRestriccion: false, concesionesDisponibles: true });
		assert.deepEqual(await (await estado()).json(), { restricted: true, folders: [study], sinRestriccion: false, concesionesDisponibles: true });
	});

	it("restringir repara una configuracion ilegible con una politica cerrada", async () => {
		await fs.mkdir(path.dirname(SETTINGS_FILE), { recursive: true });
		await fs.writeFile(SETTINGS_FILE, "{ roto");
		assert.ok((await (await estado()).json()).error);
		assert.equal((await restringir()).status, 200);
		assert.deepEqual(readFileAccessSettings(), { ok: true, settings: { restricted: true, folders: [] } });
	});
});

describe("la escritura generica de Ajustes no puede ampliar el acceso (escritorio)", () => {
	it("rechaza quitar la restriccion o anadir una carpeta, y no cambia lo guardado", async () => {
		await enAjustes({ version: 1, agent: { fileAccess: { restricted: true, folders: [study] } } });
		const antes = ajustesEnDisco();
		for (const agent of [
			{ fileAccess: { restricted: false, folders: [study] } },
			{ fileAccess: { restricted: true, folders: [study, otra] } },
			{ fileAccess: { restricted: false, folders: [] } },
			{ fileAccess: { folders: [study, otra] } },
		]) {
			const respuesta = await putAgent(agent);
			assert.equal(respuesta.status, 403, JSON.stringify(agent));
			assert.match((await respuesta.json()).error, /acceso-archivos/);
		}
		assert.equal(ajustesEnDisco(), antes);
	});

	it("sin ajustes previos, quitar la restriccion tampoco vale (el valor por defecto ya es restringido)", async () => {
		assert.equal((await putAgent({ fileAccess: { restricted: false, folders: [] } })).status, 403);
		assert.equal((await putAgent({ fileAccess: { restricted: true, folders: [study] } })).status, 403);
		assert.equal(ajustesEnDisco(), "");
	});

	it("estrechar si: restringir, quitar carpetas, repetir el estado actual o cambiar otra preferencia", async () => {
		await enAjustes({ version: 1, agent: { fileAccess: { restricted: false, folders: [study, otra] } } });
		assert.equal((await putAgent({ fileAccess: { restricted: false, folders: [study, otra] }, tools: { pdf: false } })).status, 200, "el mismo estado, aunque este abierto");
		assert.equal((await putAgent({ fileAccess: { restricted: false, folders: [study] } })).status, 200, "quitar una carpeta");
		assert.equal((await putAgent({ fileAccess: { restricted: true, folders: [study] } })).status, 200, "restringir");
		assert.equal((await putAgent({ tools: { pdf: false } })).status, 200, "omitir fileAccess equivale a restringido y sin carpetas");
		assert.deepEqual(readFileAccessSettings(), { ok: true, settings: { restricted: true, folders: [] } });
	});

	it("la respuesta de una escritura que no amplia lleva el aviso si el acceso esta abierto de forma explicita", async () => {
		await enAjustes({ version: 1, agent: { fileAccess: { restricted: false, folders: [] } } });
		const cuerpo = await (await putAgent({ fileAccess: { restricted: false, folders: [] }, tools: { pdf: false } })).json();
		assert.equal(cuerpo.fileAccessUnrestricted, true);
	});
});

describe("modo navegador (sin secreto de escritorio)", () => {
	beforeEach(() => navegador());

	it("las rutas con ficha responden 404 aunque la ficha sea valida, y no guardan nada", async () => {
		const id = nuevoChat();
		const valida = emitirConcesion(secreto, { kind: "chat-path", path: apuntes });
		for (const respuesta of [
			await concederChat(peticion("POST", { tokens: [valida] }), ctx(id)),
			await anadirCarpeta(peticion("POST", { token: emitirConcesion(secreto, { kind: "settings-folder", path: study }) })),
			await amplio(peticion("POST", { token: emitirConcesion(secreto, { kind: "unrestrict" }) })),
		]) assert.equal(respuesta.status, 404);
		assert.deepEqual(chatStore.listFileGrants(id), []);
		assert.equal(ajustesEnDisco(), "");
		assert.equal((await (await estado()).json()).concesionesDisponibles, false);
	});

	it("estrechar y listar siguen disponibles", async () => {
		const id = nuevoChat();
		chatStore.addFileGrant(id, { ruta: apuntes, tipo: "archivo", concedida: new Date().toISOString() });
		assert.equal((await listarChat(peticion("GET"), ctx(id))).status, 200);
		assert.equal((await revocarChat(peticion("DELETE", { ruta: apuntes }), ctx(id))).status, 200);
		await enAjustes({ version: 1, agent: { fileAccess: { restricted: false, folders: [study] } } });
		assert.equal((await quitarCarpeta(peticion("DELETE", { carpeta: study }))).status, 200);
		assert.equal((await restringir()).status, 200);
	});

	it("la escritura generica de Ajustes puede ampliar, como hasta ahora (modelo de confianza del modo navegador)", async () => {
		assert.equal((await putAgent({ fileAccess: { restricted: false, folders: [study] } })).status, 200);
		assert.deepEqual(readFileAccessSettings(), { ok: true, settings: { restricted: false, folders: [study] } });
		assert.equal((await putAgent({ fileAccess: { restricted: true, folders: [study, otra] } })).status, 200);
	});
});
