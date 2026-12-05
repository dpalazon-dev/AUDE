// Cliente de concesiones (components/concesiones-cliente.ts) y su uso al crear una conversacion (SessionStarter):
// las fichas de un borrador se canjean tras crear el chat y ANTES de entregar el primer mensaje.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import {
	adjuntarFichas, canjearFichasEnChat, canjearFichasPendientes, ErrorConcesiones, idDeChatEnRuta, listarConcesionesDeChat,
	revocarConcesionDeChat, AVISO_VOLVER_A_ADJUNTAR,
} from "../components/concesiones-cliente.ts";
import { readOpeningPrompt } from "../components/opening-prompt.ts";
import { SessionStarter } from "../components/start-session.ts";

const original = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
beforeEach(() => {
	const data = new Map<string, string>();
	Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => { data.set(key, value); },
		removeItem: (key: string) => { data.delete(key); },
	} });
});
afterEach(() => {
	mock.restoreAll();
	if (original) Object.defineProperty(globalThis, "sessionStorage", original);
	else Reflect.deleteProperty(globalThis, "sessionStorage");
});

interface Llamada { url: string; method: string; body: any; promptYaEntregado: boolean }
/** fetch doble: POST /api/chats crea; POST .../concesiones responde `canje`; anota si el mensaje ya estaba entregado. */
function servidor(id: string, canje: { status: number; body?: unknown } = { status: 200, body: { concesiones: [] } }) {
	const llamadas: Llamada[] = [];
	const fetchLike = (async (url: string, init?: RequestInit) => {
		const body = init?.body ? JSON.parse(String(init.body)) : undefined;
		llamadas.push({ url: String(url), method: init?.method ?? "GET", body, promptYaEntregado: readOpeningPrompt(id) !== undefined });
		if (String(url) === "/api/chats") return Response.json({ id }, { status: 200 });
		return Response.json(canje.body ?? {}, { status: canje.status });
	}) as typeof fetch;
	return { llamadas, fetchLike };
}
const ficha = (path: string) => ({ path, token: `ficha:${path}` });
const concesiones = (llamadas: Llamada[]) => llamadas.filter((l) => l.url.endsWith("/concesiones"));

describe("idDeChatEnRuta", () => {
	it("solo reconoce /chat/<id>; el borrador /chat/new y las demas rutas no tienen conversacion", () => {
		assert.equal(idDeChatEnRuta("/chat/abc_123-x"), "abc_123-x");
		assert.equal(idDeChatEnRuta("/chat/abc/"), "abc");
		for (const ruta of ["/chat/new", "/", "/chat", "/chat/a/b", "/unidad/abc", "/chat/a%20b", "/chat/../x", null, undefined]) assert.equal(idDeChatEnRuta(ruta), null, String(ruta));
	});
});

