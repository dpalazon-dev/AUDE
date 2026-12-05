"use strict";

// Concesiones: fichas firmadas que prueban que el USUARIO hizo un gesto nativo (selector de ficheros, dialogo de
// confirmacion) antes de ampliar lo que el agente puede leer o divulgar. Solo las emite el proceso principal: el
// secreto de escritorio nunca llega al renderer, asi que una peticion HTTP, aunque lleve la cabecera de escritorio,
// no puede fabricarlas. El servidor las verifica con src/server/concesiones.ts (mismo formato, otra implementacion).
//
// Formato: base64url(JSON del payload) + "." + base64url(HMAC-SHA256(clave, payloadB64)), con
// clave = HMAC-SHA256(secreto, "lh-grant-v1"). Cada ficha caduca a los 5 minutos y se canjea una sola vez (el
// servidor recuerda el nonce). Excepcion: "chat-path" vive 30 minutos, porque el alumno adjunta un fichero en una
// conversacion nueva y puede tardar en enviar el primer mensaje, que es cuando se canjea.

const crypto = require("node:crypto");
const path = require("node:path");

const VERSION = 1;
const VIGENCIA_MS = 5 * 60 * 1000;
const VIGENCIAS_MS = { "chat-path": 30 * 60 * 1000 };
const CONTEXTO_DE_CLAVE = "lh-grant-v1";
const MIN_SECRETO = 64;
const ID_DE_CHAT = /^[A-Za-z0-9_-]+$/;

// Que campos lleva cada tipo. "chat-path" NO lleva chatId: la conversacion se fija al canjear la ficha
// (el nonce de un solo uso impide reutilizarla en otra).
const TIPOS = {
	"chat-path": { path: true },
	"settings-folder": { path: true },
	unrestrict: {},
	"research-disclosure": { chatId: true, textHash: "opcional" },
};

function claveDeConcesiones(secreto) {
	if (typeof secreto !== "string" || secreto.length < MIN_SECRETO) throw new Error("Secreto de escritorio no valido para emitir concesiones.");
	return crypto.createHmac("sha256", secreto).update(CONTEXTO_DE_CLAVE).digest();
}

function rutaValida(valor) {
	return typeof valor === "string" && valor.length > 0 && !valor.includes("\0") && path.isAbsolute(valor);
}

/** Emite la ficha de un gesto concreto. Lanza si el tipo o los campos no cuadran. */
function emitirConcesion(secreto, datos) {
	const clave = claveDeConcesiones(secreto);
	if (!datos || typeof datos !== "object") throw new Error("Concesion sin datos.");
	const { kind, path: ruta, chatId, textHash } = datos;
	const forma = Object.prototype.hasOwnProperty.call(TIPOS, kind) ? TIPOS[kind] : undefined;
	if (!forma) throw new Error(`Tipo de concesion desconocido: ${String(kind)}`);
	const payload = { v: VERSION, kind };
	if (forma.path) {
		if (!rutaValida(ruta)) throw new Error("La concesion exige una ruta absoluta sin caracteres NUL.");
		payload.path = ruta;
	} else if (ruta !== undefined) throw new Error(`La concesion ${kind} no lleva ruta.`);
	if (forma.chatId) {
		if (typeof chatId !== "string" || !ID_DE_CHAT.test(chatId)) throw new Error("La concesion exige un chatId valido.");
		payload.chatId = chatId;
	} else if (chatId !== undefined) throw new Error(`La concesion ${kind} no lleva chatId.`);
	if (forma.textHash) {
		if (textHash !== undefined) {
			if (typeof textHash !== "string" || !/^[0-9a-f]{64}$/.test(textHash)) throw new Error("textHash debe ser un SHA-256 en hexadecimal.");
			payload.textHash = textHash;
		}
	} else if (textHash !== undefined) throw new Error(`La concesion ${kind} no lleva textHash.`);
	payload.exp = Date.now() + (VIGENCIAS_MS[kind] ?? VIGENCIA_MS);
	payload.nonce = crypto.randomBytes(16).toString("base64url");
	const cuerpo = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
	const firma = crypto.createHmac("sha256", clave).update(cuerpo).digest("base64url");
	return `${cuerpo}.${firma}`;
}

module.exports = { emitirConcesion, VIGENCIA_MS, VIGENCIAS_MS, TIPOS_DE_CONCESION: Object.keys(TIPOS) };
