import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";

// H3: lista de denegacion ampliada (credenciales de otros agentes, gh, git, Windows, historial de PowerShell) y
// patrones de nombre en cualquier carpeta. Se aplica tambien dentro de carpetas concedidas.
const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "lh-denylist-")));
const home = path.join(root, "home");
const prior = Object.fromEntries(["HOME", "USERPROFILE", "LH_AUTH_FILE", "LH_DATA_DIR"].map((key) => [key, process.env[key]]));
Object.assign(process.env, { HOME: home, USERPROFILE: home, LH_AUTH_FILE: path.join(root, "private", "keys.json"), LH_DATA_DIR: path.join(root, "private", "data") });
async function write(file: string, content = "x"): Promise<string> { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, content); return file; }

const { isSensitivePath, resolveSourcePath, walkFiles, realpathConcedible } = await import("../src/agent/tools/fs-shared.ts");
const { setFileAccessPolicy, setConversationGrants } = await import("../src/agent/tools/file-access.ts");
const { enChat } = await import("../src/agent/tools/concesiones-chat.ts");
const { findTool } = await import("../src/agent/tools/find.ts");

after(async () => {
	setFileAccessPolicy(() => ({ restricted: false, folders: [] }));
	setConversationGrants(() => []);
	for (const [key, value] of Object.entries(prior)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
	await fs.rm(root, { recursive: true, force: true });
});

const protectedLocations = [
	".pi/agent/auth.json",
	".config/gh/hosts.yml",
	".gitconfig",
	".git-credentials",
	"AppData/Roaming/Microsoft/Credentials/ABC123",
	"AppData/Roaming/Microsoft/Protect/S-1-5-21/masterkey",
	"AppData/Roaming/Microsoft/Vault/policy.vpol",
	"AppData/Local/Microsoft/Credentials/DEF456",
	"AppData/Roaming/Microsoft/Windows/PowerShell/PSReadLine/ConsoleHost_history.txt",
];
const protectedNames = [
	"docs/server.pem", "docs/private.key", "docs/bundle.p12", "docs/cert.pfx", "docs/vault.kdbx",
	"docs/id_rsa", "docs/id_rsa.pub", "docs/id_ed25519", "docs/id_ecdsa_backup", "docs/SERVER.PEM", "docs/Vault.KDBX", "docs/ID_RSA",
];
const ordinary = [
	"docs/notes.key.md", "docs/monkey", "docs/keyboard.txt", "docs/pem.txt", "docs/id_notes.txt", "docs/apikey.md", "docs/p12-guide.md", "docs/kdbx-howto.txt",
	"AppData/Roaming/Microsoft/Windows/PowerShell/profile.ps1", "AppData/Roaming/Microsoft/Word/doc.docx", ".config/other/app.toml",
];

describe("lista de denegacion ampliada", () => {
	it("isSensitivePath: las ubicaciones nuevas y los patrones de nombre", () => {
		for (const location of protectedLocations) assert.ok(isSensitivePath(path.join(home, location), home), location);
		for (const name of protectedNames) assert.ok(isSensitivePath(path.join(home, name), home), name);
		// Tambien fuera del home: los nombres valen en cualquier carpeta.
		assert.ok(isSensitivePath(path.join(root, "elsewhere", "claves.pem"), home));
		assert.ok(isSensitivePath(path.join(root, "elsewhere", "id_ed25519"), home));
	});

	it("isSensitivePath: lo parecido pero distinto sigue permitido", () => {
		for (const name of ordinary) assert.ok(!isSensitivePath(path.join(home, name), home), name);
		assert.ok(!isSensitivePath(path.join(home, ".pip", "pip.conf"), home), ".pip no es .pi");
		assert.ok(!isSensitivePath(path.join(home, ".gitconfig-notes.md"), home), "otro nombre que empieza igual");
		assert.ok(!isSensitivePath(path.join(home, ".config", "ghost", "a"), home), ".config/ghost no es .config/gh");
	});

	it("las ubicaciones del home se comparan sin distinguir mayusculas", () => {
		assert.ok(isSensitivePath(path.join(home, ".GitConfig"), home));
		assert.ok(isSensitivePath(path.join(home, "appdata", "roaming", "microsoft", "vault", "x"), home));
	});

	it("resolveSourcePath las rechaza en una politica abierta", async () => {
		setFileAccessPolicy(() => ({ restricted: false, folders: [] }));
		for (const location of [...protectedLocations, ...protectedNames]) {
			const file = await write(path.join(home, location));
			assert.throws(() => resolveSourcePath(file), /protected location/, location);
		}
		for (const name of ordinary) {
			const file = await write(path.join(home, name));
			assert.equal(resolveSourcePath(file), file, name);
		}
	});

	it("tambien dentro de una carpeta global o de una concesion de conversacion", async () => {
		const docs = path.join(home, "docs");
		const clave = path.join(docs, "server.pem");
		const gitconfig = path.join(home, ".gitconfig");
		setFileAccessPolicy(() => ({ restricted: true, folders: [docs] }));
		setConversationGrants((chatId) => chatId === "chat_g" ? [{ ruta: gitconfig, tipo: "archivo" }, { ruta: path.join(home, ".pi"), tipo: "carpeta" }] : []);
		assert.throws(() => resolveSourcePath(clave), /protected location/);
		assert.equal(resolveSourcePath(path.join(docs, "notes.key.md")), path.join(docs, "notes.key.md"));
		assert.throws(() => enChat("chat_g", () => resolveSourcePath(gitconfig)), /protected location/, "ni concediendolo expresamente");
		assert.throws(() => enChat("chat_g", () => resolveSourcePath(path.join(home, ".pi", "agent", "auth.json"))), /protected location/);
		assert.throws(() => realpathConcedible(clave), /protected location/, "ni se puede conceder");
		assert.throws(() => realpathConcedible(path.join(home, ".config", "gh")), /protected location/);
	});

	it("los recorridos y find no los muestran", async () => {
		setFileAccessPolicy(() => ({ restricted: false, folders: [] }));
		const docs = path.join(home, "docs");
		const vistos: string[] = [];
		await walkFiles(docs, (file) => { vistos.push(path.basename(file)); return false; });
		for (const name of protectedNames) assert.ok(!vistos.includes(path.basename(name)), name);
		assert.ok(vistos.includes("notes.key.md"));
		const result = await findTool.execute!("s", { path: docs, pattern: "*" });
		const text = (result.content[0] as { text: string }).text;
		assert.ok(text.includes("notes.key.md"));
		assert.ok(!/server\.pem|id_rsa|vault\.kdbx/i.test(text), text);
	});
});
