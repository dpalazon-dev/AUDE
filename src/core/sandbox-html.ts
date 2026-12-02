/**
 * Piezas puras del aislamiento de widgets y demos (H1/H7): la CSP, la reescritura de las URLs antiguas de CDN a las
 * bibliotecas locales y la inyeccion de la CSP en un documento. Las usan el renderer (iframes con srcdoc) y el
 * navegador sin interfaz (demos en headless), para que los dos apliquen exactamente las mismas reglas.
 *
 * Las bibliotecas se sirven desde el propio origen de la app bajo /vendor/ (public/vendor, ver scripts/vendor-sync.mjs).
 * Un srcdoc hereda la URL base del documento que lo contiene, asi que el modelo escribe rutas relativas a la raiz
 * (/vendor/katex/katex.min.js) y se resuelven contra el origen de la app.
 */

export const VENDOR_KATEX = "/vendor/katex/";
export const VENDOR_CHARTJS = "/vendor/chartjs/";

/**
 * CSP de un widget o una demo: sin red (`connect-src 'none'`, sin formularios) y con scripts, estilos y fuentes solo de
 * las dos carpetas de bibliotecas del origen de la app, por ruta y no por origen entero (una ruta de la app, como
 * /api, no es nunca un destino). El codigo propio va en linea.
 */
export function sandboxCsp(appOrigin: string): string {
	const katex = `${appOrigin}${VENDOR_KATEX}`;
	const chartjs = `${appOrigin}${VENDOR_CHARTJS}`;
	return [
		"default-src 'none'",
		`script-src 'unsafe-inline' ${katex} ${chartjs}`,
		`style-src 'unsafe-inline' ${katex}`,
		`font-src data: ${katex}`,
		"img-src data: blob:",
		"connect-src 'none'",
		"form-action 'none'",
	].join("; ");
}

// Ficheros de cdnjs que los widgets y las demos antiguas pudieron cargar (cualquier version), y su copia local.
// El UMD de Chart.js 4.x ya es minificado, asi que chart.umd.js y chart.umd.min.js son el mismo fichero local.
const CDN_KATEX = /(?:https?:)?\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/katex\/[^/"'\s)]+\/(contrib\/auto-render|katex)(?:\.min)?\.(js|css)(?![\w.-])/gi;
const CDN_CHARTJS = /(?:https?:)?\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/chart\.js\/[^/"'\s)]+\/chart(?:\.umd)?(?:\.min)?\.js(?![\w.-])/gi;

/**
 * Las URLs conocidas de cdnjs (KaTeX y Chart.js, cualquier version) pasan a sus copias locales. Cualquier otra URL se
 * deja como esta: la CSP y Electron la bloquean. En las etiquetas reescritas se quitan `integrity` (el hash es del
 * fichero antiguo) y `crossorigin`.
 */
export function rewriteCdnToLocal(html: string): string {
	const rewritten = html
		.replace(CDN_KATEX, (_m, name: string, ext: string) => `${VENDOR_KATEX}${name}.min.${ext.toLowerCase()}`)
		.replace(CDN_CHARTJS, `${VENDOR_CHARTJS}chart.umd.min.js`);
	if (rewritten === html) return html;
	return rewritten.replace(/<(?:script|link)\b[^>]*>/gi, (tag) => {
		if (!tag.includes(VENDOR_KATEX) && !tag.includes(VENDOR_CHARTJS)) return tag;
		return tag.replace(/\s(?:integrity|crossorigin)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, "");
	});
}

/** La etiqueta meta de la CSP. */
export function cspMeta(appOrigin: string): string {
	return `<meta http-equiv="Content-Security-Policy" content="${sandboxCsp(appOrigin)}">`;
}

const LEADING_DOCTYPE = /^﻿?\s*<!doctype[^>]*>/i;

/**
 * Documento de una demo listo para ejecutarse sin red: URLs antiguas de CDN reescritas y, delante de todo, un
 * `<head>` propio cuyo primer elemento es la CSP (y, si se pide, un `<base>`).
 *
 * No se busca el `<head>` del modelo (un comentario o un texto podria engañar a la busqueda): se antepone
 * `<!doctype html><html><head>…</head>` y se descarta el doctype del modelo. El analizador de HTML trata despues el
 * resto como "después de head": los `<meta>`, `<style>`, `<script>`, `<link>`, `<title>` y `<base>` del modelo se
 * añaden al mismo head detras de los nuestros, y un segundo `<head>` o `<html>` solo aporta atributos. Funciona igual
 * con un documento sin head, con un fragmento o con un `<head>` con atributos.
 *
 * Si el modelo trae su propia CSP, las dos se aplican a la vez y el resultado es la interseccion: la suya solo puede
 * apretar la nuestra. Y su `<base>`, que iria despues del nuestro, no se tiene en cuenta (vale el primero con href).
 */
export function hardenDemoHtml(html: string, appOrigin: string, options: { baseHref?: string } = {}): string {
	const base = options.baseHref ? `<base href="${options.baseHref}">` : "";
	return `<!doctype html><html><head>${cspMeta(appOrigin)}${base}</head>${rewriteCdnToLocal(html.replace(LEADING_DOCTYPE, ""))}`;
}
