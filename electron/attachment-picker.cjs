"use strict";
const { elegirCarpetaDeChat, ventanaDeConfianza } = require("./concesiones-ipc.cjs");

/** Carpeta para adjuntar a una conversacion: dialogo nativo fijo de solo carpetas, sin enumerar. Devuelve
 * {path, token} (ficha "chat-path", H1/H3) o null si el usuario cancela; la ficha se canjea en la conversacion.
 * Mantener la lista blanca de modos y todas las comprobaciones de confianza en el proceso principal. */
async function pickAttachmentPath(event, mode, deps) {
	ventanaDeConfianza(event, deps);
	if (mode !== "folder") throw new Error("Unsupported attachment picker mode.");
	return elegirCarpetaDeChat(event, deps);
}

module.exports = { pickAttachmentPath };
