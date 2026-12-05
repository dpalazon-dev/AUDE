"use strict";

// Manejadores IPC que convierten un gesto nativo del usuario en una ficha de concesion (H1/H3). Son el unico sitio
// donde se emiten fichas: el renderer solo recibe {path, token}, nunca el secreto ni la clave, y ninguno de estos
// manejadores acepta del renderer una ruta para conceder "porque si": o la elige el usuario en un dialogo nativo de
// main, o la resuelve el preload desde un File real (webUtils.getPathForFile), o es una confirmacion nativa.
// Cada manejador comprueba ventana de confianza + remitente exactamente como los demas de main.cjs.

const path = require("node:path");
const { trustedSender } = require("./chatgpt-ipc.cjs");
const { emitirConcesion } = require("./concesiones.cjs");

/** Igual que MAX_FICHAS del servidor: un canje admite como mucho 20 fichas. */
const MAX_ARCHIVOS = 20;
const MAX_LONGITUD_RUTA = 4096;

const NO_DISPONIBLE = "Las concesiones de acceso a ficheros no estan disponibles en esta ejecucion (sin servidor propio de la aplicacion).";

const AVISO_ACCESO_AMPLIO = {
	titulo: "Permitir acceso amplio a tus archivos",
	mensaje: "El agente podrá leer cualquier archivo de tu usuario, salvo las ubicaciones protegidas (claves, credenciales y similares).",
	detalle: "Lo que lea se envía al proveedor del modelo que tengas configurado. Puedes volver a limitarlo cuando quieras desde Ajustes.",
	permitir: "Permitir acceso amplio",
	cancelar: "Cancelar",
};

const ID_DE_CHAT = /^[A-Za-z0-9_-]{1,128}$/;

const AVISO_INVESTIGAR = {
	titulo: "Permitir investigar en internet",
	mensaje: "Las preguntas de investigación que envía el tutor pueden incluir información de tus archivos de esta conversación.",
	detalle: "Esas preguntas van al proveedor de búsqueda que tengas configurado y a los sitios web que se consulten " +
		"(y a r.jina.ai, que abre páginas en su nombre, si hace falta como respaldo). Puedes quitar este permiso cuando quieras desde la conversación.",
	permitir: "Permitir investigar",
	cancelar: "Cancelar",
};

/** Ventana de la app + remitente de confianza, o lanza. Devuelve la ventana. */
function ventanaDeConfianza(event, { BrowserWindow, trustedAppWindows, origin }) {
	const win = BrowserWindow.fromWebContents(event.sender);
	if (!trustedAppWindows.has(win) || !trustedSender(event, origin, BrowserWindow)) throw new Error("Untrusted desktop request.");
	return win;
}

function rutaUtilizable(valor) {
	return typeof valor === "string" && valor.length > 0 && valor.length <= MAX_LONGITUD_RUTA && !valor.includes("\0") && path.isAbsolute(valor);
}

/** Sin secreto de escritorio (servidor externo de desarrollo) no hay fichas: se avisa antes de abrir ningun dialogo. */
function exigirSecreto(secreto) {
	if (!secreto) throw new Error(NO_DISPONIBLE);
	return secreto;
}

/**
 * Elige una carpeta con el dialogo nativo y la devuelve con su ficha, o null si el usuario cancela.
 * `kind` es fijo en cada llamador; el renderer no lo elige.
 */
async function elegirCarpeta(event, kind, deps) {
	const win = ventanaDeConfianza(event, deps);
	const secreto = exigirSecreto(deps.secreto);
	const resultado = await deps.dialog.showOpenDialog(win, { properties: ["openDirectory"] });
	const elegida = resultado.canceled ? null : resultado.filePaths[0] ?? null;
	if (elegida === null) return null;
	return { path: elegida, token: emitirConcesion(secreto, { kind, path: elegida }) };
}

/** Carpeta de Ajustes: ficha "settings-folder". */
function elegirCarpetaPermitida(event, deps) {
	return elegirCarpeta(event, "settings-folder", deps);
}

/** Carpeta adjunta a una conversacion: ficha "chat-path". */
function elegirCarpetaDeChat(event, deps) {
	return elegirCarpeta(event, "chat-path", deps);
}

/**
 * Rutas que el preload resolvio de File reales (selector o arrastre) -> [{path, token}] con ficha "chat-path".
 * Lo que no sea una ruta absoluta sin NUL se descarta; mas de MAX_ARCHIVOS se rechaza entero.
 */
function concederArchivos(event, rutas, deps) {
	ventanaDeConfianza(event, deps);
	const secreto = exigirSecreto(deps.secreto);
	if (!Array.isArray(rutas)) throw new Error("Invalid file list.");
	if (rutas.length > MAX_ARCHIVOS) throw new Error(`Demasiados elementos: el maximo es ${MAX_ARCHIVOS}.`);
	return rutas.filter(rutaUtilizable).map((ruta) => ({ path: ruta, token: emitirConcesion(secreto, { kind: "chat-path", path: ruta }) }));
}

/**
 * Confirmacion nativa para quitar la restriccion: ficha "unrestrict" solo si el usuario pulsa «Permitir».
 * El boton por defecto y el de cancelar (Esc, cerrar) es «Cancelar».
 */
async function confirmarAccesoAmplio(event, deps) {
	const win = ventanaDeConfianza(event, deps);
	const secreto = exigirSecreto(deps.secreto);
	const aviso = AVISO_ACCESO_AMPLIO;
	const { response } = await deps.dialog.showMessageBox(win, {
		type: "warning",
		title: aviso.titulo,
		message: aviso.mensaje,
		detail: aviso.detalle,
		buttons: [aviso.cancelar, aviso.permitir],
		defaultId: 0,
		cancelId: 0,
		noLink: true,
	});
	return response === 1 ? { token: emitirConcesion(secreto, { kind: "unrestrict" }) } : null;
}

/**
 * Confirmacion nativa para que el tutor investigue en internet en UNA conversacion con datos privados: ficha
 * "research-disclosure" ligada a ese chat solo si el usuario pulsa «Permitir». El chatId lo da el renderer, pero
 * solo nombra la conversacion: no concede nada por si mismo, y el servidor comprueba que la ficha sea del chat de la ruta.
 * El boton por defecto y el de cancelar (Esc, cerrar) es «Cancelar».
 */
async function permitirInvestigar(event, chatId, deps) {
	const win = ventanaDeConfianza(event, deps);
	const secreto = exigirSecreto(deps.secreto);
	if (typeof chatId !== "string" || !ID_DE_CHAT.test(chatId)) throw new Error("Invalid conversation id.");
	const aviso = AVISO_INVESTIGAR;
	const { response } = await deps.dialog.showMessageBox(win, {
		type: "warning",
		title: aviso.titulo,
		message: aviso.mensaje,
		detail: aviso.detalle,
		buttons: [aviso.cancelar, aviso.permitir],
		defaultId: 0,
		cancelId: 0,
		noLink: true,
	});
	return response === 1 ? { token: emitirConcesion(secreto, { kind: "research-disclosure", chatId }) } : null;
}

module.exports = { ventanaDeConfianza, permitirInvestigar, elegirCarpetaPermitida, elegirCarpetaDeChat, concederArchivos, confirmarAccesoAmplio, MAX_ARCHIVOS, NO_DISPONIBLE };