describe("SessionStarter: canje de las fichas del borrador", () => {
	it("crea la conversacion, canjea las fichas de las rutas que el texto nombra y solo despues entrega el primer mensaje", async () => {
		const ruta = "/curso/primero.pdf";
		await adjuntarFichas(null, [ficha(ruta)]);
		const { llamadas, fetchLike } = servidor("chat_a");
		const texto = `lee \`${ruta}\` y resume`;
		assert.equal(await new SessionStarter().start({ title: texto }, fetchLike), "/chat/chat_a");
		assert.deepEqual(llamadas.map((l) => [l.method, l.url]), [["POST", "/api/chats"], ["POST", "/api/chats/chat_a/concesiones"]]);
		assert.deepEqual(llamadas[1]!.body, { tokens: [`ficha:${ruta}`] });
		assert.equal(llamadas[1]!.promptYaEntregado, false, "el canje va ANTES de dejar el mensaje para la pagina del chat");
		assert.equal(readOpeningPrompt("chat_a"), texto, "tras el canje, el mensaje queda entregado");
	});

	it("una ficha de una ruta que el texto ya no nombra no se canjea", async () => {
		await adjuntarFichas(null, [ficha("/curso/borrada.pdf"), ficha("/curso/queda.pdf")]);
		const { llamadas, fetchLike } = servidor("chat_b");
		await new SessionStarter().start({ title: "solo `/curso/queda.pdf`" }, fetchLike);
		assert.deepEqual(concesiones(llamadas)[0]!.body, { tokens: ["ficha:/curso/queda.pdf"] });
	});

	it("sin fichas pendientes no hay canje (el flujo de siempre)", async () => {
		const { llamadas, fetchLike } = servidor("chat_c");
		await new SessionStarter().start({ title: "pregunta sin archivos" }, fetchLike);
		assert.deepEqual(llamadas.map((l) => l.url), ["/api/chats"]);
	});

	it("canje fallido (caducada o reutilizada): no se entrega el mensaje, se lanza ErrorConcesiones con el aviso y el reintento sigue bloqueado hasta adjuntar de nuevo", async () => {
		const ruta = "/curso/caducada.pdf";
		await adjuntarFichas(null, [ficha(ruta)]);
		const texto = `mira \`${ruta}\``;
		const malo = servidor("chat_d", { status: 403, body: { code: "caducada" } });
		const starter = new SessionStarter();
		await assert.rejects(starter.start({ title: texto }, malo.fetchLike), (e) => e instanceof ErrorConcesiones && e.message === AVISO_VOLVER_A_ADJUNTAR);
		assert.equal(readOpeningPrompt("chat_d"), undefined, "nada se entrega sin el permiso");
		// Reintento sin volver a adjuntar: no se envia en silencio sin el permiso (y ni siquiera hay red).
		const reintento = servidor("chat_d");
		await assert.rejects(starter.start({ title: texto }, reintento.fetchLike), ErrorConcesiones);
		assert.deepEqual(concesiones(reintento.llamadas), []);
		assert.equal(readOpeningPrompt("chat_d"), undefined);
		// Adjuntar de nuevo rehabilita la ruta: reutiliza la conversacion creada y canjea la ficha nueva.
		await adjuntarFichas(null, [{ path: ruta, token: "ficha-nueva" }]);
		assert.equal(await starter.start({ title: texto }, reintento.fetchLike), "/chat/chat_d");
		assert.deepEqual(reintento.llamadas.map((l) => l.url), ["/api/chats/chat_d/concesiones"]);
		assert.deepEqual(reintento.llamadas[0]!.body, { tokens: ["ficha-nueva"] });
		assert.equal(readOpeningPrompt("chat_d"), texto);
	});

	it("quitar la ruta del texto desbloquea el envio tras un canje fallido", async () => {
		const ruta = "/curso/quitada.pdf";
		await adjuntarFichas(null, [ficha(ruta)]);
		const starter = new SessionStarter();
		await assert.rejects(starter.start({ title: `uso \`${ruta}\`` }, servidor("chat_e", { status: 403, body: { code: "reutilizada" } }).fetchLike), ErrorConcesiones);
		assert.equal(await starter.start({ title: "ahora sin archivos" }, servidor("chat_f").fetchLike), "/chat/chat_f");
	});

	it("una ficha mas vieja que su vigencia local se trata como perdida: avisa en vez de canjear una ficha caducada", async () => {
		const ruta = "/curso/vieja.pdf";
		const ahora = Date.now();
		await adjuntarFichas(null, [ficha(ruta)]);
		mock.method(Date, "now", () => ahora + 30 * 60 * 1000);
		const { llamadas, fetchLike } = servidor("chat_g");
		await assert.rejects(new SessionStarter().start({ title: `lee \`${ruta}\`` }, fetchLike), ErrorConcesiones);
		assert.deepEqual(concesiones(llamadas), []);
	});

	it("error de red en el canje tambien bloquea el envio, con un aviso de reintento", async () => {
		const ruta = "/curso/red.pdf";
		await adjuntarFichas(null, [ficha(ruta)]);
		const fetchLike = (async (url: string) => {
			if (String(url) === "/api/chats") return Response.json({ id: "chat_h" });
			throw new TypeError("network down");
		}) as typeof fetch;
		await assert.rejects(new SessionStarter().start({ title: `lee \`${ruta}\`` }, fetchLike), (e) => e instanceof ErrorConcesiones);
		assert.equal(readOpeningPrompt("chat_h"), undefined);
	});
});

describe("canje por lotes y revocacion", () => {
	it("mas de 20 fichas se canjean en lotes de 20", async () => {
		const fichas = Array.from({ length: 45 }, (_, i) => ficha(`/curso/lote/${i}.txt`));
		const { llamadas, fetchLike } = servidor("chat_i");
		await canjearFichasEnChat("chat_i", fichas, fetchLike);
		assert.deepEqual(concesiones(llamadas).map((l) => l.body.tokens.length), [20, 20, 5]);
	});

	it("con conversacion, adjuntarFichas canjea al momento y propaga el error; sin ella solo guarda (no hay red)", async () => {
		const { llamadas, fetchLike } = servidor("chat_j", { status: 403, body: { code: "reutilizada" } });
		await assert.rejects(adjuntarFichas("chat_j", [ficha("/curso/x.pdf")], fetchLike), ErrorConcesiones);
		assert.equal(llamadas.length, 1);
		await adjuntarFichas(null, [ficha("/curso/y.pdf")], fetchLike);
		assert.equal(llamadas.length, 1);
		await canjearFichasPendientes("chat_j", "", fetchLike); // limpia el estado de aviso del modulo
	});

	it("listar y revocar usan GET y DELETE de la conversacion, sin fichas", async () => {
		const lista = [{ ruta: "/curso/a.pdf", tipo: "archivo", concedida: "2026-12-05T10:00:00.000Z" }];
		const { llamadas, fetchLike } = servidor("chat_k", { status: 200, body: { concesiones: lista } });
		assert.deepEqual(await listarConcesionesDeChat("chat_k", fetchLike), lista);
		assert.deepEqual(await revocarConcesionDeChat("chat_k", "/curso/a.pdf", fetchLike), lista);
		assert.deepEqual(llamadas.map((l) => [l.method, l.url, l.body]), [
			["GET", "/api/chats/chat_k/concesiones", undefined],
			["DELETE", "/api/chats/chat_k/concesiones", { ruta: "/curso/a.pdf" }],
		]);
		const roto = servidor("chat_k", { status: 404, body: { error: "no" } });
		await assert.rejects(revocarConcesionDeChat("chat_k", "/curso/a.pdf", roto.fetchLike));
	});
});
