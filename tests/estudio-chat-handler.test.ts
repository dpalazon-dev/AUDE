/**
 * El cableado real del chat con Estudio: el manejador (`handleChatRequest`) obtiene la instancia de Estudio y se la
 * da al agente por `AgentBuildOptions.estudio`. El test entra por el manejador con el modelo falso del SDK y una
 * fábrica que solo reenvía lo que el manejador le da (no recibe la instancia a mano): el agente construido debe llevar
 * las herramientas de Estudio.
 */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, it } from "node:test";
import { createFauxCore, fauxAssistantMessage, fauxText } from "@earendil-works/pi-ai";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "lh-estudio-chat-handler-"));
process.env.LH_DATA_DIR = path.join(root, "data");
process.env.LH_AUTH_FILE = path.join(root, "auth.json");
process.env.OPENROUTER_API_KEY ??= "test-key-presence-gate";
after(() => { fs.rmSync(root, { recursive: true, force: true }); });

const { createTeacherAgent } = await import("../src/agent/teacher-agent.ts");
const { handleChatRequest } = await import("../src/server/chat-handler.ts");
const { chatStore } = await import("../src/store/chats.ts");
const { runningTurn } = await import("../src/server/turn-runs.ts");

it("el tutor recibe las herramientas de Estudio por el manejador real del chat", async () => {
	const seen: string[][] = [];
	const faux = createFauxCore({});
	faux.setResponses([() => fauxAssistantMessage([fauxText("Hola.")])]);
	const engine = { model: faux.getModel(), streamFn: faux.streamSimple };
	const chat = chatStore.createChat("Estudio por el chat");
	chatStore.saveSettings(chat.id, { model: { provider: "openrouter", id: "z-ai/glm-5.3-flash" } });
	// La fábrica del manejador solo reenvía sus opciones: la instancia de Estudio llega por `opts.estudio`.
	const factory = (opts: Parameters<typeof createTeacherAgent>[1] & object) => {
		const agent = createTeacherAgent(undefined, { engine, messages: opts.messages, chatId: opts.chatId, estudio: opts.estudio });
		seen.push(agent.state.tools.map((tool) => tool.name));
		return agent;
	};
	const request = new Request("http://test/api/chat", {
		method: "POST", headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ chatId: chat.id, input: { type: "text", text: "hola" } }),
	});
	const ack = await handleChatRequest(request, factory);
	assert.equal(ack.status, 200, await ack.clone().text());
	const handle = runningTurn(chat.id);
	if (handle) await new Response(handle.subscribe()).text();
	assert.equal(seen.length, 1, "el manejador construyó un agente");
		for (const name of ["estudio_estado", "estudio_proponer_plan", "estudio_cerrar_bloque"]) assert.ok(seen[0]!.includes(name), name);
});
