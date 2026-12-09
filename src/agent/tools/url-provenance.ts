import { registrarDecision } from "../../core/decision-seguridad.ts";

/**
 * Procedencia de URL del investigador (H1).
 *
 * El investigador no tiene acceso a ficheros, asi que lo que puede divulgar queda acotado por el texto de su
 * pregunta mas lo que sea capaz de codificar en una URL. Para cerrar este ultimo canal, web_fetch y
 * web_fetch_pdf solo siguen una URL que haya VISTO fuera del texto del modelo:
 *   (a) en los resultados de web_search de ESTE job,
 *   (b) en los enlaces de las paginas que ya leyo en ESTE job (lo que la herramienta devolvio al modelo), o
 *   (c) en un mensaje escrito por el alumno (role user) en la conversacion del job.
 * Una URL que solo aparece en la pregunta del tutor o en texto del propio modelo se rechaza: que busque.
 *
 * Una redireccion no necesita estar en el conjunto (la decide el servidor remoto, no el modelo); safeFetch
 * la sigue con tope de saltos y comprobacion de peer en cada uno.
 *
 * Estado por job: se crea donde el job construye sus herramientas; no hay estado global.
 */

/**
 * Forma comparable de una URL http(s): se analiza (esquema y host en minusculas, puerto por defecto fuera), se
 * descarta el fragmento y se conservan ruta y consulta EXACTAS. Devuelve null si no es http(s) o lleva
 * credenciales (usuario:clave@ seria otro canal de salida).
 */
export function normalizarUrl(bruta: string, base?: string): string | null {
	let url: URL;
	try { url = base === undefined ? new URL(bruta) : new URL(bruta, base); }
	catch { return null; }
	if (url.protocol !== "http:" && url.protocol !== "https:") return null;
	if (url.username || url.password) return null;
	url.hash = "";
	return url.href;
}

const URL_SUELTA = /https?:\/\/[^\s<>"'`\\]+/gi;
/** Enlace markdown: ](destino) o ](<destino>), con los parentesis escapados que emite Turndown. */
const ENLACE_MARKDOWN = /\]\(\s*<?((?:\\.|[^\s)\\>])+)/g;
/** Puntuacion que cierra una frase y no forma parte de una URL suelta. */
const COLA_DE_FRASE = /[.,;:!?)\]}]+$/;

/** URLs que contiene un texto: enlaces markdown (relativos o absolutos, resueltos contra `base`) y URLs sueltas. */
export function urlsDeTexto(texto: string, base?: string): string[] {
	const out = new Set<string>();
	const anadir = (bruta: string, contra?: string): void => {
		const normal = normalizarUrl(bruta, contra);
		if (normal) out.add(normal);
	};
	for (const m of texto.matchAll(ENLACE_MARKDOWN)) {
		const destino = m[1]!.replace(/\\(.)/g, "$1");
		anadir(destino, base);
	}
	for (const m of texto.matchAll(URL_SUELTA)) {
		const url = m[0];
		anadir(url);
		// Una URL pegada al final de una frase puede llevar su puntuacion: tambien se admite sin ella.
		const recortada = url.replace(COLA_DE_FRASE, "");
		if (recortada !== url) anadir(recortada);
	}
	return [...out];
}

/** Mensajes del registro del chat que escribio el alumno: solo role "user", texto de sus partes. */
export function urlsDeMensajesDelAlumno(mensajes: readonly unknown[] | undefined): string[] {
	const out = new Set<string>();
	for (const mensaje of mensajes ?? []) {
		if (!mensaje || typeof mensaje !== "object") continue;
		const { role, content } = mensaje as { role?: unknown; content?: unknown };
		if (role !== "user") continue;
		const textos = typeof content === "string"
			? [content]
			: Array.isArray(content)
				? content.map((parte) => (parte && typeof parte === "object" && (parte as { type?: unknown }).type === "text" && typeof (parte as { text?: unknown }).text === "string" ? (parte as { text: string }).text : ""))
				: [];
		for (const texto of textos) for (const url of urlsDeTexto(texto)) out.add(url);
	}
	return [...out];
}

export class ProcedenciaDeUrl {
	private readonly vistas = new Set<string>();

	/** `alLeer`: aviso de cada URL que una herramienta abrio de verdad (rechazada por procedencia o fallida, no). */
	constructor(urlsDelAlumno: readonly string[] = [], private readonly alLeer?: (url: string) => void) {
		for (const url of urlsDelAlumno) this.anadirUrl(url);
	}

	/** Una herramienta recibio una respuesta correcta de esta URL: unica via por la que una URL llega a las fuentes del job. */
	registrarLectura(url: string): void {
		this.alLeer?.(url);
	}

	private anadirUrl(url: string, base?: string): void {
		const normal = normalizarUrl(url, base);
		if (normal) this.vistas.add(normal);
	}

	/** (a) Resultados de busqueda de este job. */
	anadirResultadosDeBusqueda(resultados: readonly { url?: unknown }[]): void {
		for (const r of resultados) if (typeof r.url === "string") this.anadirUrl(r.url);
	}

	/** (b) Enlaces del texto que una pagina leida devolvio al modelo (los relativos, contra la URL de la pagina). */
	anadirEnlacesDePagina(texto: string, urlDeLaPagina: string): void {
		for (const url of urlsDeTexto(texto, urlDeLaPagina)) this.vistas.add(url);
	}

	/** La propia pagina leida (y su URL final tras redirecciones) cuenta como vista: ya se leyo. */
	anadirPagina(url: string): void {
		this.anadirUrl(url);
	}

	/** La forma normalizada si la URL tiene procedencia, o null. */
	comprobar(url: string): string | null {
		const normal = normalizarUrl(url);
		return normal !== null && this.vistas.has(normal) ? normal : null;
	}
}

/** Una linea en el registro de decisiones por cada URL que el modelo pide abrir: solo el host, nunca la ruta ni la consulta. */
export function registrarProcedencia(herramienta: string, url: string, conProcedencia: boolean): void {
	registrarDecision({ area: "url", decision: conProcedencia ? "permitida" : "denegada", motivo: conProcedencia ? "con-procedencia" : "sin-procedencia", herramienta, url });
}

/** Mensaje de la herramienta cuando la URL no tiene procedencia. */
export function rechazoPorProcedencia(herramienta: string, url: string): string {
	return `${herramienta} refused ${JSON.stringify(url)}: this URL did not appear in a web_search result, in a page you already fetched, ` +
		`or in a message from the learner. Do not construct or reuse URLs from the question — use web_search to find the source, then fetch the URL it returns.`;
}
