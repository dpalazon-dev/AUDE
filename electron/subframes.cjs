"use strict";
// Decisiones puras sobre los subframes (iframes de widgets y demos). Viven aparte
// de main.cjs para poder probarlas como código normal; main.cjs solo las cablea.
// Los iframes llevan sandbox="allow-scripts" y srcdoc: no tienen motivo alguno
// para navegar ni para pedir recursos fuera de los locales (CWE-1021).

const LOCAL_SCHEMES = new Set(["data:", "blob:", "about:"]);
const VENDOR_PREFIX = "/vendor/";

// TEMPORAL: se retira con los recursos locales (hasta que /vendor/ sirva KaTeX y Chart.js).
const TEMPORARY_CDN_PREFIXES = [
	"https://cdnjs.cloudflare.com/ajax/libs/KaTeX/",
	"https://cdnjs.cloudflare.com/ajax/libs/Chart.js/",
];

/** Un subframe solo puede quedarse en su documento incrustado. */
function subframeNavigationAllowed(url) {
	return url === "about:srcdoc" || url === "about:blank";
}

/** Para los registros: esquema y host, nunca ruta ni query. */
function describeForLog(url) {
	try {
		const parsed = new URL(url);
		return parsed.host ? `${parsed.protocol}//${parsed.host}` : parsed.protocol;
	} catch {
		return "(url no válida)";
	}
}

/** Petición de un subframe: datos locales o el prefijo /vendor/ del propio origen de la app. */
function subframeRequestAllowed(url, appOrigin) {
	let parsed;
	try {
		parsed = new URL(url);
	} catch {
		return false;
	}
	if (LOCAL_SCHEMES.has(parsed.protocol)) return true;
	if (parsed.protocol === "https:" && !parsed.username && !parsed.password
		&& TEMPORARY_CDN_PREFIXES.some((prefix) => url.startsWith(prefix))) return true;
	if (parsed.origin !== appOrigin || parsed.username || parsed.password) return false;
	if (!parsed.pathname.startsWith(VENDOR_PREFIX)) return false;
	// Una barra codificada podría saltarse el prefijo en el servidor.
	return !/%2f|%5c/i.test(parsed.pathname);
}

/**
 * ¿La petición nace en un subframe? Conservador: cuenta como subframe si el tipo de recurso es
 * subFrame, si el frame solicitante no es el de arriba, o si el origen iniciador es opaco
 * ("null", el de un iframe con sandbox sin allow-same-origin; sirve cuando el frame ya fue
 * destruido y Electron entrega null). Sin ninguna de esas señales no hay forma de distinguirla
 * y se trata como del documento principal (Electron no da más información).
 */
function isSubframeRequest(details) {
	if (details.resourceType === "mainFrame") return false;
	if (details.resourceType === "subFrame") return true;
	if (details.frame && details.frame.parent) return true;
	return details.initiatorOrigin === "null";
}

/** Redirección del frame principal fuera del origen de la app. */
function mainFrameRedirectBlocked(url, appOrigin) {
	try {
		return new URL(url).origin !== appOrigin;
	} catch {
		return true;
	}
}

module.exports = { subframeNavigationAllowed, subframeRequestAllowed, isSubframeRequest, mainFrameRedirectBlocked, describeForLog };
